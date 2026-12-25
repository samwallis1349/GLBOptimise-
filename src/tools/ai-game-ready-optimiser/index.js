import './ai-game-ready-optimiser.css';
import { handOffToFrame } from '../../shared/storage/handoff.js';

/**
 * AI Game-Ready Optimiser — one-button, goal-seeking browser-local 3D model optimiser.
 * Built from ./ai-game-ready-optimiser/ into public/tools/ai-game-ready-optimiser/.
 * Syncs live with Asset Bench's colour scheme changer (SchemeSwitch.js / html[data-scheme])
 * and auto-fits its frame height as optimisation results appear.
 * allow-popups (23 Dec 2026): the £2 premium pipeline opens Stripe Checkout, and the free route mixamo.com, in a new tab.
 */
export function mount(container) {
  const currentScheme = document.documentElement.dataset.scheme || '';
  const src = `/tools/ai-game-ready-optimiser/index.html?embed=1${currentScheme ? `&scheme=${encodeURIComponent(currentScheme)}` : ''}`;

  container.innerHTML = `
    <section class="agro-page">
      <h1 class="visually-hidden">AI Game-Ready Optimiser</h1>
      <div class="agro-frame-wrap">
        <iframe
          class="agro-frame"
          src="${src}"
          title="Asset Bench AI Game-Ready Optimiser — one-click 3D model optimisation for Web, Mobile, VR, Desktop & AR"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-popups allow-popups-to-escape-sandbox"
          allow="fullscreen"
          loading="eager"
        ></iframe>
      </div>
    </section>
  `;

  const iframe = container.querySelector('.agro-frame');
  const stopHandOff = handOffToFrame(iframe, { readyType: 'assetbench:model-ready', loadType: 'assetbench:load-model' });

  const syncScheme = () => {
    const scheme = document.documentElement.dataset.scheme || '';
    try {
      const doc = iframe?.contentDocument;
      if (doc?.documentElement) {
        if (scheme) doc.documentElement.dataset.scheme = scheme;
        else delete doc.documentElement.dataset.scheme;
      }
    } catch {
      // Cross-origin fallback handled by postMessage below
    }
    try {
      iframe?.contentWindow?.postMessage({ type: 'assetbench:scheme', scheme }, '*');
    } catch {
      // ignore if frame not ready
    }
  };

  iframe?.addEventListener('load', syncScheme);

  const schemeObserver = new MutationObserver(syncScheme);
  schemeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-scheme'],
  });

  const onMessage = (e) => {
    if (!iframe || e.source !== iframe.contentWindow || !e.data) return;
    if (e.data.type === 'assetbench:height' && typeof e.data.height === 'number' && !document.body.classList.contains('is-tool-widget')) {
      const next = Math.max(720, Math.min(6000, Math.ceil(e.data.height)));
      iframe.style.height = `${next}px`;
    }
  };
  window.addEventListener('message', onMessage);

  return () => {
    stopHandOff();
    schemeObserver.disconnect();
    window.removeEventListener('message', onMessage);
    iframe?.removeEventListener('load', syncScheme);
    container.innerHTML = '';
  };
}
