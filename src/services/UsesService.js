import { sitePackDownloadsLeft, spendSitePackDownload } from './LicenseService.js';

/**
 * Free downloads across the site (3 free downloads per tool, no site-wide cap). Tools always open and fully
 * function; once a visitor has used their 3 free downloads on a tool, clicking download opens the pricing popup
 * (£3 once to unlock that tool unlimited, £5 site-wide 100-download pack, or £15 All Access forever).
 *
 * Counts live in this browser (localStorage) and against the visitor's network on the Worker (/api/uses, hashed IP),
 * and each tool's count is always the higher of the two, so clearing the browser or switching networks alone doesn't
 * reset them. Read synchronously after initUses(); services/DownloadGate.js spends them.
 */

export const FREE_USES = 3; // 3 free downloads per individual tool
export const FREE_USES_PER_TOOL = 3; // 3 free downloads per individual tool
const STORAGE_KEY = 'assetbench_uses_v1';
const USES_API = '/api/uses';
const EVENT = 'assetbench:uses';
const notify = (detail) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail })); };

let counts = read();
let readyPromise = null;

function read() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

function write() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(counts));
  } catch {
    /* storage off: the Worker's record still holds them */
  }
}

function merge(server) {
  if (!server || typeof server !== 'object') return;
  for (const [id, n] of Object.entries(server)) {
    if (Number.isFinite(n)) counts[id] = Math.max(counts[id] ?? 0, n);
  }
  write();
  notify();
}

async function sync(body) {
  try {
    const response = await fetch(USES_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) merge((await response.json())?.counts);
  } catch {
    /* offline, or `vite dev` with no Worker: this browser's counts stand */
  }
}

/** Loads this visitor's counts from the Worker. Safe to call repeatedly. */
export function initUses() {
  readyPromise ??= sync({ counts: { ...counts } });
  return readyPromise;
}

export function usesOf(toolId) {
  return counts[toolId] ?? 0;
}

/** Total free downloads used across all gated browser tools (excluding the API docs sandbox). */
export function totalFreeUses() {
  let total = 0;
  for (const [id, n] of Object.entries(counts)) {
    if (id === 'api-sandbox') continue;
    if (Number.isFinite(n) && n > 0) total += n;
  }
  return total;
}

/** Per-tool free download allowance (no site-wide ceiling — every tool gets FREE_USES_PER_TOOL free downloads). */
export function freeUsesLeftTotal() {
  return FREE_USES_PER_TOOL;
}

/** Remaining free downloads for `toolId`: FREE_USES_PER_TOOL per tool. */
export function freeUsesLeft(toolId) {
  if (toolId == null) return FREE_USES_PER_TOOL;
  return Math.max(0, FREE_USES_PER_TOOL - usesOf(toolId));
}

/** Total remaining counted downloads for `toolId`: free downloads left on this tool plus any active £5 site-wide pack downloads. */
export function usesLeft(toolId) {
  return freeUsesLeft(toolId) + sitePackDownloadsLeft();
}

/** One download from `toolId`: spends a free download first, then a £5 site-wide pack. */
export function spendUse(toolId) {
  if (freeUsesLeft(toolId) > 0) {
    const before = { ...counts };
    counts[toolId] = (counts[toolId] ?? 0) + 1;
    write();
    notify({ toolId });
    sync({ counts: before, tool: toolId });
    return;
  }
  if (spendSitePackDownload()) {
    notify({ toolId });
    return;
  }
  const before = { ...counts };
  counts[toolId] = (counts[toolId] ?? 0) + 1;
  write();
  notify({ toolId });
  sync({ counts: before, tool: toolId });
}

/** Calls back whenever a count changes (a download here, or fresh counts from the Worker). */
export function onUsesChange(callback) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}
