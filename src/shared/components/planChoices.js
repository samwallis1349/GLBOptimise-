import './planChoices.css';
import { SALE } from '../config/pricing.js';

/**
 * The three ways to pay, each button with its full price and whether it renews beside it. Used by the export popup and
 * the account page; the pricing page has its own cards. The founder price shows only while places are really left.
 */
export function planChoicesHtml(sale, { hasPass = false } = {}) {
  const left = Math.max(0, Number(sale?.founderLeft) || 0);
  const item = (id, cls, label, text) => `<div><button type="button" class="btn ${cls}" data-buy="${id}"${id === 'pro-year' && left ? ' data-founder' : ''}>${label}</button><p>${text}</p></div>`;
  return `<div class="plan-choices">
    ${item('pass', 'btn--secondary', hasPass ? 'Add 7 days' : 'Get 7 days', `<b>${SALE.pass} once.</b> Unlimited exports and batch for 7 days. It doesn’t renew.`)}
    ${item('pro-month', 'btn--primary', 'Go Pro monthly', `<b>${SALE.month} a month.</b> Unlimited exports and batch. Renews every month until you cancel.`)}
    ${item('pro-year', 'btn--secondary', 'Go Pro yearly', left
      ? `<b>${SALE.founder} a year, founder price.</b> ${left} of 50 places left. Renews every year at ${SALE.founder} until you cancel.`
      : `<b>${SALE.year} a year.</b> Unlimited exports and batch. Renews every year until you cancel.`)}
  </div>`;
}
