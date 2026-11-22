import { APP_NAME } from '../../shared/config/app.js';
import { ASSETS } from './vaultCatalog.js';
import './vault.css';

/**
 * 💷 /vault/thanks?session_id=cs_… (21 Nov 2026): where Stripe sends a buyer after the £3 character-pack payment link.
 * Asks GET /api/vault/purchase (worker/packs.js), which checks the payment with Stripe and answers with a download
 * link that works for 24 hours; the ZIP starts downloading at once, with "Download again" beside it. A payment that is
 * still going through is checked again every few seconds. Never in the sitemap (scripts/seo-pages.mjs, noindex).
 */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function render(container) {
  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'section container vpt';
  section.innerHTML = `
    <div class="tool-page__header"><div>
      <h1 class="tool-page__title">Thank you</h1>
      <p class="tool-page__description">Your character pack</p>
    </div></div>
    <div class="panel vpt__body" data-el="body" role="status" aria-live="polite"><p>Checking your payment with Stripe…</p></div>`;
  container.appendChild(section);
  document.title = `Thank you - your character pack | ${APP_NAME}`;
  const body = section.querySelector('[data-el="body"]');
  const sessionId = new URLSearchParams(location.search).get('session_id');
  if (!sessionId) {
    body.innerHTML = `<p>This page gives you your download after you buy a character pack. Bought one and lost the page? Open the link in your Stripe receipt email, or reply to the receipt and we'll send the pack.</p><p><a href="/vault#vlt-characters">Browse the 3D characters →</a></p>`;
    return;
  }

  let tries = 0;
  const start = (url) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
  };
  const show = (r) => {
    const a = ASSETS.find((x) => x.id === r.id);
    const name = a?.name ?? r.name ?? r.id;
    const until = new Date(r.expires).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    body.innerHTML = `
      <div class="vpt__ok">
        <img class="vpt__pic" src="/vault/${esc(r.id)}-sm.webp" alt="" onerror="this.remove()">
        <div>
          <p class="vpt__lead"><strong>${esc(name)}</strong> - the full game-ready pack is downloading.</p>
          <p>If it hasn't started, press the button. The link works until <strong>${esc(until)}</strong>; after that, open this page again from the same link for a fresh one.</p>
          <p class="vpt__btns">
            <a class="btn btn--primary" href="${esc(r.url)}" download data-again>⬇ Download again</a>
            <a class="btn btn--secondary" href="/vault/models/${esc(r.id)}">Back to ${esc(name)}</a>
          </p>
          <p class="vpt__small">What's inside: the drop-in character GLB with every animation, FBX files, the textures, import guides for Unity, Unreal, Godot and Blender, and the README. Your Stripe receipt is your proof of purchase.</p>
        </div>
      </div>`;
    start(r.url);
  };
  const fail = (msg) => {
    body.innerHTML = `<p>${esc(msg)}</p><p>Your Stripe receipt has the payment details. Reply to it and we'll sort it out.</p>`;
  };
  const check = async () => {
    tries += 1;
    try {
      const res = await fetch(`/api/vault/purchase?${new URLSearchParams({ session_id: sessionId })}`);
      const r = await res.json().catch(() => ({}));
      if (r.ok) return show(r);
      if (r.pending && tries < 20) { body.innerHTML = '<p>Stripe is still confirming your payment… this page checks again by itself.</p>'; setTimeout(check, 3000); return; }
      fail(r.error || 'We could not confirm that payment.');
    } catch {
      if (tries < 5) { setTimeout(check, 3000); return; }
      fail('We could not reach the server to check your payment.');
    }
  };
  check();
}
