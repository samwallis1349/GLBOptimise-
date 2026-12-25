/**
 * AssetBench Backroom — Indoors Telemetry Chamber & Living Orb Data Model.
 *
 * Route: /backroom (noindex — hidden behind the Footer door & Ctrl+K).
 * Connects to:
 *  - Live cross-tab SitePulseBus events (every navigation, tool open, file run, download, AI call, funnel click)
 *  - Live site-wide GET /api/usage counts & daily series (fires live Orb comets on real increments!)
 *  - Optional owner-only GET /api/stats unlock (Bearer STATS_KEY in sessionStorage only)
 */

import './backroom.css';
import { TOOLS, getCategoryById } from '../../shared/config/tools.js';
import { STEPS } from '../../shared/config/steps.js';
import { navigate } from '../../app/router.js';
import { emitSitePulse, getRecentPulses, onSitePulse, PULSE_TYPES } from '../../services/SitePulseBus.js';
import { cachedUsageCounts, cachedUsageRuns } from '../../services/UsageService.js';
import { createBackroomOrbScene } from './BackroomOrbScene.js';

const STATS_KEY_STORAGE = 'assetbench_backroom_stats_key';

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function fmtTime(ts) {
  const d = new Date(ts || Date.now());
  return d.toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** Owner only: each step from opening a tool to paying, last 30 days. They count events, not people. */
function journeyHtml(j) {
  if (!j) return '';
  return `<table class="br-journey"><caption>From opening a tool to paying: ${j.since ? `last ${j.days} days, counted since ${esc(j.since)}` : 'nothing counted yet'}</caption>
    ${STEPS.map(([id, label]) => `<tr><th scope="row">${label}</th><td>${fmtNum(j.steps?.[id])}</td></tr>`).join('')}</table>`;
}

function fmtNum(n) {
  return Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('en-GB');
}

function pickWeightedTool(opens, runs) {
  const active = TOOLS.filter((t) => t.status !== 'paused');
  if (!active.length) return null;
  let totalW = 0;
  const weights = active.map((t) => {
    const w = 1 + (Number(opens[t.id]) || 0) + (Number(runs[t.id]) || 0) * 3;
    totalW += w;
    return w;
  });
  let r = Math.random() * totalW;
  for (let i = 0; i < active.length; i++) {
    r -= weights[i];
    if (r <= 0) return active[i];
  }
  return active[0];
}

export function render(container) {
  // Keep search crawlers out of the private Backroom
  let robotsMeta = document.querySelector('meta[name="robots"]');
  const prevRobots = robotsMeta?.getAttribute('content') ?? null;
  if (!robotsMeta) {
    robotsMeta = document.createElement('meta');
    robotsMeta.name = 'robots';
    document.head.appendChild(robotsMeta);
  }
  robotsMeta.setAttribute('content', 'noindex, nofollow');
  document.title = 'Backroom · Orb Data Model | Asset Bench';
  document.body.classList.add('is-backroom-page');

  container.innerHTML = '';
  const root = document.createElement('section');
  root.className = 'ab-backroom';
  root.innerHTML = `
    <div class="br-stage" aria-label="3D Indoor Backroom Orb Data Model"></div>

    <!-- Hover Tooltip for Orbiting Tool Nodes -->
    <div class="br-tooltip" hidden></div>

    <!-- TOP BAR HUD -->
    <header class="br-hud-top">
      <div class="br-brand-pill">
        <span class="br-live-dot" aria-hidden="true"></span>
        <div class="br-brand-copy">
          <span class="br-eyebrow">INDOORS · WEBSITE BACKROOM</span>
          <h1 class="br-title">ORB DATA MODEL <span class="br-core-tag">CORE 01</span></h1>
        </div>
      </div>

      <div class="br-controls-bar">
        <div class="br-cam-group" role="group" aria-label="Indoor room camera views">
          <button type="button" class="br-pill is-active" data-cam="pedestal">Pedestal</button>
          <button type="button" class="br-pill" data-cam="closeup">Core Close-Up</button>
          <button type="button" class="br-pill" data-cam="desk">Control Desk</button>
          <button type="button" class="br-pill" data-cam="overhead">Vault View</button>
        </div>

        <button type="button" class="br-pill is-active" data-toggle="orbit" title="Slowly orbit inside the room">Auto-Orbit</button>
        <button type="button" class="br-pill is-active" data-toggle="ambient" title="Replay weighted live site traffic heartbeat">Site Heartbeat</button>
        <button type="button" class="br-pill" data-action="stats-key" title="Unlock owner /api/stats telemetry (visitors & sales)">Stats Key</button>
        <button type="button" class="br-pill" data-toggle="hud" title="Hide or show HUD overlay (H)">Hide HUD</button>
        <a class="br-pill br-exit-btn" href="/">← Front Site</a>
      </div>
    </header>

    <!-- OWNER STATS KEY POPOVER -->
    <div class="br-key-drawer" hidden>
      <div class="br-key-row">
        <label for="br-stats-input">Owner <code>STATS_KEY</code> (kept in sessionStorage only):</label>
        <input id="br-stats-input" type="password" class="br-key-input" placeholder="Paste STATS_KEY to pull live visitors & sales…" autocomplete="off" />
        <button type="button" class="br-pill is-active" data-action="save-stats-key">Connect</button>
        <button type="button" class="br-pill" data-action="close-stats-key">Close</button>
      </div>
      <div class="br-key-status" data-stats-status></div>
    </div>

    <!-- BOTTOM LEFT: LIVE WEBSITE EVENT STREAM -->
    <aside class="br-panel br-feed-panel" aria-label="Live website activity stream">
      <div class="br-panel-head">
        <div>
          <span class="br-panel-kicker">REAL-TIME PULSE BUS</span>
          <h2 class="br-panel-title">Live Website Activity</h2>
        </div>
        <span class="br-sync-badge" data-sync-badge>Syncing /api/usage…</span>
      </div>

      <div class="br-sim-row" aria-label="Fire test website event into Orb">
        <span class="br-sim-lbl">Pulse:</span>
        <button type="button" class="br-chip br-chip--run" data-fire="tool_run">Tool Run</button>
        <button type="button" class="br-chip br-chip--dl" data-fire="download">Export</button>
        <button type="button" class="br-chip br-chip--ai" data-fire="ai">AI Call</button>
        <button type="button" class="br-chip br-chip--funnel" data-fire="funnel">Sale / Unlock</button>
        <button type="button" class="br-chip br-chip--burst" data-fire="burst">Traffic Wave</button>
      </div>

      <ul class="br-feed-list" data-feed-list></ul>
      <p class="br-feed-hint">Open any AssetBench tool in another tab — every click, file drop, export &amp; AI call fires live into the Orb.</p>
    </aside>

    <!-- BOTTOM RIGHT: ORB DATA TELEMETRY & SELECTED TOOL NODE -->
    <aside class="br-panel br-metrics-panel" aria-label="Orb data readout">
      <div class="br-panel-head">
        <div>
          <span class="br-panel-kicker">SITE TELEMETRY MODEL</span>
          <h2 class="br-panel-title">Orb Data State</h2>
        </div>
        <span class="br-energy-readout" data-energy-readout>24% RPM</span>
      </div>

      <div class="br-kpi-grid">
        <div class="br-kpi">
          <span class="br-kpi-lbl">Site Tool Opens</span>
          <strong class="br-kpi-val" data-kpi="opens">—</strong>
        </div>
        <div class="br-kpi">
          <span class="br-kpi-lbl">Site Tool Runs</span>
          <strong class="br-kpi-val" data-kpi="runs">—</strong>
        </div>
        <div class="br-kpi">
          <span class="br-kpi-lbl">Orbiting Tools</span>
          <strong class="br-kpi-val" data-kpi="tools">—</strong>
        </div>
        <div class="br-kpi">
          <span class="br-kpi-lbl">Pulses Captured</span>
          <strong class="br-kpi-val" data-kpi="pulses">0</strong>
        </div>
      </div>

      <!-- Optional owner /api/stats row (shown once STATS_KEY connects) -->
      <div class="br-owner-stats" data-owner-stats hidden></div>

      <!-- Category Orbital Distribution Bar -->
      <div class="br-cat-bar-wrap">
        <div class="br-cat-bar" data-cat-bar></div>
        <div class="br-cat-legend">
          <span><i style="background:#38BDF8"></i>Build</span>
          <span><i style="background:#A855F7"></i>Anim</span>
          <span><i style="background:#FFB020"></i>Optimise</span>
          <span><i style="background:#F472B6"></i>Inspect</span>
        </div>
      </div>

      <!-- Interactive Selected Tool Node Inspector -->
      <div class="br-inspector" data-inspector>
        <div class="br-inspector-empty">Click any glowing node orbiting the Orb to inspect its live telemetry, or drag to look around the Backroom.</div>
      </div>
    </aside>

    <!-- FLOATING SHOW-HUD PILL (only visible when HUD is hidden) -->
    <button type="button" class="br-show-hud-btn" data-toggle="hud" hidden>Show Backroom HUD (H)</button>
  `;
  container.appendChild(root);

  const stageEl = root.querySelector('.br-stage');
  const tooltipEl = root.querySelector('.br-tooltip');
  const feedListEl = root.querySelector('[data-feed-list]');
  const syncBadgeEl = root.querySelector('[data-sync-badge]');
  const energyEl = root.querySelector('[data-energy-readout]');
  const kpiOpensEl = root.querySelector('[data-kpi="opens"]');
  const kpiRunsEl = root.querySelector('[data-kpi="runs"]');
  const kpiToolsEl = root.querySelector('[data-kpi="tools"]');
  const kpiPulsesEl = root.querySelector('[data-kpi="pulses"]');
  const catBarEl = root.querySelector('[data-cat-bar]');
  const inspectorEl = root.querySelector('[data-inspector]');
  const ownerStatsEl = root.querySelector('[data-owner-stats]');
  const keyDrawerEl = root.querySelector('.br-key-drawer');
  const keyInputEl = root.querySelector('#br-stats-input');
  const keyStatusEl = root.querySelector('[data-stats-status]');
  const showHudBtn = root.querySelector('.br-show-hud-btn');

  const activeTools = TOOLS.filter((t) => t.status !== 'paused');
  kpiToolsEl.textContent = String(activeTools.length);

  let opensMap = { ...cachedUsageCounts() };
  let runsMap = { ...cachedUsageRuns() };
  let pulseCount = 0;
  let autoOrbitOn = true;
  let ambientOn = true;
  let hudHidden = false;
  let orbScene = null;

  function renderInspector(info) {
    if (!info?.tool) return;
    const cat = getCategoryById(info.tool.category);
    inspectorEl.innerHTML = `
      <div class="br-insp-head">
        <span class="br-insp-dot" style="background:${esc(info.colorHex)}"></span>
        <div class="br-insp-meta">
          <strong>${esc(info.tool.name)}</strong>
          <span>${esc(cat?.label || info.tool.category)}</span>
        </div>
        <button type="button" class="br-pill is-active br-open-tool-btn">Open Tool →</button>
      </div>
      <div class="br-insp-nums">
        <span><b>${fmtNum(info.opens)}</b> opens</span>
        <span><b>${fmtNum(info.runs)}</b> runs</span>
        <span><code>${esc(info.tool.route)}</code></span>
      </div>
    `;
    inspectorEl.querySelector('.br-open-tool-btn')?.addEventListener('click', () => {
      navigate(info.tool.route);
    });
  }

  function appendFeedItem(ev) {
    pulseCount++;
    kpiPulsesEl.textContent = fmtNum(pulseCount);

    const spec = PULSE_TYPES[ev.type] || PULSE_TYPES.interact;
    const li = document.createElement('li');
    li.className = 'br-feed-item';
    li.innerHTML = `
      <span class="br-feed-dot" style="background:${esc(ev.color || spec.color)}"></span>
      <span class="br-feed-type" style="color:${esc(ev.color || spec.color)}">${esc(spec.label)}</span>
      <span class="br-feed-msg">${esc(ev.label)}</span>
      <time class="br-feed-time">${fmtTime(ev.ts)}</time>
    `;
    feedListEl.prepend(li);
    while (feedListEl.children.length > 26) {
      feedListEl.lastElementChild?.remove();
    }
  }

  function updateUsageUI() {
    let oSum = 0;
    let rSum = 0;
    const catTotals = { build: 0, animation: 0, optimise: 0, inspect: 0 };

    for (const t of activeTools) {
      const o = Number(opensMap[t.id]) || 0;
      const r = Number(runsMap[t.id]) || 0;
      oSum += o;
      rSum += r;
      if (catTotals[t.category] !== undefined) {
        catTotals[t.category] += o + r * 2 + 1;
      }
    }

    kpiOpensEl.textContent = fmtNum(oSum);
    kpiRunsEl.textContent = fmtNum(rSum);

    const totalCat = Object.values(catTotals).reduce((a, b) => a + b, 0) || 1;
    const catColors = { build: '#38BDF8', animation: '#A855F7', optimise: '#FFB020', inspect: '#F472B6' };
    catBarEl.innerHTML = Object.entries(catTotals)
      .map(
        ([k, v]) =>
          `<span style="width:${((v / totalCat) * 100).toFixed(1)}%;background:${catColors[k]}" title="${k}: ${Math.round((v / totalCat) * 100)}%"></span>`,
      )
      .join('');

    orbScene?.setUsageData({ opens: opensMap, runs: runsMap });
  }

  // Mount 3D Indoor Backroom & Orb Scene
  try {
    orbScene = createBackroomOrbScene(stageEl, {
      tools: activeTools,
      onSelectTool: (info) => renderInspector(info),
      onHoverTool: (info) => {
        if (!info) {
          tooltipEl.hidden = true;
          return;
        }
        const rect = root.getBoundingClientRect();
        tooltipEl.hidden = false;
        tooltipEl.style.left = `${Math.min(rect.width - 230, Math.max(14, info.x - rect.left + 16))}px`;
        tooltipEl.style.top = `${Math.min(rect.height - 80, Math.max(14, info.y - rect.top - 16))}px`;
        tooltipEl.innerHTML = `
          <div class="br-tt-title"><i style="background:${esc(info.colorHex)}"></i>${esc(info.tool.name)}</div>
          <div class="br-tt-meta">${fmtNum(info.opens)} opens · ${fmtNum(info.runs)} runs</div>
        `;
      },
      onOrbClick: () => {
        appendFeedItem({
          type: 'api',
          label: 'Orb Harmonic Diagnostic Ping',
          color: '#FFB020',
          ts: Date.now(),
        });
      },
    });
  } catch (err) {
    stageEl.innerHTML = `<div class="br-webgl-fallback"><h2>3D Backroom Orb requires WebGL</h2><p>${esc(err.message)}</p></div>`;
  }

  updateUsageUI();

  // Replay recent real events from this browser/tabs on entry
  const recent = getRecentPulses().slice(-10);
  if (recent.length) {
    recent.forEach((ev, idx) => {
      appendFeedItem(ev);
      setTimeout(() => orbScene?.triggerEvent(ev), 180 + idx * 140);
    });
  } else {
    appendFeedItem({
      type: 'route',
      label: 'Backroom Orb Core Online · Listening across all tabs',
      color: '#FFB020',
      ts: Date.now(),
    });
  }

  // Subscribe to ALL real-time site events (same tab & other open AssetBench tabs)
  const unsubscribePulse = onSitePulse((ev) => {
    appendFeedItem(ev);
    orbScene?.triggerEvent(ev);
  });

  // Live poll GET /api/usage to sync site-wide counts and animate REAL live deltas!
  let usageLoadedOnce = false;
  async function syncLiveUsage() {
    try {
      const res = await fetch('/api/usage', { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      const nextOpens = data?.opens || data?.counts || {};
      const nextRuns = data?.runs || {};

      if (usageLoadedOnce) {
        for (const t of activeTools) {
          const dOpen = (Number(nextOpens[t.id]) || 0) - (Number(opensMap[t.id]) || 0);
          const dRun = (Number(nextRuns[t.id]) || 0) - (Number(runsMap[t.id]) || 0);
          if (dOpen > 0) {
            const ev = {
              type: 'tool_open',
              toolId: t.id,
              label: `Live visitor opened ${t.name} (+${dOpen})`,
              color: PULSE_TYPES.tool_open.color,
              intensity: 0.72,
              ts: Date.now(),
            };
            appendFeedItem(ev);
            orbScene?.triggerEvent(ev);
          }
          if (dRun > 0) {
            const ev = {
              type: 'tool_run',
              toolId: t.id,
              label: `Live visitor processed file in ${t.name} (+${dRun})`,
              color: PULSE_TYPES.tool_run.color,
              intensity: 0.95,
              ts: Date.now(),
            };
            appendFeedItem(ev);
            orbScene?.triggerEvent(ev);
          }
        }
      } else {
        usageLoadedOnce = true;
        // Fire an initial orbital greeting from the top 3 live tools
        const top3 = [...activeTools]
          .sort((a, b) => ((Number(nextOpens[b.id]) || 0) + (Number(nextRuns[b.id]) || 0) * 3) - ((Number(nextOpens[a.id]) || 0) + (Number(nextRuns[a.id]) || 0) * 3))
          .slice(0, 3);
        top3.forEach((tool, idx) => {
          setTimeout(() => {
            orbScene?.triggerEvent({
              type: 'api',
              toolId: tool.id,
              color: '#FFB020',
              intensity: 0.65,
            });
          }, 300 + idx * 240);
        });
      }

      opensMap = nextOpens;
      runsMap = nextRuns;
      updateUsageUI();
      syncBadgeEl.textContent = `Live · /api/usage (${fmtTime(Date.now())})`;
      syncBadgeEl.classList.add('is-live');
    } catch {
      syncBadgeEl.textContent = 'Local Pulse Mode';
      syncBadgeEl.classList.remove('is-live');
    }
  }
  syncLiveUsage();
  const usagePollTimer = setInterval(syncLiveUsage, 20000);

  // Optional owner-only /api/stats polling (if STATS_KEY is saved in sessionStorage)
  async function syncOwnerStats(key) {
    if (!key) return;
    try {
      const res = await fetch('/api/stats', { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) {
        keyStatusEl.textContent = res.status === 401 ? 'Invalid STATS_KEY.' : `Stats endpoint returned ${res.status}.`;
        return;
      }
      const stats = await res.json();
      ownerStatsEl.hidden = false;
      const salesTotal = (stats.sales?.amounts || [])
        .map((a) => `${a.currency} ${(Number(a.cents || 0) / 100).toFixed(2)}`)
        .join(' · ');
      ownerStatsEl.innerHTML = `
        <span><b>${fmtNum(stats.today)}</b> today</span>
        <span><b>${fmtNum(stats.last7)}</b> 7d</span>
        <span><b>${fmtNum(stats.total)}</b> visitors</span>
        <span><b>${fmtNum(stats.sales?.count)}</b> sales${salesTotal ? ` (${esc(salesTotal)})` : ''}</span>
        ${journeyHtml(stats.journey)}
      `;
      keyStatusEl.textContent = 'Connected to live /api/stats.';
      keyDrawerEl.hidden = true;
      orbScene?.triggerEvent({ type: 'funnel', color: '#34D399', intensity: 1.0 });
    } catch {
      keyStatusEl.textContent = 'Could not reach /api/stats from this host.';
    }
  }

  const savedStatsKey = sessionStorage.getItem(STATS_KEY_STORAGE) || '';
  if (savedStatsKey) {
    keyInputEl.value = savedStatsKey;
    syncOwnerStats(savedStatsKey);
  }

  // Weighted live site heartbeat so the Orb gently breathes with real tool popularity
  const heartbeatTimer = setInterval(() => {
    if (!ambientOn || document.hidden || !orbScene) return;
    const tool = pickWeightedTool(opensMap, runsMap);
    if (!tool) return;
    const roll = Math.random();
    const type = roll < 0.45 ? 'tool_open' : roll < 0.78 ? 'tool_run' : roll < 0.9 ? 'download' : 'ai';
    const spec = PULSE_TYPES[type];
    orbScene.triggerEvent({
      type,
      toolId: tool.id,
      color: spec.color,
      intensity: spec.energy * 0.65,
    });
  }, 2600);

  // Energy readout ticker
  const energyTimer = setInterval(() => {
    if (!orbScene) return;
    const pct = Math.round(orbScene.getEnergy() * 100);
    energyEl.textContent = `${pct}% ENERGY`;
  }, 250);

  // =========================================================================
  // UI CONTROLS & SHORTCUTS
  // =========================================================================
  const camBtns = [...root.querySelectorAll('[data-cam]')];
  camBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      camBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      orbScene?.setCameraPreset(btn.dataset.cam);
    });
  });

  const orbitBtn = root.querySelector('[data-toggle="orbit"]');
  orbitBtn?.addEventListener('click', () => {
    autoOrbitOn = !autoOrbitOn;
    orbitBtn.classList.toggle('is-active', autoOrbitOn);
    orbScene?.setAutoOrbit(autoOrbitOn);
  });

  const ambientBtn = root.querySelector('[data-toggle="ambient"]');
  ambientBtn?.addEventListener('click', () => {
    ambientOn = !ambientOn;
    ambientBtn.classList.toggle('is-active', ambientOn);
  });

  function setHudHidden(next) {
    hudHidden = next;
    root.classList.toggle('is-hud-hidden', hudHidden);
    showHudBtn.hidden = !hudHidden;
  }

  root.querySelectorAll('[data-toggle="hud"]').forEach((btn) => {
    btn.addEventListener('click', () => setHudHidden(!hudHidden));
  });

  root.querySelector('[data-action="stats-key"]')?.addEventListener('click', () => {
    keyDrawerEl.hidden = !keyDrawerEl.hidden;
    if (!keyDrawerEl.hidden) keyInputEl.focus();
  });
  root.querySelector('[data-action="close-stats-key"]')?.addEventListener('click', () => {
    keyDrawerEl.hidden = true;
  });
  root.querySelector('[data-action="save-stats-key"]')?.addEventListener('click', () => {
    const val = keyInputEl.value.trim();
    if (!val) {
      sessionStorage.removeItem(STATS_KEY_STORAGE);
      ownerStatsEl.hidden = true;
      keyStatusEl.textContent = 'Cleared.';
      return;
    }
    sessionStorage.setItem(STATS_KEY_STORAGE, val);
    syncOwnerStats(val);
  });

  // Test Event Fire buttons (immediately fires real pulses across the Orb & indoor room)
  root.querySelectorAll('[data-fire]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.fire;
      if (kind === 'burst') {
        const types = ['tool_open', 'tool_run', 'ai', 'download', 'funnel'];
        types.forEach((t, idx) => {
          setTimeout(() => {
            const tool = pickWeightedTool(opensMap, runsMap);
            emitSitePulse({
              type: t,
              toolId: tool?.id,
              label: tool ? `Traffic wave · ${tool.name}` : 'Traffic wave surge',
              intensity: 1.05,
            });
          }, idx * 180);
        });
        return;
      }
      const tool = pickWeightedTool(opensMap, runsMap);
      const labels = {
        tool_run: tool ? `Processed asset in ${tool.name}` : 'Tool Run',
        download: tool ? `Exported asset from ${tool.name}` : 'Asset Export',
        ai: 'AI Engine · FLUX.2 / Route',
        funnel: 'All Access Key Activated',
      };
      emitSitePulse({
        type: kind,
        toolId: tool?.id,
        label: labels[kind] || kind,
        intensity: kind === 'funnel' ? 1.25 : 0.95,
      });
    });
  });

  function onKeyDown(e) {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'h' || e.key === 'H') setHudHidden(!hudHidden);
    if (e.key === '1') camBtns[0]?.click();
    if (e.key === '2') camBtns[1]?.click();
    if (e.key === '3') camBtns[2]?.click();
    if (e.key === '4') camBtns[3]?.click();
  }
  window.addEventListener('keydown', onKeyDown);

  return () => {
    unsubscribePulse();
    clearInterval(usagePollTimer);
    clearInterval(heartbeatTimer);
    clearInterval(energyTimer);
    window.removeEventListener('keydown', onKeyDown);
    orbScene?.destroy();
    document.body.classList.remove('is-backroom-page');
    if (prevRobots === null) robotsMeta?.remove();
    else robotsMeta?.setAttribute('content', prevRobots);
  };
}
