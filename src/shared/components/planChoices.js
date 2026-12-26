import './planChoices.css';
import { planOffer } from '../config/buyWords.js';
import { consentBoxHtml, soldByHtml } from './consentBox.js';

/**
 * The ways to pay (Pro only while the server sells it), each with its full price, renewal and how to cancel beside the button (config/buyWords.js).
 * Used by the export popup and the account page; the pricing page has its own cards. The founder price shows only while
 * places are really left. Call wirePlanChoices once on whatever holds them.
 */
export function planChoicesHtml(sale, { hasPass = false } = {}) {
  const left = Math.max(0, Number(sale?.founderLeft) || 0);
  const item = (id, cls, title) => {
    const o = planOffer(id, left);
    return `<div class="plan-choice"><h3>${title}</h3><p><b>${o.price}</b></p><ul class="offer-points">${o.points.map((p) => `<li>${p}</li>`).join('')}</ul>${o.consent ? consentBoxHtml(o.consent) : ''}<button type="button" class="btn ${cls}" data-buy="${id}"${id === 'pro-year' && left ? ' data-founder' : ''}${o.consent ? ' disabled' : ''}>${o.button}</button>${soldByHtml({ cancel: true })}</div>`;
  };
  return `<div class="plan-choices">
    ${item('pass', sale?.pro ? 'btn--secondary' : 'btn--primary', hasPass ? 'Add 7 days' : '7-day pass')}
    ${sale?.pro ? item('pro-month', 'btn--primary', 'Pro monthly') + item('pro-year', 'btn--secondary', 'Pro yearly') : ''}
  </div>
  <p class="plan-choices__more">Full details are in the <a href="/terms" target="_blank" rel="noopener">terms</a> and <a href="/refunds" target="_blank" rel="noopener">refund policy</a>.</p>`;
}

export function wirePlanChoices(root) {
  root.addEventListener('change', (e) => {
    if (!e.target.matches?.('[data-consent]')) return;
    const b = e.target.closest('.plan-choice')?.querySelector('[data-buy]');
    if (b) b.disabled = !e.target.checked;
  });
}
/** Turns the buttons back on, except one whose box isn't ticked. */
export function enablePlanButtons(root) {
  root.querySelectorAll('[data-buy]').forEach((b) => { const box = b.closest('.plan-choice')?.querySelector('[data-consent]'); b.disabled = box ? !box.checked : false; });
}
