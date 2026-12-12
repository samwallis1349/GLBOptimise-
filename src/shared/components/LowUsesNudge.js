import { FULL_ACCESS_CHECKOUT_URL, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL, isUnlocked } from '../config/billing.js';
import { TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { TOOLS } from '../config/tools.js';
import { onUsesChange, usesLeft } from '../../services/UsesService.js';

/**
 * "You're running low": a small card in the corner, shown right after a download takes a tool down to
 * NUDGE_AT free downloads left (16 Nov 2026, user: "build card"). It replaces arriving to a feature pop-up with a
 * nudge at the moment the tool has proved useful. Once per tool, ever: shown or dismissed, it doesn't come back
 * for that tool. Never for a tool that's unlocked or free. Checkout links open Lemon Squeezy's pop-up
 * (services/LemonCheckout.js handles every checkout link).
 */
export const NUDGE_AT = 3;
const SEEN_KEY = 'assetbench_low_uses_nudge_v1'; // { [toolId]: shownAt }

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function seen() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; }
}
function markSeen(toolId) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen(), [toolId]: Date.now() })); } catch { /* ignore */ }
}

let card = null;
function close() {
  card?.classList.add('is-leaving');
  const el = card;
  card = null;
  setTimeout(() => el?.remove(), 220);
}

/** Shows the card for `tool` now (exported for testing). */
export function showLowUsesNudge(tool) {
  if (card) return;
  const left = usesLeft(tool.id);
  const product = toolProduct(tool.id);
  markSeen(tool.id);
  card = document.createElement('aside');
  card.className = 'uses-nudge';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-label', `${left} downloads left in ${tool.name}`);
  card.innerHTML = `
    <button type="button" class="uses-nudge__x" aria-label="Close">×</button>
    <p class="uses-nudge__eyebrow"><b>${left}</b> download${left === 1 ? '' : 's'} left</p>
    <p class="uses-nudge__title">${product ? `Unlock ${esc(tool.name)} unlimited for ${TOOL_PRICE_LABEL}` : `Keep ${esc(tool.name)} going`}</p>
    <p class="uses-nudge__text">${product ? 'Pay once, unlimited forever. Or unlock' : 'Unlock'} every tool with Full Access (${FULL_ACCESS_PRICE_LABEL}) or Lifetime (${PRICE_LABEL}).</p>
    <div class="uses-nudge__actions">
      ${product ? `<a class="btn btn--primary uses-nudge__btn" href="${esc(product.checkoutUrl)}" target="_blank" rel="noopener">Unlock tool · ${TOOL_PRICE_LABEL}</a>` : ''}
      <a class="btn ${product ? 'btn--secondary' : 'btn--primary'} uses-nudge__btn" href="${esc(FULL_ACCESS_CHECKOUT_URL)}" target="_blank" rel="noopener">Full Access · ${FULL_ACCESS_PRICE_LABEL}</a>
      <button type="button" class="uses-nudge__later">Not now</button>
    </div>`;
  card.querySelector('.uses-nudge__x').addEventListener('click', close);
  card.querySelector('.uses-nudge__later').addEventListener('click', close);
  card.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setTimeout(close, 300)));
  document.body.append(card);
}

let installed = false;
export function installLowUsesNudge() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  onUsesChange((e) => {
    const toolId = e.detail?.toolId; // only a download made here, not fresh counts from the Worker
    if (!toolId) return;
    const tool = TOOLS.find((t) => t.id === toolId);
    if (!tool || tool.free || location.pathname !== tool.route) return;
    if (isUnlocked(tool.id) || usesLeft(tool.id) !== NUDGE_AT || seen()[tool.id]) return;
    setTimeout(() => showLowUsesNudge(tool), 1200); // after the file has started saving
  });
}
