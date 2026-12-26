/**
 * Shown next to every licence buy button. The checkout doesn't ask buyers to give up their 14 days, so they keep them
 * (UK Consumer Contracts Regulations 2013, reg 37). Must match pages/refunds/RefundsPage.js.
 */
export function refundNoticeHtml() {
  return `<p class="refund-notice">
    Your licence key is delivered straight away. If you change your mind, email us within
    14 days of buying for a full refund. See the <a href="/refunds">refund policy</a>.
  </p>`;
}

/** One-line version for slim offer bars. */
export function refundNoticeShortHtml() {
  return `Delivered instantly, with 14 days to change your mind (<a href="/refunds">refund policy</a>).`;
}
