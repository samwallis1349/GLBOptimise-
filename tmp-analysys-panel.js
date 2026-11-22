// 🔬 Analytics Agent — HABITT (Monochrome Black & White Studio Layout).
// Removed MCP and Advert tabs. Two tabs powered by AssetBench's Cloudflare Worker API:
//   1. OVERVIEW              -> Website Visitors, Website Views, Tool Runs, Downloads from Tools, Most Used Tools
//   2. ENGAGEMENT & HISTORY  -> Most Clicked Links, Historical Data (Day / Week / Month)
import './social.css';
import './outlet.css';
import './contentAgent.css';
import './showrunner.css';
import './vaultAgent.css';
import './analasys.css'; // black and white, last so it wins

const SITE_ORIGIN = 'https://www.assetbench.co.uk';

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const fmtNum = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-GB') : '–');

const ago = (t) => {
  const ms = typeof t === 'number' ? t : Date.parse(t);
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};

const CLICK_LABELS = {
  checkout_click: 'Checkout / Unlock All',
  tripo_go: 'Tripo 3D Affiliate (/go/tripo)',
  tripo_tool_click: 'Tripo Card on Tool Pages',
  tripo_guide_click: 'Tripo Link in Guides',
  tripo_banner_click: 'Tripo Banner',
  ext_spot_click: 'Chrome Extension Spotlight',
  ext_popup_install_click: 'Extension Install CTA',
  partner_join_click: 'Partner Programme CTA',
  popup_click: 'API Popup CTA',
  fixplan_click: 'AI Fix Plan CTA',
  aisearch_click: 'AI Tool Search Click',
  vault_grid_download: 'Vault Asset Download',
  vault_mockup_save: 'Merch Studio Save',
  vscode_copy: 'VS Code Command Copy',
};

const PAGES = [
  ['overview', '◈', 'Overview'],
  ['engagement', '▤', 'Engagement & History'],
];

function weekKey(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - day + 1); // Monday of ISO week
  return `Wk ${d.toISOString().slice(0, 10)}`;
}

function monthKey(dateStr) {
  return String(dateStr || '').slice(0, 7);
}

export class AnalasysPanel {
  constructor(root, { fetchImpl = (...a) => globalThis.fetch(...a), siteOrigin = SITE_ORIGIN, onClose = () => {}, refresh = () => {} } = {}) {
    Object.assign(this, { root, fetch: fetchImpl, siteOrigin: siteOrigin.replace(/\/+$/, ''), onClose, refresh });
    this.page = 'overview';
    this.period = 'day'; // 'day' | 'week' | 'month'
    try {
      const p = localStorage.getItem('analasys-page');
      if (PAGES.some(([k]) => k === p)) this.page = p;
      const per = localStorage.getItem('analasys-period');
      if (['day', 'week', 'month'].includes(per)) this.period = per;
    } catch { /* ignore */ }

    this.statsKey = '';
    try {
      this.statsKey = localStorage.getItem('analasys-cf-stats-key') || '';
    } catch { /* ignore */ }

    this.loading = false;
    this.lastCheckedAt = null;
    this.lastMs = 0;
    this.data = {
      usage: null,
      stats: null,
      apiStats: null,
      statsStatus: null,
      error: null,
    };

    this.el = document.createElement('div');
    this.el.className = 'so-panel op-panel ca-app sr-app an-app';
    this.el.style.setProperty('--c', '#ffffff');
    this.el.innerHTML = `
      <div class="so-head">
        <span class="so-avatar op-icon an-icon">∑</span>
        <div class="so-titles">
          <b class="so-title">ANALYTICS AGENT</b>
          <small>HABITT · CLOUDFLARE API · ASSETBENCH.CO.UK</small>
        </div>
        <span class="so-pill" data-r="pill">…</span>
        <button class="so-x" data-act="close" title="Close (Esc)">✕</button>
      </div>
      <div class="ca-body" data-r="body"></div>`;

    for (const ev of ['pointerdown', 'wheel', 'click', 'keydown', 'dblclick']) {
      this.el.addEventListener(ev, (e) => e.stopPropagation());
    }
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('submit', (e) => this.onSubmit(e));
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.dispose(); });
    this.onKey = (e) => { if (e.key === 'Escape' && !e.target.closest?.('.so-panel')) this.dispose(); };
    window.addEventListener('keydown', this.onKey);
    root.append(this.el);

    this.load();
    this.timer = setInterval(() => this.load(), 30000);
  }

  async fetchJson(path, headers = {}) {
    try {
      const r = await this.fetch(`${this.siteOrigin}${path}`, { headers });
      const body = r.ok ? await r.json().catch(() => null) : null;
      return { ok: r.ok, status: r.status, body };
    } catch (e) {
      return { ok: false, status: 0, error: e.message, body: null };
    }
  }

  async load() {
    if (this.disposed) return;
    this.loading = true;
    this.draw();
    const t0 = performance.now();

    const authHeaders = this.statsKey ? { Authorization: `Bearer ${this.statsKey}` } : {};
    const calls = [
      this.fetchJson('/api/usage'),
      this.statsKey ? this.fetchJson('/api/stats', authHeaders) : Promise.resolve(null),
      this.statsKey ? this.fetchJson('/api/v1/stats?days=90', authHeaders) : Promise.resolve(null),
    ];

    const [usageRes, statsRes, apiStatsRes] = await Promise.all(calls);
    if (this.disposed) return;

    this.data = {
      usage: usageRes?.body ?? null,
      stats: statsRes?.body ?? null,
      apiStats: apiStatsRes?.body ?? null,
      statsStatus: statsRes?.status ?? apiStatsRes?.status ?? null,
      error: !usageRes?.ok ? usageRes?.error || `HTTP ${usageRes?.status}` : null,
    };
    this.lastCheckedAt = Date.now();
    this.lastMs = Math.round(performance.now() - t0);
    this.loading = false;
    this.draw();
    this.refresh();
  }

  toolRows() {
    const opens = this.data.usage?.opens ?? this.data.usage?.counts ?? {};
    const runs = this.data.usage?.runs ?? {};
    const ids = new Set([...Object.keys(opens), ...Object.keys(runs)]);
    return [...ids]
      .map((id) => ({
        id,
        opens: Number(opens[id]) || 0,
        runs: Number(runs[id]) || 0,
      }))
      .sort((a, b) => b.opens - a.opens || b.runs - a.runs || a.id.localeCompare(b.id));
  }

  clickRows() {
    const totals = this.data.apiStats?.totals ?? {};
    return Object.entries(CLICK_LABELS)
      .map(([key, label]) => ({
        key,
        label,
        clicks: Number(totals[key]) || 0,
      }))
      .filter((x) => x.clicks > 0)
      .sort((a, b) => b.clicks - a.clicks);
  }

  metrics() {
    const rows = this.toolRows();
    const toolViews = rows.reduce((s, r) => s + r.opens, 0);
    const toolRuns = rows.reduce((s, r) => s + r.runs, 0);

    const apiTotals = this.data.apiStats?.totals ?? {};
    const docsViews = Number(apiTotals.docs_view) || 0;
    const websiteViews = toolViews + docsViews;

    const visitors =
      this.data.stats?.total ??
      this.data.stats?.visitors ??
      null;

    const downloads =
      (Number(this.data.apiStats?.funnel?.free_download) || 0) +
      (Number(this.data.apiStats?.downloads) || 0) +
      (Number(apiTotals.vault_grid_download) || 0) +
      (Number(apiTotals.vault_mockup_save) || 0);

    return {
      rows,
      visitors,
      websiteViews,
      toolRuns,
      downloads: this.data.apiStats ? downloads : null,
    };
  }

  historicalBuckets() {
    // Merge daily series from Cloudflare /api/stats (trials/visitors) and /api/v1/stats (downloads, views, clicks)
    const map = new Map();
    const ensure = (date) => {
      if (!map.has(date)) {
        map.set(date, { date, visitors: 0, views: 0, downloads: 0, clicks: 0 });
      }
      return map.get(date);
    };

    for (const d of this.data.stats?.days ?? []) {
      const row = ensure(d.date);
      row.visitors += Number(d.trials) || 0;
    }

    for (const d of this.data.apiStats?.byDay ?? []) {
      const row = ensure(d.date);
      row.views += Number(d.docs_view) || 0;
      row.downloads +=
        (Number(d.free_download) || 0) +
        (Number(d.vault_grid_download) || 0) +
        (Number(d.vault_mockup_save) || 0);
      for (const [k, v] of Object.entries(d)) {
        if (k.startsWith('op:') && k !== 'op:audit') row.downloads += Number(v) || 0;
        if (k in CLICK_LABELS) row.clicks += Number(v) || 0;
      }
    }

    const daily = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (this.period === 'day') return daily.slice(-14).reverse();

    const grouped = new Map();
    for (const row of daily) {
      const key = this.period === 'week' ? weekKey(row.date) : monthKey(row.date);
      if (!grouped.has(key)) {
        grouped.set(key, { date: key, visitors: 0, views: 0, downloads: 0, clicks: 0 });
      }
      const g = grouped.get(key);
      g.visitors += row.visitors;
      g.views += row.views;
      g.downloads += row.downloads;
      g.clicks += row.clicks;
    }

    return [...grouped.values()].reverse();
  }

  draw() {
    if (this.disposed) return;
    const pill = this.el.querySelector('[data-r="pill"]');
    if (pill) {
      pill.textContent = this.loading ? 'SYNCING' : this.data.error ? 'OFFLINE' : 'LIVE';
    }

    const pages = {
      overview: () => this.overviewPage(),
      engagement: () => this.engagementPage(),
    };

    const main = this.el.querySelector('.sr-main');
    const top = main?.scrollTop ?? 0;
    this.el.querySelector('[data-r="body"]').innerHTML =
      `<div class="sr va vart an" data-page="${this.page}">${this.nav()}<div class="sr-main">${pages[this.page]()}</div></div>`;
    const m2 = this.el.querySelector('.sr-main');
    if (m2) m2.scrollTop = top;
  }

  nav() {
    const { websiteViews, toolRuns, downloads } = this.metrics();
    const state = this.loading ? 'is-busy' : '';
    return `<nav class="sr-nav" aria-label="Analytics Agent pages">
      <div class="sr-agent ${state}">
        <b class="sr-name">ANALYTICS</b>
        <p class="sr-voice" role="status" aria-live="polite">${esc(this.voice())}</p>
      </div>
      <ul>${PAGES.map(
        ([k, icon, label]) =>
          `<li><button class="sr-navbtn${this.page === k ? ' is-on' : ''}" data-act="page" data-page="${k}" ${this.page === k ? 'aria-current="page"' : ''}><i>${icon}</i><span>${label}</span></button></li>`,
      ).join('')}</ul>
      <div class="sr-navfoot">
        <div class="sr-stats">
          <span><b>${fmtNum(websiteViews)}</b>views</span>
          <span><b>${fmtNum(toolRuns)}</b>runs</span>
          <span><b>${downloads !== null ? fmtNum(downloads) : '–'}</b>dl</span>
        </div>
        <p class="sr-conn"><i></i>${this.lastCheckedAt ? `Synced ${ago(this.lastCheckedAt)} (${this.lastMs}ms)` : 'Connecting…'}</p>
        <button class="sr-mini" data-act="run">▶ Refresh</button>
      </div>
    </nav>`;
  }

  voice() {
    if (this.loading) return 'Syncing Cloudflare Worker telemetry…';
    if (this.data.error) return `Cloudflare API error: ${this.data.error}`;
    const { websiteViews, toolRuns } = this.metrics();
    return `${fmtNum(websiteViews)} website views · ${fmtNum(toolRuns)} tool runs tracked.`;
  }

  keyFormHtml() {
    return `
      <form class="an-key-form" data-form="stats-key">
        <input type="password" name="key" value="${esc(this.statsKey)}" placeholder="Cloudflare STATS_KEY (unlocks visitors, downloads, clicks & history)" />
        <button type="submit" class="sr-mini">${this.statsKey ? 'Update Key' : 'Connect'}</button>
      </form>`;
  }

  overviewPage() {
    const { rows, visitors, websiteViews, toolRuns, downloads } = this.metrics();
    const topTools = rows.slice(0, 12);
    const maxOpen = Math.max(1, topTools[0]?.opens || 1);

    const kpis = [
      { label: 'Website Visitors', value: visitors !== null ? fmtNum(visitors) : 'Key req.' },
      { label: 'Website Views', value: fmtNum(websiteViews) },
      { label: 'Tool Runs', value: fmtNum(toolRuns) },
      { label: 'Downloads from Tools', value: downloads !== null ? fmtNum(downloads) : 'Key req.' },
    ];

    return `
      <div class="sa-figs">
        ${kpis.map((x) => `<div class="sa-fig"><small>${esc(x.label)}</small><b>${esc(x.value)}</b></div>`).join('')}
      </div>

      ${!this.statsKey ? `<section class="sr-card"><header class="sr-head"><span>Cloudflare Owner Key</span><small>Optional</small></header>${this.keyFormHtml()}</section>` : ''}

      <section class="sr-card">
        <header class="sr-head">
          <span>Most Used Tools</span>
          <small>${rows.length} tools tracked</small>
        </header>
        <div class="an-bars">
          ${
            topTools.length
              ? topTools
                  .map(
                    (r) => `<div class="an-bar-row">
                      <span class="an-bar-id">${esc(r.id)}</span>
                      <span class="an-bar-track"><i style="width:${Math.max(3, Math.round((r.opens / maxOpen) * 100))}%"></i></span>
                      <span class="an-bar-num">${fmtNum(r.opens)} views · ${fmtNum(r.runs)} runs</span>
                    </div>`,
                  )
                  .join('')
              : '<p class="op-dim">No tool usage data yet.</p>'
          }
        </div>
      </section>`;
  }

  engagementPage() {
    const clicks = this.clickRows();
    const maxClicks = Math.max(1, clicks[0]?.clicks || 1);
    const buckets = this.historicalBuckets();
    const maxTotal = Math.max(
      1,
      ...buckets.map((b) => b.visitors + b.views + b.downloads + b.clicks),
    );

    const periods = [
      ['day', 'Day'],
      ['week', 'Week'],
      ['month', 'Month'],
    ];

    return `
      ${!this.statsKey || this.data.statsStatus === 401 ? `<section class="sr-card"><header class="sr-head"><span>Cloudflare Owner Key</span><small>${this.data.statsStatus === 401 ? 'HTTP 401' : 'Required for Clicks & History'}</small></header>${this.keyFormHtml()}</section>` : ''}

      <section class="sr-card">
        <header class="sr-head">
          <span>Most Clicked Links</span>
          <small>${clicks.length} tracked links</small>
        </header>
        <div class="an-bars">
          ${
            clicks.length
              ? clicks
                  .map(
                    (c) => `<div class="an-bar-row">
                      <span class="an-bar-id" title="${esc(c.key)}">${esc(c.label)}</span>
                      <span class="an-bar-track"><i style="width:${Math.max(3, Math.round((c.clicks / maxClicks) * 100))}%"></i></span>
                      <span class="an-bar-num">${fmtNum(c.clicks)} clicks</span>
                    </div>`,
                  )
                  .join('')
              : `<p class="op-dim">${this.statsKey ? 'No link clicks recorded in this window.' : 'Connect your Cloudflare STATS_KEY above to view link click data.'}</p>`
          }
        </div>
      </section>

      <section class="sr-card">
        <header class="sr-head">
          <span>Historical Data</span>
          <div class="an-period-switch" role="tablist" aria-label="History grouping">
            ${periods
              .map(
                ([k, lbl]) =>
                  `<button type="button" class="an-period-btn${this.period === k ? ' is-on' : ''}" data-act="period" data-period="${k}">${lbl}</button>`,
              )
              .join('')}
          </div>
        </header>
        <div class="an-bars">
          ${
            buckets.length
              ? buckets
                  .map((b) => {
                    const sum = b.visitors + b.views + b.downloads + b.clicks;
                    return `<div class="an-bar-row">
                      <span class="an-bar-id">${esc(b.date)}</span>
                      <span class="an-bar-track"><i style="width:${Math.max(2, Math.round((sum / maxTotal) * 100))}%"></i></span>
                      <span class="an-bar-num">${fmtNum(b.visitors)} vis · ${fmtNum(b.downloads)} dl · ${fmtNum(b.clicks)} clk</span>
                    </div>`;
                  })
                  .join('')
              : `<p class="op-dim">${this.statsKey ? 'No historical data recorded yet.' : 'Connect your Cloudflare STATS_KEY above to view Day / Week / Month history.'}</p>`
          }
        </div>
      </section>`;
  }

  onSubmit(e) {
    const form = e.target.closest('form[data-form="stats-key"]');
    if (!form) return;
    e.preventDefault();
    const val = form.querySelector('input[name="key"]')?.value?.trim() || '';
    this.statsKey = val;
    try {
      if (val) localStorage.setItem('analasys-cf-stats-key', val);
      else localStorage.removeItem('analasys-cf-stats-key');
    } catch { /* ignore */ }
    this.load();
  }

  async onClick(e) {
    const btn = e.target.closest('[data-act]');
    const act = btn?.dataset.act;
    if (act === 'page') {
      this.page = btn.dataset.page;
      try { localStorage.setItem('analasys-page', this.page); } catch { /* ignore */ }
      this.draw();
      return;
    }
    if (act === 'period') {
      this.period = btn.dataset.period;
      try { localStorage.setItem('analasys-period', this.period); } catch { /* ignore */ }
      this.draw();
      return;
    }
    if (act === 'close') return this.dispose();
    if (act === 'run') return this.load();
  }

  dispose() {
    this.disposed = true;
    clearInterval(this.timer);
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
    this.onClose();
  }
}
