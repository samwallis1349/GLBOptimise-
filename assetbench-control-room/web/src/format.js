export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function num(n, digits = 1) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(digits)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(digits)}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(a >= 1e5 ? 0 : digits)}k`;
  return Math.round(n).toLocaleString('en-GB');
}

export function bytes(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}

export function share(part, total) {
  if (!total) return '—';
  const p = (part / total) * 100;
  return `${p < 1 && p > 0 ? p.toFixed(1) : Math.round(p)}%`;
}

export function delta(p, { invert = false } = {}) {
  if (p === null || p === undefined || !Number.isFinite(p)) return '';
  const r = Math.round(p);
  const dir = Math.abs(p) < 0.5 ? 'flat' : p > 0 ? 'up' : 'down';
  const cls = dir === 'flat' ? 'flat' : (dir === 'up') !== invert ? 'up' : 'down';
  const arrow = dir === 'flat' ? '→' : dir === 'up' ? '▲' : '▼';
  return `<span class="delta ${cls}" title="vs previous period">${arrow} ${Math.abs(r) > 999 ? '999+' : Math.abs(r)}%</span>`;
}

let regionNames;
try {
  regionNames = new Intl.DisplayNames(['en-GB'], { type: 'region' });
} catch {
  regionNames = null;
}
export function country(code) {
  if (!code) return 'Unknown';
  const c = String(code).toUpperCase();
  if (!/^[A-Z]{2}$/.test(c) || c === 'XX' || c === 'T1') return c === 'T1' ? 'Tor network' : code;
  const flag = String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));
  let name = c;
  try {
    name = regionNames ? regionNames.of(c) : c;
  } catch {}
  return `${flag} ${name}`;
}

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export const clock = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const dateShort = (ms, hourly) =>
  hourly
    ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function normalisePath(p) {
  let s = String(p || '/').split('?')[0].split('#')[0];
  s = s.replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '');
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s || '/';
}
