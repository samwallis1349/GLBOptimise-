import { FREE_ALLOWANCES, PLANS as CANONICAL_PLANS } from '../config/pricing.js';

// v3: the three-product API with the poster; visitors who closed v2 see it once more.
const DISMISSED_KEY = 'assetbench_api_launch_v3';

/** Simplified 3-card overview for the launch modal. */
const PRODUCTS = [
  { name: 'Try in Sandbox', tag: `${FREE_ALLOWANCES.sandboxDownloads} free API sandbox downloads`, what: 'Drop a 3D model or app icon, shrink or check it, and download the result.' },
  { name: 'Tell your AI', tag: 'Works in AI', what: 'Connect once, then say "Reduce model.glb with AssetBench" in Claude, Cursor or VS Code.' },
  { name: 'Make it game-ready', what: 'One call returns smaller models, LODs and store icons ready for Unity, Unreal or Roblox.' },
];

/** worker/api/plans.js */
const PLANS = [
  { name: 'Basic', price: CANONICAL_PLANS.basic.label, ops: `${FREE_ALLOWANCES.toolDownloads} free downloads/tool · ${FREE_ALLOWANCES.sandboxDownloads} API sandbox · ${FREE_ALLOWANCES.cloudApiOpsFree} API ops/mo`, note: 'No card needed.' },
  { name: 'Full Access', price: '£7.99/mo', ops: 'Unlimited downloads · 1,000 API ops/mo · 50 Pro AI/mo', note: 'Every website tool & extension. Cancel any time.', featured: true },
  { name: 'Lifetime', price: '£39.99 once', ops: 'Unlimited downloads · 1,000 API ops/mo · 50 Pro AI/mo', note: 'Pay once. Every current & future tool forever.' },
];

function seen(key) {
  try { return Boolean(localStorage.getItem(key) || sessionStorage.getItem(key)); } catch { return false; }
}

function remember() {
  try {
    localStorage.setItem(DISMISSED_KEY, 'true');
    sessionStorage.setItem(DISMISSED_KEY, 'true');
  } catch {}
}

/** Anonymous launch counters (see worker/api/stats.js); never blocks or throws. */
export function trackApiEvent(event) {
  try {
    fetch('/api/v1/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {});
  } catch {}
}

/** Announces the free Cloud API once per visitor. */
export function initApiLaunchModal() {
  if (typeof window === 'undefined') return;
  if (location.pathname.startsWith('/docs')) return;
  if (seen(DISMISSED_KEY)) return;

  setTimeout(() => {
    if (document.querySelector('.welcome-modal-overlay, .uses-paywall')) return;
    openApiLaunchModal();
  }, 1500);
}

export function openApiLaunchModal() {
  const overlay = document.createElement('div');
  overlay.className = 'welcome-modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'api-launch-title');

  overlay.innerHTML = `
    <div class="welcome-modal api-launch">
      <button class="welcome-modal__close" type="button" aria-label="Close">✕</button>
      <div class="api-launch__card">
        <figure class="api-launch__poster">
          <img src="/images/api-poster.svg" width="1200" height="640" alt="One API request turns a heavy 3D model into a low-poly, game-ready version with LODs, for phones, Quest and the web, plus every app icon size">
          <span class="api-launch__badge">New · Checks are free</span>
        </figure>
        <div class="api-launch__body">
          <h2 class="api-launch__title" id="api-launch-title">Shrink 3D models with your <em>AI</em> or Sandbox</h2>
          <p class="api-launch__lede">Drop a model into the Cloud API sandbox (${FREE_ALLOWANCES.sandboxDownloads} free sandbox downloads; browser tools include ${FREE_ALLOWANCES.toolDownloads} free downloads each), or type <b>&ldquo;Reduce model.glb with AssetBench&rdquo;</b> into Claude, Cursor or VS Code.</p>
          <ul class="api-launch__products">
            ${PRODUCTS.map((p) => `<li><span class="api-launch__product-head"><b>${p.name}</b>${p.tag ? `<span class="api-launch__tag">${p.tag}</span>` : ''}</span><span>${p.what}</span></li>`).join('')}
          </ul>
          <ul class="api-launch__plans" aria-label="Plans">
            ${PLANS.map((p) => `<li${p.featured ? ' class="is-featured"' : ''}><b>${p.name}</b><strong>${p.price}</strong><span>${p.ops}</span><small>${p.note}</small></li>`).join('')}
          </ul>
          <div class="api-launch__actions">
            <a class="api-launch__cta" href="/docs/">Open AI &amp; Sandbox →</a>
            <a class="api-launch__plans-link" href="/pricing">Compare plans</a>
            <button class="api-launch__later" type="button">Maybe later</button>
          </div>
        </div>
      </div>
    </div>
  `;

  function onKeydown(e) {
    if (e.key === 'Escape') dismiss();
  }
  function close() {
    remember();
    overlay.classList.add('welcome-modal-overlay--closing');
    document.removeEventListener('keydown', onKeydown);
    setTimeout(() => overlay.remove(), 220);
  }
  function dismiss() {
    trackApiEvent('popup_dismiss');
    close();
  }

  overlay.querySelector('.welcome-modal__close').addEventListener('click', dismiss);
  overlay.querySelector('.api-launch__later').addEventListener('click', dismiss);
  overlay.querySelector('.api-launch__plans-link').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) dismiss(); });
  overlay.querySelector('.api-launch__cta').addEventListener('click', (e) => {
    trackApiEvent('popup_click');
    // Open the playground over the current page; the href stays as a fallback.
    e.preventDefault();
    close();
    openApiPanel();
  });

  document.addEventListener('keydown', onKeydown);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('welcome-modal-overlay--open'));
  trackApiEvent('popup_shown');
  overlay.querySelector('.api-launch__cta').focus({ preventScroll: true });
  return close;
}

/**
 * The API playground (/docs) in a panel over the current page, so trying
 * the API never takes a visitor away from the tool they were using.
 */
export function openApiPanel() {
  if (document.querySelector('.api-panel-overlay')) return;
  const overlay = document.createElement('div');
  overlay.className = 'welcome-modal-overlay api-panel-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'AssetBench API playground');
  overlay.innerHTML = `
    <div class="api-panel">
      <div class="api-panel__bar">
        <span class="api-panel__title">AssetBench AI &amp; Sandbox <span class="api-panel__tag">${FREE_ALLOWANCES.sandboxDownloads} free API sandbox downloads · Works in AI</span></span>
        <a class="api-panel__full" href="/docs/" target="_blank" rel="noopener">Open full page ↗</a>
        <button class="api-panel__close" type="button" aria-label="Close">✕</button>
      </div>
      <iframe class="api-panel__frame" src="/docs/?embed=1" title="AssetBench API playground"></iframe>
    </div>
  `;
  const previousFocus = document.activeElement;
  function onKeydown(e) {
    if (e.key === 'Escape') close();
  }
  function close() {
    overlay.classList.add('welcome-modal-overlay--closing');
    document.removeEventListener('keydown', onKeydown);
    document.documentElement.style.overflow = '';
    setTimeout(() => { overlay.remove(); previousFocus?.focus?.(); }, 220);
  }
  overlay.querySelector('.api-panel__close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKeydown);
  document.documentElement.style.overflow = 'hidden';
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('welcome-modal-overlay--open'));
  overlay.querySelector('.api-panel__close').focus({ preventScroll: true });
  trackApiEvent('panel_open');
  return close;
}
