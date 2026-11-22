// 🔬 Analasys — Website Analytics & Cloudflare API Desk (Black & White monochrome studio layout).
// Removed MCP Agent & Advert Card. Pulls live website telemetry directly from AssetBench's
// Cloudflare Worker API (/api/usage, /api/vault/listings, /api/merch/designs, /version.json, /api/stats).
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

// Left tabs (Vault Artist studio rail): pure Website Cloudflare API data — no MCP Agent, no Advert Card.
const PAGES = [
  ['overview', '◈', 'Overview'],
  ['tools', '▤', 'Tool Usage'],
  ['catalog', '◫', 'Vault & Merch'],
  ['stats', '◷', 'Trials & Sales'],
];

export class AnalasysPanel {
  constructor(root, { fetchImpl = (...a) => globalThis.fetch(...a), siteOrigin = SITE_ORIGIN, onClose = () => {}, refresh = () => {} } = {}) {
    Object.assign(this, { root, fetch: fetchImpl, siteOrigin: siteOrigin.replace(/\/+$/, ''), onClose, refresh });
    this.page = 'overview';
    try {
      const p = localStorage.getItem('analasys-page');
      if (PAGES.some(([k]) => k === p)) this.page = p;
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
      vault: null,
      merch: null,
      version: null,
      stats: null,
      checks: [],
    };

    this.el = document.createElement('div');
    this.el.className = 'so-panel op-panel ca-app sr-app an-app';
    this.el.style.setProperty('--c', '#ffffff');
    this.el.innerHTML = `
      <div class="so-head">
        <span class="so-avatar op-icon an-icon">∑</span>
        <div class="so-titles">
          <b class="so-title">ANALASYS</b>
          <small>CLOUDFLARE WORKER API · ASSETBENCH.CO.UK · LIVE TELEMETRY</small>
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

  async fetchEndpoint(path, label, headers = {}) {
    const t0 = performance.now();
    try {
      const r = await this.fetch(`${this.siteOrigin}${path}`, { headers });
      const ms = Math.round(performance.now() - t0);
      const ok = r.ok;
      const body = ok ? await r.json().catch(() => null) : null;
      return { ok, status: r.status, ms, path, label, body };
    } catch (e) {
      return { ok: false, status: 0, ms: Math.round(performance.now() - t0), path, label, error: e.message, body: null };
    }
  }

  async load() {
    if (this.disposed) return;
    this.loading = true;
    this.draw();
    const t0 = performance.now();

    const calls = [
      this.fetchEndpoint('/api/usage', 'Tool Usage (Durable Object)'),
      this.fetchEndpoint('/api/vault/listings', 'Vault Listings (R2/KV)'),
      this.fetchEndpoint('/api/merch/designs', 'Merch Designs (R2/KV)'),
      this.fetchEndpoint('/version.json', 'Cloudflare Build Version'),
    ];
    if (this.statsKey) {
      calls.push(this.fetchEndpoint('/api/stats', 'Trials & Sales (KV)', { Authorization: `Bearer ${this.statsKey}` }));
    }

    const [usageRes, vaultRes, merchRes, versionRes, statsRes] = await Promise.all(calls);
    if (this.disposed) return;

    this.data = {
      usage: usageRes.body,
      vault: vaultRes.body,
      merch: merchRes.body,
      version: versionRes.body,
      stats: statsRes?.body ?? null,
      statsStatus: statsRes?.status ?? null,
      checks: [usageRes, vaultRes, merchRes, versionRes, ...(statsRes ? [statsRes] : [])],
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

  summary() {
    const rows = this.toolRows();
    const totalOpens = rows.reduce((s, r) => s + r.opens, 0);
    const totalRuns = rows.reduce((s, r) => s + r.runs, 0);
    const vaultItems = Array.isArray(this.data.vault?.listings)
      ? this.data.vault.listings
      : Array.isArray(this.data.vault)
        ? this.data.vault
        : [];
    const merchItems = Array.isArray(this.data.merch?.designs)
      ? this.data.merch.designs
      : Array.isArray(this.data.merch)
        ? this.data.merch
        : [];
    const down = this.data.checks.filter((c) => !c.ok).length;
    return { rows, totalOpens, totalRuns, vaultItems, merchItems, down };
  }

  draw() {
    if (this.disposed) return;
    const { down } = this.summary();
    const pill = this.el.querySelector('[data-r="pill"]');
    if (pill) {
      pill.textContent = this.loading ? 'SYNCING' : !this.lastCheckedAt ? 'NEW' : down > 0 ? `${down} ERR` : 'LIVE';
    }

    const pages = {
      overview: () => this.overviewPage(),
      tools: () => this.toolsPage(),
      catalog: () => this.catalogPage(),
      stats: () => this.statsPage(),
    };

    const main = this.el.querySelector('.sr-main');
    const top = main?.scrollTop ?? 0;
    this.el.querySelector('[data-r="body"]').innerHTML =
      `<div class="sr va vart an" data-page="${this.page}">${this.nav()}<div class="sr-main">${pages[this.page]()}</div></div>`;
    const m2 = this.el.querySelector('.sr-main');
    if (m2) m2.scrollTop = top;
  }

  nav() {
    const { rows, totalOpens, totalRuns, vaultItems, down } = this.summary();
    const state = this.loading ? 'is-busy' : '';
    const badge = (k) => {
      if (k === 'overview' && down > 0) return `<small>${down}</small>`;
      if (k === 'tools' && rows.length) return `<small>${rows.length}</small>`;
      if (k === 'catalog' && vaultItems.length) return `<small>${vaultItems.length}</small>`;
      return '';
    };
    return `<nav class="sr-nav" aria-label="Analasys pages">
      <div class="sr-agent ${state}">
        <b class="sr-name">ANALASYS</b>
        <p class="sr-voice" role="status" aria-live="polite">${esc(this.voice())}</p>
      </div>
      <ul>${PAGES.map(
        ([k, icon, label]) =>
          `<li><button class="sr-navbtn${this.page === k ? ' is-on' : ''}" data-act="page" data-page="${k}" ${this.page === k ? 'aria-current="page"' : ''}><i>${icon}</i><span>${label}</span>${badge(k)}</button></li>`,
      ).join('')}</ul>
      <div class="sr-navfoot">
        <div class="sr-stats">
          <span><b>${fmtNum(totalOpens)}</b>opens</span>
          <span><b>${fmtNum(totalRuns)}</b>runs</span>
          <span><b>${vaultItems.length}</b>vault</span>
        </div>
        <p class="sr-conn"><i></i>${this.lastCheckedAt ? `Synced ${ago(this.lastCheckedAt)} (${this.lastMs}ms)` : 'Connecting…'}</p>
        <button class="sr-mini" data-act="run">▶ Refresh API</button>
      </div>
    </nav>`;
  }

  voice() {
    if (this.loading) return 'Pulling live Cloudflare API telemetry…';
    if (!this.lastCheckedAt) return 'Press ▶ Refresh API to query Cloudflare.';
    const { totalOpens, totalRuns, down } = this.summary();
    if (down > 0) return `${down} Cloudflare endpoint${down === 1 ? '' : 's'} returned an error.`;
    return `Live Cloudflare Worker online · ${fmtNum(totalOpens)} tool opens and ${fmtNum(totalRuns)} runs recorded.`;
  }

  overviewPage() {
    const { rows, totalOpens, totalRuns, vaultItems, merchItems } = this.summary();
    const buildVer = this.data.version?.version || this.data.version?.builtAt || '–';
    const top5 = rows.slice(0, 6);
    const maxOpen = Math.max(1, top5[0]?.opens || 1);

    const figs = [
      { label: 'Total Tool Opens', value: fmtNum(totalOpens) },
      { label: 'Total Tool Runs', value: fmtNum(totalRuns) },
      { label: 'Vault Listings', value: fmtNum(vaultItems.length) },
      { label: 'Merch Designs', value: fmtNum(merchItems.length) },
    ];

    return `
      <div class="sa-figs">
        ${figs.map((x) => `<div class="sa-fig"><small>${esc(x.label)}</small><b>${esc(x.value)}</b></div>`).join('')}
      </div>

      <section class="sr-card">
        <header class="sr-head"><span>Top Tools (Cloudflare Durable Object)</span><small>Build ${esc(String(buildVer).slice(0, 19))}</small></header>
        <div class="an-bars">
          ${
            top5.length
              ? top5
                  .map(
                    (r) => `<div class="an-bar-row">
                      <span class="an-bar-id">${esc(r.id)}</span>
                      <span class="an-bar-track"><i style="width:${Math.max(3, Math.round((r.opens / maxOpen) * 100))}%"></i></span>
                      <span class="an-bar-num">${fmtNum(r.opens)} opens · ${fmtNum(r.runs)} runs</span>
                    </div>`,
                  )
                  .join('')
              : '<p class="op-dim">No usage data yet.</p>'
          }
        </div>
      </section>

      <section class="sr-card">
        <header class="sr-head"><span>Cloudflare Worker Endpoints</span><small>${this.siteOrigin}</small></header>
        ${this.data.checks
          .map(
            (c) => `<article class="sa-find is-${c.ok ? 'ok' : 'bad'}">
              <span class="sa-mark">${c.ok ? '✓' : '✕'}</span>
              <div><b>${esc(c.label)}</b><p>${esc(c.path)} · HTTP ${c.status || 'ERR'} · ${c.ms} ms${c.error ? ` · ${esc(c.error)}` : ''}</p></div>
            </article>`,
          )
          .join('')}
      </section>`;
  }

  toolsPage() {
    const { rows, totalOpens, totalRuns } = this.summary();
    const maxOpen = Math.max(1, rows[0]?.opens || 1);
    return `
      <section class="sr-card">
        <header class="sr-head">
          <span>All Tools · Live Cloudflare /api/usage</span>
          <small>${rows.length} tools · ${fmtNum(totalOpens)} opens · ${fmtNum(totalRuns)} runs</small>
        </header>
        <div class="an-bars">
          ${
            rows.length
              ? rows
                  .map((r) => {
                    const rate = r.opens > 0 ? `${Math.round((r.runs / r.opens) * 100)}%` : '–';
                    return `<div class="an-bar-row">
                      <span class="an-bar-id">${esc(r.id)}</span>
                      <span class="an-bar-track"><i style="width:${Math.max(2, Math.round((r.opens / maxOpen) * 100))}%"></i></span>
                      <span class="an-bar-num">${fmtNum(r.opens)} / ${fmtNum(r.runs)} (${rate})</span>
                    </div>`;
                  })
                  .join('')
              : '<p class="op-dim">No tool usage recorded yet.</p>'
          }
        </div>
      </section>`;
  }

  catalogPage() {
    const { vaultItems, merchItems } = this.summary();
    return `
      <section class="sr-card">
        <header class="sr-head"><span>Vault Listings (/api/vault/listings)</span><small>${vaultItems.length} live</small></header>
        <div class="op-feed">
          ${
            vaultItems.length
              ? vaultItems
                  .slice(0, 20)
                  .map(
                    (item) => `<article class="op-item">
                      <header><b>${esc(item.name || item.title || item.id)}</b><small>${esc(item.category || item.kind || '3D Asset')}</small></header>
                      ${item.price ? `<p>${esc(item.price)}</p>` : ''}
                    </article>`,
                  )
                  .join('')
              : '<p class="op-dim">No live vault listings returned.</p>'
          }
        </div>
      </section>

      <section class="sr-card">
        <header class="sr-head"><span>Merch Studio Designs (/api/merch/designs)</span><small>${merchItems.length} live</small></header>
        <div class="op-feed">
          ${
            merchItems.length
              ? merchItems
                  .slice(0, 20)
                  .map(
                    (d) => `<article class="op-item">
                      <header><b>${esc(d.name || d.title || d.id)}</b><small>${esc(d.createdAt ? ago(d.createdAt) : 'Published')}</small></header>
                    </article>`,
                  )
                  .join('')
              : '<p class="op-dim">No merch designs returned.</p>'
          }
        </div>
      </section>`;
  }

  statsPage() {
    const s = this.data.stats;
    const form = `
      <form class="an-key-form" data-form="stats-key">
        <input type="password" name="key" value="${esc(this.statsKey)}" placeholder="Cloudflare Worker STATS_KEY (Bearer token)" />
        <button type="submit" class="sr-mini">Connect /api/stats</button>
      </form>`;

    if (!s) {
      const note =
        this.data.statsStatus === 401
          ? 'STATS_KEY rejected (HTTP 401). Check your Worker secret.'
          : 'Enter your Cloudflare Worker STATS_KEY to view private 30-day trials & sales from /api/stats.';
      return `<section class="sr-card"><header class="sr-head"><span>Cloudflare /api/stats</span><small>Owner Key</small></header>${form}<p class="op-dim">${esc(note)}</p></section>`;
    }

    const days = Array.isArray(s.days) ? s.days.slice(-14) : [];
    const maxDay = Math.max(1, ...days.map((d) => Number(d.trials) || 0));

    return `
      <section class="sr-card">
        <header class="sr-head"><span>Cloudflare /api/stats</span><small>Authenticated</small></header>
        ${form}
        <div class="sa-figs an-figs">
          <div class="sa-fig"><small>Total Trials</small><b>${fmtNum(s.total)}</b></div>
          <div class="sa-fig"><small>Last 24h</small><b>${fmtNum(s.last24h ?? s.day)}</b></div>
          <div class="sa-fig"><small>Last 7d</small><b>${fmtNum(s.last7d ?? s.week)}</b></div>
          <div class="sa-fig"><small>Paid Sales</small><b>${fmtNum(s.saleCount ?? s.sales)}</b></div>
        </div>
        ${
          days.length
            ? `<div class="an-bars">${days
                .map(
                  (d) => `<div class="an-bar-row">
                    <span class="an-bar-id">${esc(d.date)}</span>
                    <span class="an-bar-track"><i style="width:${Math.max(2, Math.round(((Number(d.trials) || 0) / maxDay) * 100))}%"></i></span>
                    <span class="an-bar-num">${fmtNum(d.trials)} trials</span>
                  </div>`,
                )
                .join('')}</div>`
            : ''
        }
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
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'page') {
      const page = e.target.closest('[data-act="page"]').dataset.page;
      this.page = page;
      try { localStorage.setItem('analasys-page', page); } catch { /* ignore */ }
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
