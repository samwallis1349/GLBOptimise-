/**
 * Free downloads per tool (14 Nov 2026, user: "change the website pricing structure to 10 uses each tool then the
 * pricing block page for subscription or one tool, instead of 4 days"; a use is a download). Every visitor gets
 * FREE_USES downloads from each tool; after that the tool shows the pricing block (All Access or just that tool).
 *
 * Counts live in this browser (localStorage) and against the visitor's network on the Worker (/api/uses, hashed IP,
 * like the old trial record), and each tool's count is always the higher of the two, so clearing the browser or
 * switching networks alone doesn't reset them. Read synchronously after initUses(); services/DownloadGate.js spends
 * them.
 */

export const FREE_USES = 3; // 20 Nov 2026: was 10 (sales review: "most people finish their job and leave without ever seeing the offer")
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

export function usesLeft(toolId) {
  return Math.max(0, FREE_USES - usesOf(toolId));
}

/** One download from `toolId`: counted here at once, and on the Worker in the background. */
export function spendUse(toolId) {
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
