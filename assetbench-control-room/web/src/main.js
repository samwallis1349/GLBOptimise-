import './styles.css';
import { api, ApiError } from './api.js';
import { VIEWS, takeCharts, applyStyles } from './views.js';
import { mountLine, destroyCharts } from './charts.js';
import { esc, clock, timeAgo } from './format.js';

const TABS = [
  ['overview', 'Overview'],
  ['traffic', 'Traffic'],
  ['pages', 'Pages & tools'],
  ['visitors', 'Visitors'],
  ['performance', 'Performance'],
  ['bots', 'Bots'],
  ['insights', 'Insights'],
];
const PERIODS = [
  ['24h', '24H'],
  ['7d', '7D'],
  ['30d', '30D'],
  ['90d', '90D'],
];
const SITES = [
  ['all', 'All'],
  ['main', 'AssetBench'],
  ['habitat', 'Habitat'],
];
const AUTO_REFRESH_MS = 5 * 60e3;

// UI preferences only (no credentials or data) are remembered on the device.
const prefs = (() => {
  try {
    return JSON.parse(localStorage.getItem('acr-ui') || '{}');
  } catch {
    return {};
  }
})();
const state = {
  period: PERIODS.some((p) => p[0] === prefs.period) ? prefs.period : '7d',
  site: SITES.some((s) => s[0] === prefs.site) ? prefs.site : 'all',
  tab: TABS.some((t) => t[0] === prefs.tab) ? prefs.tab : 'overview',
  metric: 'uniques',
  data: null,
  loading: false,
  error: null,
  setup: null,
  lastLoad: 0,
  reqId: 0,
};
function savePrefs() {
  try {
    localStorage.setItem('acr-ui', JSON.stringify({ period: state.period, site: state.site, tab: state.tab }));
  } catch {}
}

const app = document.getElementById('app');
const ICON_REFRESH =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';

// ---------------------------------------------------------------------------
// Login

function renderLogin(message = '') {
  destroyCharts();
  app.innerHTML = `
  <div class="login">
    <form class="login-card" id="login" autocomplete="on">
      <img src="/icons/icon-180.png" alt="" />
      <h1>AssetBench Control Room</h1>
      <p>Private. Owner access only.</p>
      <input type="text" name="username" autocomplete="username" value="owner" hidden />
      <label class="field"><span>Password</span>
        <input id="pw" type="password" name="password" autocomplete="current-password" required maxlength="256" autofocus />
      </label>
      <label class="remember"><input id="remember" type="checkbox" ${localStorage.getItem('acr.remember') === '0' ? '' : 'checked'} /> <span>Stay signed in</span></label>
      <button class="btn" id="go" type="submit">Sign in</button>
      <div class="form-msg" id="msg" role="alert">${esc(message)}</div>
    </form>
  </div>`;
  const form = document.getElementById('login');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pw = document.getElementById('pw');
    const btn = document.getElementById('go');
    const msg = document.getElementById('msg');
    btn.disabled = true;
    msg.textContent = '';
    try {
      const remember = document.getElementById('remember').checked;
      localStorage.setItem('acr.remember', remember ? '1' : '0'); // a preference only, never the password
      await api.login(pw.value, remember);
      pw.value = '';
      startApp();
    } catch (e) {
      pw.value = '';
      if (e.status === 429) {
        const mins = Math.ceil((e.body?.retryAfter || 900) / 60);
        msg.textContent = `Too many attempts. Locked for up to ${mins} minutes.`;
      } else if (e.status === 401) {
        const left = e.body?.attemptsLeft;
        msg.textContent = `Incorrect password${left !== undefined ? ` (${left} attempt${left === 1 ? '' : 's'} left)` : ''}.`;
      } else msg.textContent = e.message;
      btn.disabled = false;
      pw.focus();
    }
  });
}

// ---------------------------------------------------------------------------
// Shell

function renderShell() {
  app.innerHTML = `
  <header class="top">
    <div class="bar">
      <div class="brand">
        <img src="/icons/icon-180.png" alt="" />
        <div><b>Control Room</b><small id="status">Loading…</small></div>
      </div>
      <button class="icon-btn" id="refresh" aria-label="Refresh analytics">${ICON_REFRESH}</button>
    </div>
    <div class="controls">
      <div class="seg" role="group" aria-label="Period">${PERIODS.map(
        ([id, l]) => `<button data-period="${id}" aria-pressed="${id === state.period}">${l}</button>`
      ).join('')}</div>
      <div class="seg grow" role="group" aria-label="Site">${SITES.map(
        ([id, l]) => `<button data-site="${id}" aria-pressed="${id === state.site}">${l}</button>`
      ).join('')}</div>
    </div>
    <nav class="tabs" role="tablist">${TABS.map(
      ([id, l]) => `<button role="tab" data-tab="${id}" aria-selected="${id === state.tab}">${l}</button>`
    ).join('')}</nav>
  </header>
  <main id="main"></main>`;

  app.querySelector('.controls').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.period && b.dataset.period !== state.period) {
      state.period = b.dataset.period;
      load(false);
    } else if (b.dataset.site && b.dataset.site !== state.site) {
      state.site = b.dataset.site;
      state.metric = b.dataset.site === 'all' ? 'uniques' : 'requests';
      load(false);
    } else return;
    savePrefs();
    syncControls();
  });
  app.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (!b || b.dataset.tab === state.tab) return;
    state.tab = b.dataset.tab;
    savePrefs();
    syncControls();
    renderMain();
    window.scrollTo({ top: 0 });
  });
  document.getElementById('refresh').addEventListener('click', () => load(true));
  document.getElementById('main').addEventListener('click', (e) => {
    const m = e.target.closest('button[data-metric]');
    if (m) {
      state.metric = m.dataset.metric;
      renderMain();
    }
    if (e.target.closest('#logout')) doLogout();
  });
}

function syncControls() {
  app.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.period === state.period));
  app.querySelectorAll('[data-site]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.site === state.site));
  app.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === state.tab));
  const active = app.querySelector('[data-tab][aria-selected="true"]');
  active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function renderStatus() {
  const el = document.getElementById('status');
  const btn = document.getElementById('refresh');
  if (!el) return;
  btn.classList.toggle('spin', state.loading);
  btn.disabled = state.loading;
  const d = state.data;
  if (state.loading && !d) el.innerHTML = 'Loading…';
  else if (state.error && !d) el.innerHTML = `<span class="dot bad"></span>Unavailable`;
  else if (d) {
    const stale = d.stale || Object.values(d.sources).some((s) => s.stale);
    el.innerHTML = `<span class="dot ${stale ? 'warn' : ''}"></span>${state.loading ? 'Refreshing…' : `Updated ${clock(d.generatedAt)} · ${timeAgo(d.generatedAt)}`}`;
  }
}

function renderMain() {
  const main = document.getElementById('main');
  if (!main) return;
  destroyCharts();
  const d = state.data;
  let html = '';

  if (state.setup) {
    main.innerHTML = `<section class="card"><h2>Connect Cloudflare</h2><div class="unavailable"><b>The Cloudflare connection is not configured yet.</b> Missing on the server: ${state.setup
      .map((m) => `<code>${esc(m)}</code>`)
      .join(', ')}.<br/><br/>Follow SETUP.md → “Create the Cloudflare API token”. No figures are shown until real data is available.</div></section>${footer()}`;
    return;
  }
  if (!d) {
    main.innerHTML = state.error
      ? `<div class="banner bad">${esc(state.error)}</div>${footer()}`
      : '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
    return;
  }

  if (state.error) html += `<div class="banner bad">Refresh failed: ${esc(state.error)}. Showing the last successful data.</div>`;
  if (d.stale) html += `<div class="banner warn">Showing cached data from ${esc(timeAgo(d.generatedAt))} — Cloudflare refresh failed: ${esc(d.refreshError || 'unknown error')}</div>`;
  if (d.cache?.throttled) html += `<div class="banner">Refreshed less than a minute ago — showing that result to avoid unnecessary API calls.</div>`;
  if (d.period === '24h' && state.tab === 'overview')
    html += `<div class="banner">Last 24 complete hours (UTC) vs the 24 hours before.</div>`;
  else if (state.tab === 'overview')
    html += `<div class="banner">Last ${d.window.days} complete days (UTC, to ${esc(new Date(Date.parse(d.window.end) - 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}) vs the ${d.window.days} days before.</div>`;

  html += VIEWS[state.tab](d, state);
  html += footer();
  main.innerHTML = html;
  applyStyles(main);
  for (const { id, spec } of takeCharts()) {
    const el = document.getElementById(id);
    if (el) mountLine(el, spec);
  }
}

function footer() {
  return `<div class="footer">AssetBench Control Room · private<br/><button id="logout">Sign out</button></div>`;
}

// ---------------------------------------------------------------------------
// Data

async function load(force) {
  const id = ++state.reqId;
  state.loading = true;
  state.error = null;
  state.setup = null;
  const changedView = !state.data || state.data.period !== state.period || state.data.site !== state.site;
  if (changedView) state.data = null;
  renderStatus();
  if (changedView) renderMain();
  try {
    const data = await api.dashboard(state.period, state.site, force);
    if (id !== state.reqId) return;
    state.data = data;
    state.lastLoad = Date.now();
  } catch (e) {
    if (id !== state.reqId) return;
    if (e instanceof ApiError && e.status === 401) {
      renderLogin('Your session has ended. Please sign in again.');
      return;
    }
    if (e.body?.setup) state.setup = e.body.missing || [];
    else state.error = e.message;
  } finally {
    if (id === state.reqId) {
      state.loading = false;
      renderStatus();
      renderMain();
    }
  }
}

async function doLogout() {
  try {
    await api.logout();
  } catch {}
  state.data = null;
  renderLogin('Signed out.');
}

let timer = null;
function startApp() {
  renderShell();
  syncControls();
  load(false);
  clearInterval(timer);
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !state.loading && document.getElementById('main')) load(false);
  }, AUTO_REFRESH_MS);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.getElementById('main') && Date.now() - state.lastLoad > AUTO_REFRESH_MS && !state.loading) {
    load(false);
  }
});
setInterval(renderStatus, 30e3);

async function boot() {
  try {
    await api.session();
    startApp();
  } catch (e) {
    renderLogin(e.status && e.status !== 401 ? e.message : '');
  }
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
boot();
