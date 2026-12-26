/** The "start straight away" tick box beside a buy button. Its words come from config/buyWords.js. */
export const consentBoxHtml = (words) => `<label class="consent-box"><input type="checkbox" data-consent><span>${words} <a href="/refunds" target="_blank" rel="noopener">Refund policy</a></span></label>`;

/** Keeps `button` off until the box in `root` is ticked. The server refuses the sale without the tick too. */
export function needsConsent(root, button) {
  const box = root.querySelector('[data-consent]');
  if (!box || !button) return () => true;
  const sync = () => { button.disabled = !box.checked; };
  box.addEventListener('change', sync);
  sync();
  return () => box.checked;
}
