/**
 * The seller's postal address, kept in ONE place: the secret SELLER_ADDRESS (`npx wrangler secret put SELLER_ADDRESS`;
 * .dev.vars on this PC). Customers must be able to find it, so it's on the contact page and the cancellation form behind a button (GET /api/seller,
 * kept out of search engines), in emails that confirm a purchase, and on the invoices we make. Nowhere else.
 */
import { SELLER } from '../src/shared/config/seller.js';

/** The address, or '' when it's missing or has no postcode. */
export const sellerAddress = (env) => { const a = String(env.SELLER_ADDRESS ?? '').trim(); return /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/i.test(a) ? a : ''; };
export const sellerLine = (env) => [SELLER.line, sellerAddress(env)].filter(Boolean).join(', ');

const esc = (s) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** Adds who we are to an email that doesn't say so yet. Only a purchase gets the address: pass `env`. */
export function withSeller({ text, html }, env = {}) {
  if (text.includes(SELLER.name)) return { text, html };
  const line = sellerLine(env);
  return { text: `${text}\n\n${line}.`, html: html && `${html}<p style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:16px auto 0;color:#5d5d68;font-size:13px">${esc(line)}.</p>` };
}

export function sellerDetails(env) {
  const address = sellerAddress(env);
  return Response.json(address ? { ok: true, name: SELLER.name, address } : { ok: false, error: 'Please email us for our address.' }, { status: address ? 200 : 503, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
