# Go-live checklist: accounts and new plans

Names only. Never write a secret in this file. Updated as each step is built.

## Already live
- [x] Step 1, webhook fix (commit 765ec57), 25 Dec 2026

## Before the new plans launch
- [ ] **Replace the live Stripe signing secret.** The current one was visible as a secret's name in Cloudflare. Roll it in Stripe, then `npx wrangler secret put STRIPE_WEBHOOK_SECRET`
- [ ] Revoke the exposed OpenAI key, then `npx wrangler secret put OPENAI_API_KEY`
- [ ] Delete the two entries on `glboptimise` that have a key as their name
- [ ] Add the secrets: `GOOGLE_CLIENT_SECRET`, `AUTH_TURNSTILE_SECRET_KEY`, `AUTH_RESEND_API_KEY`, `AUTH_SECRET`
- [ ] Approve the legal wording: privacy policy, terms, refunds, and immediate access to digital plans
  - Terms: "all sales are final" and instant delivery, now also covering the 7-day pass and Pro; how Pro renews and is cancelled; accounts
  - Refunds: "All sales are final" and "Your right to cancel", for the pass and for subscriptions
  - Checkout notice (`RefundNotice.js`): the 14-day right to cancel
  - Privacy: accounts, Google sign-in, sign-in emails (Resend), Turnstile, export records; the "free downloads" section still describes the old IP-based count
  - Privacy, "Tool usage counts": now also daily totals for exports, sign-ins, limits reached, checkouts and payments (step name only). It says "at most once a day per tool", but opens count once per 30 minutes
- [x] Decided 25 Dec 2026: the £4.99 unlock stays on sale for browser extensions only
- [ ] Extensions still have an "Every tool with All Access, £39.99" button for a plan that's no longer sold. Remove it in the next extension version
- [x] Decided 25 Dec 2026: new customers buy the Cloud API through the £50 a month plan only. Existing customers keep theirs

## Stripe, live mode (needs the owner's OK)
- [ ] Products and prices: 7-day pass £4.99 once; Pro £9/month and £79/year; Pro (founder) £59/year
- [ ] Price IDs in `wrangler.jsonc` vars: `PRICE_PASS_7DAY`, `PRICE_PRO_MONTHLY`, `PRICE_PRO_YEARLY`, `PRICE_FOUNDER_YEARLY`
- [ ] Billing portal on: cancel at period end, update card, invoices, switch between monthly and yearly Pro
- [ ] Failed payments: retries set to stop within 7 days, then cancel the subscription
- [ ] Webhook events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` (new), `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded`, `charge.dispute.created`

## Database
- [ ] Create the D1 database and add it to `wrangler.jsonc` as `DB`, with `migrations_dir` set to `migrations`
- [ ] Run the migrations (0001 to 0004 so far). They only add tables

## Launch
- [ ] Publish the Google app (it's in Testing until then)
- [ ] Privacy policy: say that signed-in exports are recorded as a tool name, a random ID and a date (kept about 100 days), and that a coded form of a deleted account's email is kept until the month ends
- [ ] Set `NEW_PLANS` to `on` and deploy. This also turns on the 10 exports a month
- [ ] Check real Google, emailed link, Turnstile, the www redirect and one checkout page
- [ ] Check the step totals go up: /backroom, Stats Key, then your live `STATS_KEY`
- [ ] Once the owner confirms the redirect works: make it permanent in Cloudflare, leaving out `/api`

## Undo
- Pause sales only: set `NEW_PLANS` to `off` and deploy. The old checkouts and 3 free downloads a tool come back, but the pages still describe the new plans, so use this only for a short time. Plans already bought keep working
- Old prices and wording back as well: roll back the whole release (next line)
- Whole release: `npx wrangler rollback <version> --name glboptimise`, with the version noted just before deploying
- **A rollback also brings back the secrets that version had.** After replacing a secret, never roll back to a version from before the change; deploy the older code again instead
