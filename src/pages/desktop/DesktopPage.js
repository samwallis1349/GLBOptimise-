import { FREE_ALLOWANCES } from '../../shared/config/pricing.js';
import {
  DESKTOP_CATEGORIES,
  DESKTOP_COMPAT,
  DESKTOP_DEVICE_LIMIT,
  DESKTOP_EDITIONS,
  DESKTOP_PRICE_LABEL,
  desktopCheckoutUrl,
} from '../../shared/config/desktopCatalog.js';
import { getToolById } from '../../shared/config/tools.js';
import { iconSvg } from '../../shared/utils/icons.js';
import './desktop.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function render(container) {
  container.innerHTML = '';
  document.title = 'AssetBench Desktop — Windows Editions (£9.99 One-Time) | Asset Bench';

  let editions = DESKTOP_EDITIONS.map((e) => ({ ...e }));
  let activeCat = 'all';

  const root = document.createElement('div');
  root.className = 'ab-desk';
  root.innerHTML = `
    <section class="ab-desk-hero">
      <div class="container">
        <span class="ab-desk-hero__eyebrow">AssetBench Desktop · Windows 10 &amp; 11</span>
        <h1>Installed Windows Editions. <span>100% Local.</span></h1>
        <p class="ab-desk-hero__lead">
          Own standalone Windows desktop editions of AssetBench’s creative tools for a single <strong>${DESKTOP_PRICE_LABEL} one-time payment</strong> per tool — no monthly subscription, no mandatory uploads, local project libraries, and verified offline updates.
        </p>

        <div class="ab-desk-tiers" aria-label="Browser vs Windows Edition comparison">
          <div class="ab-desk-tier">
            <strong>Free Browser Tool</strong>
            <p>Run any tool instantly in your browser with ${FREE_ALLOWANCES.exportsPerMonth} free exports a month. No installation required.</p>
          </div>
          <div class="ab-desk-tier ab-desk-tier--gold">
            <strong>Windows Desktop Edition · ${DESKTOP_PRICE_LABEL} Once</strong>
            <p>Native Windows 10 &amp; 11 installer, unlimited local offline processing, native file open/save &amp; local project folders, up to ${DESKTOP_DEVICE_LIMIT} PCs, free verified updates.</p>
          </div>
          <div class="ab-desk-tier">
            <strong>Optional Cloud &amp; AI Features</strong>
            <p>Ordinary processing never leaves your PC. Optional AI-powered add-ons remain separate and strictly opt-in.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="container">
      <div class="ab-desk-controls">
        <div class="ab-desk-filters" role="group" aria-label="Filter desktop applications">
          ${DESKTOP_CATEGORIES.map((c) => `
            <button type="button" class="ab-desk-filter${c.id === 'all' ? ' is-active' : ''}" data-desk-cat="${esc(c.id)}" aria-pressed="${c.id === 'all' ? 'true' : 'false'}">${esc(c.label)}</button>
          `).join('')}
        </div>
        <button type="button" class="ab-desk-redownload" data-open-dl>🔑 Already purchased? Download Installer</button>
      </div>

      <div class="ab-desk-grid" data-desk-grid></div>
    </section>

    <dialog class="ab-desk-dialog" data-dl-dialog aria-label="Download verified Windows installer">
      <h3>Download Your Windows Installer</h3>
      <p>Enter the Windows Edition licence key from your Stripe receipt (or <a href="/keys">recover a lost key</a>) to download the latest SHA-256 verified Windows installer.</p>
      <form data-dl-form>
        <label>
          Application
          <select name="tool" data-dl-tool></select>
        </label>
        <label>
          Windows Edition Licence Key
          <input type="text" name="key" placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" autocomplete="off" spellcheck="false" required />
        </label>
        <p class="ab-desk-dialog__err" data-dl-err role="alert"></p>
        <div class="ab-desk-dialog__acts">
          <button type="button" class="ab-desk-btn ab-desk-btn--ghost" data-dl-close>Cancel</button>
          <button type="submit" class="ab-desk-btn ab-desk-btn--gold" data-dl-submit>⬇ Verify &amp; Download .exe</button>
        </div>
      </form>
    </dialog>
  `;
  container.appendChild(root);

  const grid = root.querySelector('[data-desk-grid]');
  const dialog = root.querySelector('[data-dl-dialog]');
  const dlSelect = root.querySelector('[data-dl-tool]');
  const dlForm = root.querySelector('[data-dl-form]');
  const dlErr = root.querySelector('[data-dl-err]');
  const dlSubmit = root.querySelector('[data-dl-submit]');

  function cardHtml(ed) {
    const tool = getToolById(ed.toolId);
    const ready = ed.status === 'available';
    const buyHref = desktopCheckoutUrl(ed.toolId, '/desktop');
    return `
      <article class="ab-desk-card${ready ? ' ab-desk-card--ready' : ''}" data-tool-id="${esc(ed.toolId)}">
        <div class="ab-desk-card__media">
          <img src="${esc(ed.preview || tool?.thumbnail || '/branding/assetbench-og-1200x630.png')}" alt="${esc(ed.editionTitle)}" loading="lazy" decoding="async" />
          <span class="ab-desk-card__status ${ready ? 'ab-desk-card__status--live' : 'ab-desk-card__status--soon'}">
            ${ready ? 'Windows Ready' : 'Coming Soon'}
          </span>
        </div>
        <div class="ab-desk-card__body">
          <div class="ab-desk-card__head">
            <span class="ab-desk-card__ico" aria-hidden="true">${iconSvg(ed.icon || tool?.icon || 'package-open')}</span>
            <div class="ab-desk-card__titles">
              <h2>${esc(ed.desktopName)}</h2>
              <span class="ab-desk-card__edition">Windows Edition · v${esc(ed.version || '1.0.0')}</span>
            </div>
          </div>
          <p class="ab-desk-card__desc">${esc(ed.shortDesc)}</p>
          <div class="ab-desk-card__specs">
            <span>🪟 ${esc(DESKTOP_COMPAT)}</span>
            <span>📦 ${esc(ed.downloadSize)}</span>
            <span>⚡ Local &amp; Offline</span>
          </div>
          <p class="ab-desk-card__cloud">${esc(ed.cloudNote)}</p>
          <div class="ab-desk-card__foot">
            <div class="ab-desk-card__price-row">
              <span class="ab-desk-card__price">${DESKTOP_PRICE_LABEL} <small>one-time · no subscription</small></span>
            </div>
            <div class="ab-desk-card__acts">
              ${ready
                ? `<a class="ab-desk-btn ab-desk-btn--gold" href="${esc(buyHref)}">Buy Windows Edition · ${DESKTOP_PRICE_LABEL}</a>
                   <button type="button" class="ab-desk-btn ab-desk-btn--ghost" data-dl-for="${esc(ed.toolId)}">⬇ Download</button>`
                : `<span class="ab-desk-btn ab-desk-btn--soon" aria-disabled="true">Installer In Queue</span>`}
              ${tool?.route ? `<a class="ab-desk-btn ab-desk-btn--ghost" href="${esc(tool.route)}">Browser Tool →</a>` : ''}
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    const list = activeCat === 'all' ? editions.filter((e) => e.status !== 'withdrawn') : editions.filter((e) => e.category === activeCat && e.status !== 'withdrawn');
    grid.innerHTML = list.map(cardHtml).join('');
    const readyList = editions.filter((e) => e.status === 'available' || e.status === 'withdrawn'); // buyers still download
    dlSelect.innerHTML = readyList.length
      ? readyList.map((e) => `<option value="${esc(e.toolId)}">${esc(e.desktopName)} — Windows Edition (v${esc(e.version)})</option>`).join('')
      : '<option value="iso-scene-builder">Isometric World Animator — Windows Edition</option>';
  }

  root.querySelectorAll('[data-desk-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.deskCat || 'all';
      root.querySelectorAll('[data-desk-cat]').forEach((b) => {
        const on = b.dataset.deskCat === activeCat;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      renderGrid();
    });
  });

  const openDownloadModal = (toolId = '') => {
    dlErr.textContent = '';
    if (toolId && [...dlSelect.options].some((o) => o.value === toolId)) dlSelect.value = toolId;
    if (!dialog.open) dialog.showModal();
  };

  root.querySelector('[data-open-dl]').addEventListener('click', () => openDownloadModal());
  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dl-for]');
    if (btn) openDownloadModal(btn.dataset.dlFor);
  });
  root.querySelector('[data-dl-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  dlForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    dlErr.textContent = '';
    const fd = new FormData(dlForm);
    const tool = String(fd.get('tool') || '').trim();
    const key = String(fd.get('key') || '').trim();
    if (!tool || !key) { dlErr.textContent = 'Select an application and enter your licence key.'; return; }

    dlSubmit.disabled = true;
    dlSubmit.textContent = 'Verifying licence…';
    try {
      const res = await fetch('/api/desktop/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, license_key: key }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Download failed (${res.status}).`);
      }
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const fileName = disp.match(/filename="([^"]+)"/)?.[1] || `AssetBench-${tool}-Setup.exe`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      dialog.close();
    } catch (err) {
      dlErr.textContent = err.message || 'Could not verify licence key.';
    } finally {
      dlSubmit.disabled = false;
      dlSubmit.textContent = '⬇ Verify & Download .exe';
    }
  });

  renderGrid();

  // Refresh live release metadata (real sizes, latest versions, newly uploaded builds)
  fetch('/api/desktop/catalog')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data?.ok || !Array.isArray(data.editions)) return;
      editions = data.editions;
      renderGrid();
    })
    .catch(() => {});

  return () => {};
}
