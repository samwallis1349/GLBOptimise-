/**
 * The free export allowance as this tab knows it (server: worker/exports.js, which decides). Only a tool name and a
 * random export ID are ever sent; files stay on the device.
 */
let state = null; // null until the server has answered; { on: false } while the old per-tool downloads are in use
let loading = null;
const notify = () => window.dispatchEvent(new CustomEvent('assetbench:uses'));

function set(next) {
  state = { ...(state ?? {}), ...next };
  notify();
}
/** true / false once known, null before the server has answered. */
export const exportsOn = () => state?.on ?? null;
export const exportAllowance = () => (state?.on ? { signedIn: state.signedIn, limit: state.limit, left: state.left, resets: state.resets } : null);

export function loadExports({ force = false } = {}) {
  if (state && !force) return Promise.resolve(state);
  loading ??= fetch('/api/exports', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((r) => { if (typeof r?.on === 'boolean') set({ on: r.on, signedIn: Boolean(r.signedIn), limit: r.limit, left: r.left, resets: r.resets }); return state; })
    .catch(() => state)
    .finally(() => { loading = null; });
  return loading;
}

async function post(path, body) {
  const res = await fetch(`/api/exports/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
  const data = await res.json().catch(() => ({}));
  if (typeof data.left === 'number') set({ signedIn: true, limit: data.limit, left: data.left, resets: data.resets });
  if (res.status === 401) set({ signedIn: false, left: state?.limit });
  return { ...data, ok: res.ok && data.ok === true, status: res.status };
}
/** Asks to save one export. status is 0 when the site can't be reached; asking again with the same ID never counts twice. */
export const startExport = (id, tool) => post('start', { id, tool }).catch(() => ({ ok: false, status: 0 }));
export const finishExport = (id, ok) => post('finish', { id, ok }).catch(() => null);

// Exports made in the last ten minutes: saving the same file again is the same export.
const recent = new Map();
const AGAIN_MS = 10 * 60_000;
export function exportId(key, now = Date.now()) {
  const last = recent.get(key);
  if (last && now - last.at < AGAIN_MS) return last.id;
  const id = crypto.randomUUID();
  recent.set(key, { id, at: now });
  return id;
}
export const forgetExportId = (key) => recent.delete(key);

if (typeof window !== 'undefined') window.addEventListener('ab:account', () => { recent.clear(); if (state?.on) loadExports({ force: true }); });
