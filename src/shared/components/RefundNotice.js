/** Beside links that lead to /buy, where the price, terms and tick box are shown before paying. */
export function refundNoticeHtml() {
  return `<p class="refund-notice">
    You’ll see the full price and terms before you pay. See the <a href="/refunds">refund policy</a>.
  </p>`;
}

/** One-line version for slim offer bars. */
export function refundNoticeShortHtml() {
  return `You’ll see the full price and terms before you pay (<a href="/refunds">refund policy</a>).`;
}
