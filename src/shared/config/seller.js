/**
 * Who sells on Asset Bench. The ONE place for the seller's name and address: every page, email and Stripe invoice we
 * write takes it from here. (Stripe's own receipts use the public details in the Stripe dashboard instead.)
 * `npm run deploy` refuses to publish until the address has a postcode (scripts/check-seller.mjs).
 */
const NAME = 'Sam Wallis, trading as Workbench Labs';
const ADDRESS = 'Alcester, Warwickshire'; // town only for now: needs the full business address, with its postcode

export const SELLER = {
  name: NAME,
  address: ADDRESS,
  complete: /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/i.test(ADDRESS),
  line: `Asset Bench is run by ${NAME}, ${ADDRESS}`,
};

/** Adds the seller to an email that doesn't name them yet. */
export function withSeller({ text, html }) {
  if (text.includes(SELLER.name)) return { text, html };
  return { text: `${text}\n\n${SELLER.line}.`, html: html && `${html}<p style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:16px auto 0;color:#5d5d68;font-size:13px">${SELLER.line}.</p>` };
}
