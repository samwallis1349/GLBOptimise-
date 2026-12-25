import { FULL_ACCESS_PRODUCT_ID, LICENSE_MACHINE_LIMIT, LICENSE_PRODUCT_ID, LICENSE_STORE_ID, SITE_PACK_DOWNLOADS_LIMIT, SITE_PACK_PRODUCT_ID, TEAM_PRODUCT_ID } from '../shared/config/billing.js';
import { SINGLE_TOOL_PRODUCT_ID, TOOL_PRODUCTS } from '../shared/config/toolProducts.js';
import { TOOLS, getToolById, getToolByRoute } from '../shared/config/tools.js';

/**
 * Licence-key checks against the site's own licence API (worker/stripe.js, 16 Nov 2026: Stripe takes the payments
 * and the Worker issues the keys; it answers in the same shape Lemon Squeezy's License API did, so this file only
 * changed its URL).
 *
 * Buying generates a key, shows it on /thanks and emails it to the buyer. Each
 * activation registers this browser as one "instance" against the key's
 * activation limit (LICENSE_MACHINE_LIMIT); deactivateLicense() frees it
 * again so the buyer can move to a new machine.
 *
 * Single-tool £3 keys (shared/config/toolProducts.js) unlock unlimited downloads
 * on just that tool forever in this browser. They're stored separately, per tool,
 * and never unlock other tools or the Cloud API.
 */

const LICENSE_API = '/api/licenses';
const STORAGE_KEY = 'assetbench_license_v1';
const TOOL_STORAGE_KEY = 'assetbench_tool_licenses_v1';
const SITE_PACK_STORAGE_KEY = 'assetbench_site_pack_v1';
const OFFLINE_GRACE_MS = 7 * 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-memory server-verification ledger (cannot be spoofed via localStorage.setItem)
const verifiedKeys = new Set();
let validationBlocked = false;

function isLiveProductionOrigin() {
  if (typeof window === 'undefined' || typeof location === 'undefined') return false;
  return !/^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname || '');
}

function isBrowserOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Prevents trivial localStorage spoofing (e.g. `localStorage.setItem('assetbench_license_v1', '{"key":"x","valid":true}')`).
 * - Always accepts keys freshly activated/revalidated by the Worker in this page session.
 * - On live production origins, rejects obviously forged records lacking a server activation structure or when
 *   the visitor deliberately blocks `/api/licenses/validate` while online.
 * - Preserves 7-day offline grace for genuinely activated paying customers when truly offline.
 */
function isTrustedLicenseEntry(entry) {
  if (!entry?.valid || !entry?.key) return false;
  if (verifiedKeys.has(entry.key)) return true;
  if (!isLiveProductionOrigin()) return true;
  const hasServerShape = Boolean(entry.admin || (typeof entry.instanceId === 'string' && UUID_RE.test(entry.instanceId)));
  const recentCheck = Number.isFinite(entry.checkedAt) && (Date.now() - entry.checkedAt) < OFFLINE_GRACE_MS;
  if (!hasServerShape || !recentCheck) return false;
  if (validationBlocked && !isBrowserOffline()) return false;
  return true;
}

export function __resetLicenseVerificationForTest() {
  verifiedKeys.clear();
  validationBlocked = false;
}

function notifyLicenseChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('assetbench:uses'));
}

function toolEntries(entry) {
  if (!entry) return [];
  return [entry, ...(Array.isArray(entry.queued) ? entry.queued : [])];
}

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStored(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* private browsing / storage disabled — license just won't persist locally */
  }
}

function readToolLicenses() {
  try {
    return JSON.parse(localStorage.getItem(TOOL_STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function writeToolLicenses(data) {
  try {
    localStorage.setItem(TOOL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* private browsing / storage disabled — license just won't persist locally */
  }
}

function readSitePackLicense() {
  try {
    const raw = localStorage.getItem(SITE_PACK_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSitePackLicense(data) {
  try {
    if (data == null) localStorage.removeItem(SITE_PACK_STORAGE_KEY);
    else localStorage.setItem(SITE_PACK_STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* private browsing / storage disabled */
  }
}

function sitePackLimitOf(entry) {
  return Number.isFinite(entry?.downloadsLimit) && entry.downloadsLimit > 0 ? entry.downloadsLimit : SITE_PACK_DOWNLOADS_LIMIT;
}

function sitePackUsedOf(entry) {
  const limit = sitePackLimitOf(entry);
  return Number.isFinite(entry?.downloadsUsed) ? Math.min(limit, Math.max(0, Math.floor(entry.downloadsUsed))) : 0;
}

function sitePackLeftOf(entry) {
  if (!isTrustedLicenseEntry(entry)) return 0;
  return Math.max(0, sitePackLimitOf(entry) - sitePackUsedOf(entry));
}

/** Remaining downloads on this browser's £5 site-wide download pack(s). */
export function sitePackDownloadsLeft() {
  return toolEntries(readSitePackLicense()).reduce((sum, item) => sum + sitePackLeftOf(item), 0);
}

/** Summary of this browser's site-wide download pack(s), or null if none. */
export function sitePackDownloadsInfo() {
  const valid = toolEntries(readSitePackLicense()).filter((item) => item?.valid);
  if (!valid.length) return null;
  const limit = valid.reduce((sum, item) => sum + sitePackLimitOf(item), 0);
  const used = valid.reduce((sum, item) => sum + sitePackUsedOf(item), 0);
  const left = valid.reduce((sum, item) => sum + sitePackLeftOf(item), 0);
  return { limit, used, left, active: left > 0, exhausted: left <= 0, key: valid[0].key };
}

/** True if this browser holds a valid site-wide pack with downloads remaining. */
export function hasSitePackLicense() {
  return sitePackDownloadsLeft() > 0;
}

/** True if this browser holds a site-wide pack whose downloads are all used up. */
export function hasExhaustedSitePackLicense() {
  const info = sitePackDownloadsInfo();
  return Boolean(info && info.exhausted);
}

/** Active site-wide pack summary list for the Pricing page. */
export function getSitePackLicenses() {
  const entry = readSitePackLicense();
  if (!entry?.valid) return [];
  const valid = toolEntries(entry).filter((item) => item?.valid);
  return [{
    key: entry.key,
    downloadsLimit: valid.reduce((sum, item) => sum + sitePackLimitOf(item), 0),
    downloadsUsed: valid.reduce((sum, item) => sum + sitePackUsedOf(item), 0),
    downloadsLeft: valid.reduce((sum, item) => sum + sitePackLeftOf(item), 0),
  }];
}

/** Spends one download from the active site-wide pack locally and syncs with the Worker. */
export function spendSitePackDownload() {
  let entry = readSitePackLicense();
  if (!entry) return false;
  if (sitePackLeftOf(entry) <= 0 && Array.isArray(entry.queued) && entry.queued.length) {
    const nextIdx = entry.queued.findIndex((item) => sitePackLeftOf(item) > 0);
    if (nextIdx >= 0) {
      const [next] = entry.queued.splice(nextIdx, 1);
      entry = { ...next, ...(entry.queued.length ? { queued: entry.queued } : {}) };
    }
  }
  if (sitePackLeftOf(entry) <= 0) return false;
  const limit = sitePackLimitOf(entry);
  const beforeUsed = sitePackUsedOf(entry);
  entry.downloadsLimit = limit;
  entry.downloadsUsed = Math.min(limit, beforeUsed + 1);
  writeSitePackLicense(entry);
  postForm('spend', { license_key: entry.key, count: 1, used: beforeUsed })
    .then((res) => {
      const serverUsed = res.data?.license_key?.downloads_used;
      const serverLimit = res.data?.license_key?.downloads_limit;
      if (!Number.isFinite(serverUsed)) return;
      const cur = readSitePackLicense();
      if (!cur || cur.key !== entry.key) return;
      const mergedLimit = Number.isFinite(serverLimit) && serverLimit > 0 ? serverLimit : sitePackLimitOf(cur);
      const mergedUsed = Math.min(mergedLimit, Math.max(sitePackUsedOf(cur), serverUsed));
      if (mergedUsed !== cur.downloadsUsed || mergedLimit !== cur.downloadsLimit) {
        cur.downloadsLimit = mergedLimit;
        cur.downloadsUsed = mergedUsed;
        writeSitePackLicense(cur);
        notifyLicenseChange();
      }
    })
    .catch(() => {});
  return true;
}

/** Releases this browser's activation(s) of any stored site-wide pack key. */
export async function deactivateSitePackLicense() {
  const license = readSitePackLicense();
  if (!license) return { ok: true };
  for (const item of toolEntries(license)) {
    if (!item?.instanceId) continue;
    let result;
    try {
      result = await postForm('deactivate', { license_key: item.key, instance_id: item.instanceId });
    } catch {
      return { ok: false, error: 'Could not reach the license server. Check your connection and try again.' };
    }
    if (!result.data?.deactivated && !/not found/i.test(result.data?.error || '')) {
      return { ok: false, error: result.data?.error || 'Could not remove this key. Try again.' };
    }
  }
  writeSitePackLicense(null);
  notifyLicenseChange();
  return { ok: true };
}

/** Single-tool keys are unlimited (no finite download counter). Kept for backwards compatibility. */
export function toolDownloadsLeft(toolId) {
  return hasToolLicense(toolId) ? Infinity : 0;
}

/** Summary of this browser's unlimited single-tool licence for `toolId`, or null if none. */
export function toolDownloadsInfo(toolId) {
  if (!toolId) return null;
  const valid = toolEntries(readToolLicenses()[toolId]).filter((item) => item?.valid);
  if (!valid.length) return null;
  return { unlimited: true, active: true, exhausted: false };
}

/** True if this browser holds a valid unlimited single-tool licence for `toolId`. */
export function hasToolLicense(toolId) {
  if (!toolId) return false;
  return toolEntries(readToolLicenses()[toolId]).some((item) => isTrustedLicenseEntry(item));
}

/** Single-tool licences are unlimited and never exhaust. */
export function hasExhaustedToolLicense() {
  return false;
}

/** Single-tool keys on this browser, as [{ toolId, key, unlimited: true }]. */
export function getToolLicenses() {
  return Object.entries(readToolLicenses())
    .filter(([, license]) => toolEntries(license).some((item) => item?.valid))
    .map(([toolId, license]) => ({
      toolId,
      key: license.key,
      unlimited: true,
    }));
}

/** Single-tool licences are unlimited, so downloads are never spent against them. */
export function spendToolLicenseDownload() {
  return false;
}

/** True when this browser is unlocked with the owner's admin passcode (not a paying customer). */
export function isAdminLicense() {
  const stored = readStored();
  return Boolean(stored?.admin && isTrustedLicenseEntry(stored));
}

export function hasStoredLicense() {
  const stored = readStored();
  return isTrustedLicenseEntry(stored);
}

/** The stored license for display, e.g. { key, usage, limit }, or null. */
export function getStoredLicense() {
  const stored = readStored();
  return isTrustedLicenseEntry(stored) ? stored : null;
}

export function clearStoredLicense() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to do */
  }
}

async function postForm(action, params) {
  const body = new URLSearchParams(params);
  const response = await fetch(`${LICENSE_API}/${action}`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body,
  });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, data };
}

/** True if the key is an Asset Bench Lifetime (allaccess), Full Access (fullaccess), or Team key. */
function isOurProduct(meta) {
  return (
    meta?.store_id === LICENSE_STORE_ID &&
    (meta?.product_id === LICENSE_PRODUCT_ID || meta?.product_id === FULL_ACCESS_PRODUCT_ID || meta?.product_id === TEAM_PRODUCT_ID)
  );
}

function isSingleToolProduct(meta) {
  return meta?.store_id === LICENSE_STORE_ID && meta?.product_id === SINGLE_TOOL_PRODUCT_ID;
}

function isSitePackProduct(meta) {
  return meta?.store_id === LICENSE_STORE_ID && meta?.product_id === SITE_PACK_PRODUCT_ID;
}

/** The tool a single-tool key belongs to, or null if it isn't one of ours. */
function toolForProduct(meta, requestedToolId = null) {
  if (meta?.store_id !== LICENSE_STORE_ID) return null;
  const specific = Object.keys(TOOL_PRODUCTS).find((id) => {
    const p = TOOL_PRODUCTS[id];
    return (p.productId && p.productId === meta.product_id) || (p.variantId && p.variantId === meta.variant_id);
  });
  if (specific) return specific;
  if (SINGLE_TOOL_PRODUCT_ID && meta.product_id === SINGLE_TOOL_PRODUCT_ID) {
    return requestedToolId ?? null;
  }
  return null;
}

async function syncToolBinding(key, toolId) {
  try {
    const res = await fetch('/api/tool-binding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, toolId }),
    });
    const data = await res.json().catch(() => null);
    if (data?.toolId) return data.toolId;
  } catch {
    /* fallback to local binding */
  }
  return toolId ?? null;
}

/** Owner passcodes start with this; they're checked by the Worker (/api/admin-unlock), not the licence API. */
const ADMIN_PREFIX = 'ab-admin-';

/** Asks the Worker whether `code` is the owner passcode. Resolves { ok, error?, reachable }. */
async function checkAdminCode(code) {
  try {
    const res = await fetch('/api/admin-unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = await res.json().catch(() => null);
    return { ok: Boolean(data?.ok), error: data?.error, reachable: true };
  } catch {
    return { ok: false, reachable: false };
  }
}

/** A name the buyer can recognise, e.g. "Chrome on Windows". */
function instanceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown OS';
  return `${browser} on ${os}`;
}

function friendlyError(message) {
  if (/activation limit/i.test(message || '')) {
    return 'This key is already active on as many devices as it allows. Remove it from one of them (Pricing page → Remove) and try again.';
  }
  if (/not found/i.test(message || '')) {
    return "That key wasn't recognised. Copy it exactly as it appears on your thank-you page or in your key email.";
  }
  return message || 'That license key is not valid.';
}

/**
 * Activates a license key as a new instance of this browser and stores it
 * locally on success. Resolves { ok, toolId? } — toolId is set when the key
 * only unlocks one tool.
 */
export async function activateLicense(licenseKey, requestedToolId = null) {
  const key = licenseKey.trim();
  if (!key) return { ok: false, error: 'Enter a license key.' };

  const stored = readStored();
  if (stored?.key === key && stored.valid) return { ok: true };
  const storedSitePack = toolEntries(readSitePackLicense()).find((item) => item?.valid && item.key === key);
  if (storedSitePack) {
    if (sitePackLeftOf(storedSitePack) > 0) return { ok: true, sitePack: true, downloadsLimit: sitePackLimitOf(storedSitePack) };
    return { ok: false, error: `All ${sitePackLimitOf(storedSitePack)} downloads on this key have been used.` };
  }
  for (const [storedToolId, storedEntry] of Object.entries(readToolLicenses())) {
    const match = toolEntries(storedEntry).find((item) => item?.valid && item.key === key);
    if (match) return { ok: true, toolId: storedToolId };
  }

  if (key.startsWith(ADMIN_PREFIX)) {
    const admin = await checkAdminCode(key);
    if (!admin.reachable) return { ok: false, error: 'Could not reach the license server. Check your connection and try again.' };
    if (!admin.ok) return { ok: false, error: admin.error || 'That key is not an Asset Bench license.' };
    verifiedKeys.add(key);
    writeStored({ key, instanceId: null, admin: true, valid: true, usage: null, limit: null, checkedAt: Date.now() });
    notifyLicenseChange();
    return { ok: true };
  }

  let result;
  try {
    result = await postForm('activate', { license_key: key, instance_name: instanceName() });
  } catch {
    return { ok: false, error: 'Could not reach the license server. Check your connection and try again.' };
  }

  if (!result.ok || !result.data?.activated) {
    return { ok: false, error: friendlyError(result.data?.error) };
  }

  const instanceId = result.data.instance?.id ?? null;
  const proof = result.data.proof ?? null;
  const meta = result.data.meta;

  if (isOurProduct(meta)) {
    verifiedKeys.add(key);
    writeStored({
      key,
      instanceId,
      proof,
      plan: meta.product_id,
      valid: true,
      usage: result.data.license_key?.activation_usage ?? null,
      limit: result.data.license_key?.activation_limit ?? LICENSE_MACHINE_LIMIT,
      checkedAt: Date.now(),
    });
    notifyLicenseChange();
    return { ok: true, plan: meta.product_id };
  }

  if (isSitePackProduct(meta)) {
    const downloadsLimit = Number.isFinite(result.data.license_key?.downloads_limit) && result.data.license_key.downloads_limit > 0
      ? result.data.license_key.downloads_limit
      : SITE_PACK_DOWNLOADS_LIMIT;
    const downloadsUsed = Number.isFinite(result.data.license_key?.downloads_used)
      ? Math.min(downloadsLimit, Math.max(0, Math.floor(result.data.license_key.downloads_used)))
      : 0;
    if (downloadsUsed >= downloadsLimit) {
      if (instanceId) postForm('deactivate', { license_key: key, instance_id: instanceId }).catch(() => {});
      return { ok: false, error: `All ${downloadsLimit} downloads on this key have been used.` };
    }
    verifiedKeys.add(key);
    const existing = readSitePackLicense();
    const fresh = { key, instanceId, proof, valid: true, downloadsLimit, downloadsUsed, checkedAt: Date.now() };
    if (existing?.valid && existing.key !== key && sitePackLeftOf(existing) > 0) {
      const queued = Array.isArray(existing.queued) ? existing.queued.filter((q) => q?.valid && sitePackLeftOf(q) > 0) : [];
      writeSitePackLicense({ ...existing, queued: [...queued, fresh] });
    } else {
      const queued = Array.isArray(existing?.queued) ? existing.queued.filter((q) => q?.valid && sitePackLeftOf(q) > 0) : [];
      writeSitePackLicense(queued.length ? { ...fresh, queued } : fresh);
    }
    notifyLicenseChange();
    return { ok: true, sitePack: true, downloadsLimit };
  }

  const currentPathTool = typeof location !== 'undefined' ? getToolByRoute(location.pathname)?.id : null;
  const targetTool = requestedToolId || currentPathTool;
  let toolId = null;

  if (isSingleToolProduct(meta)) {
    toolId = meta.tool_id || await syncToolBinding(key, targetTool); // Stripe keys know their tool
  } else {
    toolId = toolForProduct(meta, targetTool);
  }

  if (toolId) {
    if (targetTool && toolId !== targetTool) {
      if (instanceId) postForm('deactivate', { license_key: key, instance_id: instanceId }).catch(() => {});
      const boundName = getToolById(toolId)?.name ?? toolId;
      const targetName = getToolById(targetTool)?.name ?? targetTool;
      return { ok: false, error: `That key is for ${boundName}, not ${targetName}.` };
    }

    verifiedKeys.add(key);
    const all = readToolLicenses();
    all[toolId] = { key, instanceId, proof, valid: true, unlimited: true, checkedAt: Date.now() };
    writeToolLicenses(all);
    notifyLicenseChange();
    return { ok: true, toolId };
  }

  if (instanceId) postForm('deactivate', { license_key: key, instance_id: instanceId }).catch(() => {});
  return { ok: false, error: 'That key is not an Asset Bench license.' };
}

/**
 * Releases this machine's activation so the key can be used elsewhere, and
 * locks this browser again. Keeps the local license if the server can't be
 * reached, so a flaky connection never silently burns an activation.
 */
export async function deactivateLicense() {
  const stored = readStored();
  if (!stored?.key) return { ok: true };
  if (!stored.instanceId) {
    clearStoredLicense();
    return { ok: true };
  }

  let result;
  try {
    result = await postForm('deactivate', { license_key: stored.key, instance_id: stored.instanceId });
  } catch {
    return { ok: false, error: 'Could not reach the license server. Check your connection and try again.' };
  }

  // "not found" means the instance is already gone.
  if (!result.data?.deactivated && !/not found/i.test(result.data?.error || '')) {
    return { ok: false, error: result.data?.error || 'Could not remove this machine. Try again.' };
  }

  clearStoredLicense();
  notifyLicenseChange();
  return { ok: true };
}

/** Releases this browser's activation of a single-tool key. */
export async function deactivateToolLicense(toolId) {
  const all = readToolLicenses();
  const license = all[toolId];
  if (!license) return { ok: true };
  for (const item of toolEntries(license)) {
    if (!item?.instanceId) continue;
    let result;
    try {
      result = await postForm('deactivate', { license_key: item.key, instance_id: item.instanceId });
    } catch {
      return { ok: false, error: 'Could not reach the license server. Check your connection and try again.' };
    }
    if (!result.data?.deactivated && !/not found/i.test(result.data?.error || '')) {
      return { ok: false, error: result.data?.error || 'Could not remove this key. Try again.' };
    }
  }
  delete all[toolId];
  writeToolLicenses(all);
  notifyLicenseChange();
  return { ok: true };
}

/**
 * Silently re-checks a previously activated license (e.g. on app start) so a
 * refunded/expired key eventually stops granting access. Never throws and
 * never clears a stored license on a network failure — a paying user
 * offline shouldn't get locked out.
 */
export async function revalidateStoredLicense() {
  await revalidateToolLicenses();
  await revalidateSitePackLicenses();
  const stored = readStored();
  if (!stored?.key) return;

  if (stored.admin) {
    // Re-ask the Worker, so changing the ADMIN_UNLOCK_KEY secret locks every browser that used the old passcode.
    const admin = await checkAdminCode(stored.key);
    if (admin.reachable && !admin.error) {
      validationBlocked = false;
      if (admin.ok) verifiedKeys.add(stored.key);
      else verifiedKeys.delete(stored.key);
      writeStored({ ...stored, valid: admin.ok, checkedAt: Date.now() });
      notifyLicenseChange();
    } else if (!admin.reachable && !isBrowserOffline()) {
      validationBlocked = true;
      notifyLicenseChange();
    }
    return;
  }

  try {
    const params = { license_key: stored.key };
    if (stored.instanceId) params.instance_id = stored.instanceId;
    const result = await postForm('validate', params);
    // Handle BOTH 200 and 404 ({ valid: false }) so forged/unknown keys pasted into localStorage are immediately revoked!
    if (typeof result.data?.valid === 'boolean') {
      validationBlocked = false;
      const nextValid = result.data.valid && isOurProduct(result.data.meta);
      if (nextValid) verifiedKeys.add(stored.key);
      else verifiedKeys.delete(stored.key);
      writeStored({
        ...stored,
        proof: result.data.proof ?? stored.proof ?? null,
        plan: result.data.meta?.product_id ?? stored.plan ?? LICENSE_PRODUCT_ID,
        valid: nextValid,
        usage: result.data.license_key?.activation_usage ?? stored.usage,
        limit: result.data.license_key?.activation_limit ?? stored.limit,
        checkedAt: Date.now(),
      });
      if (nextValid !== stored.valid) notifyLicenseChange();
    }
  } catch {
    if (!isBrowserOffline()) {
      validationBlocked = true;
      notifyLicenseChange();
    }
  }
}

/** Same as revalidateStoredLicense(), for each single-tool key. */
async function revalidateToolLicenses() {
  const all = readToolLicenses();
  if (!Object.keys(all).length) return;
  let changed = false;
  const checkOne = async (toolId, item) => {
    try {
      const params = { license_key: item.key };
      if (item.instanceId) params.instance_id = item.instanceId;
      const result = await postForm('validate', params);
      if (typeof result.data?.valid === 'boolean') {
        validationBlocked = false;
        const nextValid = result.data.valid && (toolForProduct(result.data.meta, toolId) === toolId || isSingleToolProduct(result.data.meta));
        if (nextValid) verifiedKeys.add(item.key);
        else verifiedKeys.delete(item.key);
        const next = {
          ...item,
          proof: result.data.proof ?? item.proof ?? null,
          valid: nextValid,
          unlimited: true,
          checkedAt: Date.now(),
        };
        if (next.valid !== item.valid) changed = true;
        return next;
      }
    } catch {
      if (!isBrowserOffline()) {
        validationBlocked = true;
        changed = true;
      }
    }
    return item;
  };
  for (const [toolId, license] of Object.entries(all)) {
    const updated = await checkOne(toolId, license);
    if (Array.isArray(license.queued) && license.queued.length) {
      const nextQueued = [];
      for (const q of license.queued) nextQueued.push(await checkOne(toolId, q));
      updated.queued = nextQueued;
    }
    all[toolId] = updated;
  }
  writeToolLicenses(all);
  if (changed) notifyLicenseChange();
}

/** Same as revalidateStoredLicense(), for any active £5 site-wide download pack. */
async function revalidateSitePackLicenses() {
  const license = readSitePackLicense();
  if (!license) return;
  let changed = false;
  const checkOne = async (item) => {
    try {
      const params = { license_key: item.key };
      if (item.instanceId) params.instance_id = item.instanceId;
      const result = await postForm('validate', params);
      if (typeof result.data?.valid === 'boolean') {
        validationBlocked = false;
        const nextValid = result.data.valid && isSitePackProduct(result.data.meta);
        if (nextValid) verifiedKeys.add(item.key);
        else verifiedKeys.delete(item.key);
        const downloadsLimit = Number.isFinite(result.data.license_key?.downloads_limit) && result.data.license_key.downloads_limit > 0
          ? result.data.license_key.downloads_limit
          : sitePackLimitOf(item);
        const serverUsed = Number.isFinite(result.data.license_key?.downloads_used) ? result.data.license_key.downloads_used : 0;
        const downloadsUsed = Math.min(downloadsLimit, Math.max(sitePackUsedOf(item), serverUsed));
        const next = {
          ...item,
          proof: result.data.proof ?? item.proof ?? null,
          valid: nextValid,
          downloadsLimit,
          downloadsUsed,
          checkedAt: Date.now(),
        };
        if (next.valid !== item.valid || next.downloadsUsed !== item.downloadsUsed || next.downloadsLimit !== item.downloadsLimit) changed = true;
        return next;
      }
    } catch {
      if (!isBrowserOffline()) {
        validationBlocked = true;
        changed = true;
      }
    }
    return item;
  };
  const updated = await checkOne(license);
  if (Array.isArray(license.queued) && license.queued.length) {
    const nextQueued = [];
    for (const q of license.queued) nextQueued.push(await checkOne(q));
    updated.queued = nextQueued;
  }
  writeSitePackLicense(updated);
  if (changed) notifyLicenseChange();
}
