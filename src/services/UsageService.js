/**
 * Tool usage counts, used to rank the tool grids by popularity.
 *
 * Every tool open is reported to the Worker (/api/usage), which keeps a
 * site-wide count per tool (worker/index.js UsageCounter): an open is a visit
 * (a reload of the same tool within 30 minutes is the same visit), and a run is
 * a file picked or dropped into the tool. Reads come back as { counts } (opens,
 * which rank the grids) plus { opens, runs }.
 *
 * This browser also keeps its own counts. They stand in when the Worker
 * can't be reached (offline, or `vite dev`, which has no Worker), so the
 * ranking still works locally — it just reflects this browser only.
 *
 * Counting is analytics, so it runs by default unless the visitor opts out
 * (services/ConsentService.js). Reading the site-wide counts doesn't need it.
 */

import { hasConsent } from './ConsentService.js';
import { isAdminLicense } from './LicenseService.js';
import { emitSitePulse } from './SitePulseBus.js';

const USAGE_API = '/api/usage';
const LOCAL_KEY = 'assetbench_usage_v1';
const LOCAL_RUNS_KEY = 'assetbench_runs_local_v1';
const LOCAL_DOWNLOADS_KEY = 'assetbench_downloads_local_v1';
const SENT_KEY = 'assetbench_usage_sent_v2'; // { toolId: last open reported, ms }
const VISIT_MS = 30 * 60 * 1000;
const RUN_GAP_MS = 3000; // one pick that fires both change and drop counts once
const DOWNLOAD_GAP_MS = 4000; // multi-file save (e.g. ZIP + PNGs) counts once
const CACHE_KEY = 'assetbench_usage_cache_v1';
const CACHE_RUNS_KEY = 'assetbench_runs_cache_v1';
const CACHE_DOWNLOADS_KEY = 'assetbench_downloads_cache_v1';

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    return {};
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage disabled — counts just don't persist in this browser */
  }
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// Automated browsers (crawlers, audits, test runners) and the site owner's own use aren't counted.
// The Worker also drops bot user agents and repeat hits from one visitor (worker/index.js USAGE_DEDUPE_MS).
function shouldCount() {
  if (!hasConsent('analytics') || isAdminLicense()) return false;
  if (typeof navigator !== 'undefined' && (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent))) return false;
  return true;
}

const report = (tool, kind) => fetch(USAGE_API, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ tool, kind }),
  keepalive: true,
});

let current = null; // { id, route } of the tool on screen, for counting its runs

/** Records that a tool was opened. Fire-and-forget. */
export function recordToolOpen(toolId, route = location.pathname) {
  current = { id: toolId, route };
  installRunCounter();
  if (!shouldCount()) return;
  const local = read(LOCAL_KEY);
  local[toolId] = (local[toolId] ?? 0) + 1;
  write(LOCAL_KEY, local);

  const sent = read(SENT_KEY);
  if (Date.now() - (Number(sent[toolId]) || 0) < VISIT_MS) return; // same visit
  report(toolId, 'open')
    .then((response) => {
      if (response.ok) write(SENT_KEY, { ...read(SENT_KEY), [toolId]: Date.now() });
    })
    .catch(() => {});
}

let lastRun = 0;
/** Records one run of a tool: a file was given to it. Fire-and-forget. */
export function recordToolRun(toolId) {
  emitSitePulse({ type: 'tool_run', toolId });
  if (!shouldCount() || Date.now() - lastRun < RUN_GAP_MS) return;
  lastRun = Date.now();
  const localRuns = read(LOCAL_RUNS_KEY);
  localRuns[toolId] = (localRuns[toolId] ?? 0) + 1;
  write(LOCAL_RUNS_KEY, localRuns);
  report(toolId, 'run').catch(() => {});
}

/** Counts one step towards a purchase (shared/config/steps.js): its name and nothing else. Fire-and-forget. */
export function recordStep(step) {
  if (!shouldCount()) return;
  fetch(USAGE_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'step', step }), keepalive: true }).catch(() => {});
}

const lastDownloadAt = new Map();
/** Records one file download/export from a tool. Fire-and-forget. */
export function recordToolDownload(toolId) {
  if (!toolId) return;
  const now = Date.now();
  const key = `tool:${toolId}`;
  if (now - (lastDownloadAt.get(key) || 0) < DOWNLOAD_GAP_MS) return;
  lastDownloadAt.set(key, now);
  if (!shouldCount()) return;
  const localDownloads = read(LOCAL_DOWNLOADS_KEY);
  localDownloads[toolId] = (localDownloads[toolId] ?? 0) + 1;
  write(LOCAL_DOWNLOADS_KEY, localDownloads);
  report(toolId, 'download').catch(() => {});
}

/** Records one non-tool download (Vault GLB, animation pack, extension ZIP, etc.). Fire-and-forget. */
export function recordItemDownload(item, { name = '', category = 'Asset' } = {}) {
  const cleanItem = String(item || '').trim().toLowerCase().replace(/[^a-z0-9._:/-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 118);
  if (!cleanItem) return;
  const now = Date.now();
  const key = `item:${cleanItem}`;
  if (now - (lastDownloadAt.get(key) || 0) < DOWNLOAD_GAP_MS) return;
  lastDownloadAt.set(key, now);
  if (!shouldCount()) return;
  fetch(USAGE_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'item_download', item: cleanItem, name: String(name || cleanItem).slice(0, 120), category: String(category || 'Asset').slice(0, 48) }),
    keepalive: true,
  }).catch(() => {});
}

// One listener for every tool: a file picked (any <input type=file>) or dropped on the page while a tool
// is on screen. Capture phase, so it still counts when a tool's drop zone stops the event.
let installed = false;
function installRunCounter() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const onTool = () => current && location.pathname === current.route;
  document.addEventListener('change', (e) => {
    // The Runestone Guardian sample a tool opens with isn't a visitor's run (shared/components/SampleModel.js).
    if (onTool() && e.target?.type === 'file' && e.target.files?.length && !e.target.dataset?.abSample) recordToolRun(current.id);
  }, true);
  document.addEventListener('drop', (e) => {
    if (onTool() && e.dataTransfer?.files?.length) recordToolRun(current.id);
  }, true);
  // Tools in a sandboxed frame (public/tools/*) report their own file picks and drops (public/tools/run-beacon.js).
  window.addEventListener('message', (e) => {
    if (e.data?.type !== 'assetbench:run' || !onTool()) return;
    const fromOurFrame = [...document.querySelectorAll('iframe')].some((f) => f.contentWindow === e.source);
    if (fromOurFrame) recordToolRun(current.id);
  });
}

/** The last counts seen, available synchronously so grids render ranked at once. */
export function cachedUsageCounts() {
  const cached = read(CACHE_KEY);
  return Object.keys(cached).length ? cached : read(LOCAL_KEY);
}

let lastFetchedRuns = null;
let lastFetchedDownloads = null;

/** The last run counts seen, available synchronously for tool cards. */
export function cachedUsageRuns() {
  if (lastFetchedRuns && Object.keys(lastFetchedRuns).length) return lastFetchedRuns;
  const cached = read(CACHE_RUNS_KEY);
  return Object.keys(cached).length ? cached : read(LOCAL_RUNS_KEY);
}

/** The last download counts seen per tool, available synchronously. */
export function cachedUsageDownloads() {
  if (lastFetchedDownloads && Object.keys(lastFetchedDownloads).length) return lastFetchedDownloads;
  const cached = read(CACHE_DOWNLOADS_KEY);
  return Object.keys(cached).length ? cached : read(LOCAL_DOWNLOADS_KEY);
}

/** Formats a run count cleanly (e.g. "0 runs", "1 run", "1,240 runs"). */
export function formatRunCount(value) {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  return `${n.toLocaleString('en-GB')} ${n === 1 ? 'run' : 'runs'}`;
}

/** Fetches site-wide counts; falls back to this browser's own counts. */
export async function fetchUsageCounts() {
  try {
    const response = await fetch(USAGE_API);
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    if (!data?.counts || typeof data.counts !== 'object') throw new Error('bad payload');
    write(CACHE_KEY, data.counts);
    if (data.runs && typeof data.runs === 'object') {
      lastFetchedRuns = data.runs;
      write(CACHE_RUNS_KEY, data.runs);
    }
    if (data.downloads && typeof data.downloads === 'object') {
      lastFetchedDownloads = data.downloads;
      write(CACHE_DOWNLOADS_KEY, data.downloads);
    }
    return data.counts;
  } catch {
    return read(LOCAL_KEY);
  }
}

/**
 * Moves one tool to the first slot of a given grid row, so it holds that
 * spot however the rest are ranked. `span` gives each tool's column width
 * (the wide featured card takes 2), and a card too wide for what's left of a
 * row wraps, just as CSS grid places it. Sized for the desktop grid's
 * `columns`; narrower grids simply show it a little further down.
 */
export function placeAtRowStart(tools, id, { row = 2, columns = 4, span = () => 1 } = {}) {
  const target = tools.find((tool) => tool.id === id);
  if (!target) return tools;
  const rest = tools.filter((tool) => tool !== target);
  let used = 0;
  for (let i = 0; i < rest.length; i++) {
    if (used >= (row - 1) * columns) return [...rest.slice(0, i), target, ...rest.slice(i)];
    const width = Math.min(span(rest[i]), columns);
    const left = columns - (used % columns);
    used += width > left ? left + width : width;
  }
  return [...rest, target];
}

/**
 * Keeps two tools side by side on one row: `second` follows `first`, and the
 * pair starts on an even column so it stays together on the 4-column desktop
 * grid and the 2-column tablet grid alike. The pair moves the fewest slots
 * from where the higher ranked of the two was. `arrange` applies the grid's other fixed
 * placements (e.g. placeAtRowStart) to each try, so they can't split it.
 */
export function placePairTogether(tools, [firstId, secondId], { columns = 4, span = () => 1, arrange = (list) => list } = {}) {
  const first = tools.find((tool) => tool.id === firstId);
  const second = tools.find((tool) => tool.id === secondId);
  if (!first || !second) return arrange(tools);
  const rest = tools.filter((tool) => tool !== first && tool !== second);
  // The pair sits where the higher ranked of the two was.
  const start = Math.min(tools.indexOf(first), tools.indexOf(second));

  for (let d = 0; d <= rest.length; d++) {
    for (const i of d ? [start - d, start + d] : [start]) {
      if (i < 0 || i > rest.length) continue;
      const list = arrange([...rest.slice(0, i), first, second, ...rest.slice(i)]);
      const at = list.indexOf(first);
      if (list[at + 1] === second && columnOf(list, at, columns, span) % 2 === 0) return list;
    }
  }
  return arrange(tools);
}

/** Grid column of list[index], wrapping cards too wide for what's left of a row. */
function columnOf(list, index, columns, span) {
  let used = 0;
  for (let i = 0; ; i++) {
    const width = Math.min(span(list[i]), columns);
    const left = columns - (used % columns);
    if (width > left) used += left;
    if (i === index) return used % columns;
    used += width;
  }
}

/**
 * Orders tools by count, highest first. `pinned` ids lead in the order given;
 * ties keep the incoming order, so the caller's default ordering is the tiebreak.
 */
export function rankByUsage(tools, counts, pinned = []) {
  const pinRank = (tool) => {
    const i = pinned.indexOf(tool.id);
    return i === -1 ? pinned.length : i;
  };
  return tools
    .map((tool, i) => ({ tool, i }))
    .sort((a, b) =>
      pinRank(a.tool) - pinRank(b.tool) ||
      (counts[b.tool.id] ?? 0) - (counts[a.tool.id] ?? 0) ||
      a.i - b.i,
    )
    .map(({ tool }) => tool);
}

/**
 * Rotates the grid's second row. `ranked` is already ordered by usage: the
 * first `lead` tools keep their places (the most-used tool owns the
 * full-width headline card), then the next `pool` tools take turns filling
 * the `size` slots after them, `size` at a time. `turn` picks the set; the
 * pool tools not shown follow in rank order, then everything else.
 */
export function rotateRow(ranked, turn, { lead = 1, size = 4, pool = 12 } = {}) {
  const head = ranked.slice(0, lead);
  const candidates = ranked.slice(lead, lead + pool);
  const tail = ranked.slice(lead + pool);
  if (candidates.length <= size) return ranked;
  const sets = Math.ceil(candidates.length / size);
  const start = (((turn % sets) + sets) % sets) * size;
  const shown = [];
  for (let i = 0; i < size; i++) shown.push(candidates[(start + i) % candidates.length]);
  return [...head, ...shown, ...candidates.filter((tool) => !shown.includes(tool)), ...tail];
}

const ROTATION_KEY = 'assetbench_row_turn_v1';

/** This visit's turn for rotateRow: advances once per call (one per homepage view). */
export function nextRowTurn() {
  try {
    const turn = (Number(localStorage.getItem(ROTATION_KEY)) || 0) + 1;
    localStorage.setItem(ROTATION_KEY, String(turn));
    return turn;
  } catch {
    return Math.floor(Math.random() * 1000);
  }
}
