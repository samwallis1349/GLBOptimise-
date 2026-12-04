/**
 * AssetBench Global Site Pulse Bus.
 *
 * Captures everything that happens across the website in real time — page routes,
 * tool opens, file drops/runs, exports/downloads, AI calls, API fetches, funnel
 * milestones, and key interactions — and streams them to the Backroom Orb Data Model
 * both within this tab and across all open AssetBench tabs via BroadcastChannel.
 *
 * Privacy-safe & zero-overhead: keeps only a short local rolling buffer (max 80 events)
 * and never transmits personal data off-device.
 */

import { getToolByRoute, TOOLS } from '../shared/config/tools.js';
import { onRouteChange } from '../app/router.js';

const STORAGE_KEY = 'assetbench_backroom_pulse_v1';
const CHANNEL_NAME = 'assetbench-site-pulse-v1';
const MAX_EVENTS = 80;

export const PULSE_TYPES = {
  route: { label: 'Navigation', color: '#FFB020', energy: 0.35 },
  tool_open: { label: 'Tool Open', color: '#38BDF8', energy: 0.55 },
  tool_run: { label: 'Tool Run', color: '#FF4D4D', energy: 0.85 },
  download: { label: 'Export / Save', color: '#34D399', energy: 0.95 },
  ai: { label: 'AI Engine', color: '#A855F7', energy: 0.9 },
  funnel: { label: 'Conversion', color: '#F59E0B', energy: 1.0 },
  api: { label: 'API Sync', color: '#2DD4BF', energy: 0.45 },
  interact: { label: 'Interaction', color: '#FDE68A', energy: 0.25 },
};

const listeners = new Set();
let channel = null;
let initialized = false;
let buffer = [];
let seq = 0;

function loadStored() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(raw)) return raw.slice(-MAX_EVENTS);
  } catch {
    /* ignore storage errors */
  }
  return [];
}

function saveStored(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-MAX_EVENTS)));
  } catch {
    /* ignore storage quota / private mode */
  }
}

function findTool(toolId, path) {
  if (toolId) return TOOLS.find((t) => t.id === toolId) || null;
  if (path) return getToolByRoute(path) || null;
  return null;
}

function deliver(event, broadcast = true) {
  buffer.push(event);
  if (buffer.length > MAX_EVENTS) buffer = buffer.slice(-MAX_EVENTS);
  saveStored(buffer);

  for (const fn of listeners) {
    try {
      fn(event);
    } catch {
      /* listener isolation */
    }
  }

  if (broadcast && channel) {
    try {
      channel.postMessage(event);
    } catch {
      /* ignore closed channel */
    }
  }

  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('assetbench:pulse', { detail: event }));
    } catch {
      /* ignore */
    }
  }
}

/**
 * Emit a live website activity event into the pulse bus.
 */
export function emitSitePulse({
  type = 'interact',
  label = '',
  toolId = null,
  path = typeof location !== 'undefined' ? location.pathname : '/',
  category = null,
  intensity = null,
  meta = null,
} = {}) {
  const spec = PULSE_TYPES[type] || PULSE_TYPES.interact;
  const tool = findTool(toolId, path);
  const event = {
    id: `${Date.now()}-${++seq}`,
    ts: Date.now(),
    type: PULSE_TYPES[type] ? type : 'interact',
    label: label || (tool ? `${spec.label} · ${tool.name}` : `${spec.label} · ${path || '/'}`),
    toolId: tool?.id || toolId || null,
    toolName: tool?.name || null,
    category: category || tool?.category || null,
    path: path || '/',
    color: spec.color,
    intensity: Math.max(0.15, Math.min(1.5, Number(intensity ?? spec.energy))),
    meta: meta || null,
  };
  deliver(event, true);
  return event;
}

/** Subscribe to all live website pulse events (including cross-tab events). */
export function onSitePulse(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Snapshot of recent website events across tabs. */
export function getRecentPulses() {
  if (!buffer.length && typeof localStorage !== 'undefined') {
    buffer = loadStored();
  }
  return [...buffer];
}

/**
 * Install global lightweight hooks once at app startup so the Backroom Orb
 * reacts to every route visit, tool run, download, AI call, and interaction.
 */
export function initSitePulse() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  buffer = loadStored();

  if (typeof BroadcastChannel === 'function') {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (e) => {
        const incoming = e.data;
        if (!incoming || !incoming.id || buffer.some((x) => x.id === incoming.id)) return;
        deliver(incoming, false);
      };
    } catch {
      channel = null;
    }
  }

  // Fallback cross-tab sync via storage event
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const next = JSON.parse(e.newValue);
      if (!Array.isArray(next) || !next.length) return;
      const latest = next[next.length - 1];
      if (latest?.id && !buffer.some((x) => x.id === latest.id)) {
        deliver(latest, false);
      }
    } catch {
      /* ignore */
    }
  });

  // 1. Route navigation hook
  onRouteChange((path) => {
    const tool = getToolByRoute(path);
    if (path === '/backroom') {
      emitSitePulse({ type: 'route', label: 'Entered Backroom Chamber', path, intensity: 0.65 });
      return;
    }
    if (tool) {
      emitSitePulse({ type: 'tool_open', label: `Opened ${tool.name}`, toolId: tool.id, path, category: tool.category });
    } else {
      emitSitePulse({ type: 'route', label: `Visited ${path === '/' ? 'Home' : path}`, path });
    }
  });

  // 2. High-signal DOM interactions (throttled so clicks feel rhythmic, not noisy)
  let lastClickAt = 0;
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target?.closest?.('a[download], button, a[href]');
      if (!target) return;
      const path = location.pathname;
      const tool = getToolByRoute(path);

      if (target instanceof HTMLAnchorElement && target.hasAttribute('download')) {
        const fname = target.getAttribute('download') || 'asset';
        emitSitePulse({
          type: 'download',
          label: tool ? `Exported from ${tool.name}` : `Downloaded ${fname}`,
          toolId: tool?.id,
          path,
        });
        return;
      }

      const now = Date.now();
      if (now - lastClickAt < 750) return;
      lastClickAt = now;

      const text = (target.textContent || target.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 38);
      if (!text) return;
      // Avoid feedback loop from Backroom's own internal camera/hud buttons
      if (target.closest?.('.ab-backroom')) return;

      emitSitePulse({
        type: 'interact',
        label: tool ? `${tool.name} · ${text}` : text,
        toolId: tool?.id,
        path,
      });
    },
    true,
  );

  // 3. File drop / pick anywhere on the site
  let lastFileAt = 0;
  const onFileActivity = (labelPrefix) => {
    const now = Date.now();
    if (now - lastFileAt < 1200) return;
    lastFileAt = now;
    const path = location.pathname;
    const tool = getToolByRoute(path);
    emitSitePulse({
      type: 'tool_run',
      label: tool ? `${labelPrefix} in ${tool.name}` : `${labelPrefix} file`,
      toolId: tool?.id,
      path,
    });
  };
  document.addEventListener(
    'change',
    (e) => {
      if (e.target?.type === 'file' && e.target.files?.length) onFileActivity('Loaded');
    },
    true,
  );
  document.addEventListener(
    'drop',
    (e) => {
      if (e.dataTransfer?.files?.length) onFileActivity('Dropped');
    },
    true,
  );

  // 4. Sandboxed tool iframe beacons
  window.addEventListener('message', (e) => {
    const t = e.data?.type;
    if (t === 'assetbench:run') {
      const tool = getToolByRoute(location.pathname);
      emitSitePulse({ type: 'tool_run', label: tool ? `Processed in ${tool.name}` : 'Tool Run', toolId: tool?.id });
    } else if (t === 'assetbench:spent') {
      const tool = getToolByRoute(location.pathname);
      emitSitePulse({ type: 'download', label: tool ? `Saved from ${tool.name}` : 'Tool Export', toolId: tool?.id });
    }
  });

  // 5. Lightweight fetch observer for AI & API telemetry (never reads/modifies bodies)
  if (typeof window.fetch === 'function' && !window.fetch.__abPulseWrapped) {
    const origFetch = window.fetch.bind(window);
    const wrapped = function abPulseFetch(input, init) {
      try {
        const rawUrl = typeof input === 'string' ? input : input?.url || '';
        if (rawUrl.startsWith('/api/') || rawUrl.includes('assetbench.co.uk/api/')) {
          const u = new URL(rawUrl, location.origin);
          const p = u.pathname;
          if (p.startsWith('/api/ai/')) {
            const op = p.replace('/api/ai/', '');
            emitSitePulse({ type: 'ai', label: `AI · ${op}`, path: location.pathname });
          } else if (p.startsWith('/api/v1/') && p !== '/api/v1/track') {
            emitSitePulse({ type: 'api', label: `Cloud API · ${p.replace('/api/v1/', '')}`, path: location.pathname });
          }
        }
      } catch {
        /* never affect fetch */
      }
      return origFetch(input, init);
    };
    wrapped.__abPulseWrapped = true;
    window.fetch = wrapped;
  }

  // Record initial landing event for this session
  const startPath = location.pathname;
  const startTool = getToolByRoute(startPath);
  if (startPath !== '/backroom') {
    emitSitePulse({
      type: startTool ? 'tool_open' : 'route',
      label: startTool ? `Opened ${startTool.name}` : `Session on ${startPath === '/' ? 'Home' : startPath}`,
      toolId: startTool?.id,
      path: startPath,
    });
  }
}
