import { SELLER } from '../config/seller.js';

/** The "start straight away" tick box beside a buy button. Its words come from config/buyWords.js. */
export const consentBoxHtml = (words) => `<label class="consent-box"><input type="checkbox" data-consent><span>${words} <a href="/refunds" target="_blank" rel="noopener">Refund policy</a></span></label>`;

/** Goes under a pay button: who the buyer is buying from, where the address is, and for something they can cancel, the form. */
export const soldByHtml = ({ cancel = false } = {}) => `<p class="sold-by">Sold by ${SELLER.name}. <a href="/contact#seller" target="_blank" rel="noopener">Business address</a>${cancel ? '. <a href="/refunds#cancel-form" target="_blank" rel="noopener">Cancellation form</a>' : ''}</p>`;

/** Keeps `button` off until the box in `root` is ticked. The server refuses the sale without the tick too. */
export function needsConsent(root, button) {
  const box = root.querySelector('[data-consent]');
  if (!box || !button) return () => true;
  const sync = () => { button.disabled = !box.checked; };
  box.addEventListener('change', sync);
  sync();
  return () => box.checked;
}
