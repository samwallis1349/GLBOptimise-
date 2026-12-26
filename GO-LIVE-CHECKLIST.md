# Go-live checklist: accounts and new plans

Names only. Never write a secret in this file. Updated as each step is built.

## Already live
- [x] Step 1, webhook fix (commit 765ec57), 25 Dec 2026
- [x] Order delivery and the three privacy fixes (saved pictures, 10-year cookie, ads off), commit 6291b87, 26 Dec 2026
- [x] Shop delivery fix, commit f4ee0c6, 26 Dec 2026
- [ ] Buy one small Shop item, close the tab, check the email arrives; refund it, check the link stops
- [ ] Exports in Convert Files, Model Splitter and Weapon Bake skip the free limit on the live site. Fixed here; goes live with launch, not separately (owner, 26 Dec 2026)

## Before the new plans launch
- [ ] **Don't push to `main` until the owner approves go-live.** `.github/workflows/deploy.yml` puts every push to `main` on the staging site; the live site needs a manual run
- [ ] Revoke the exposed OpenAI key, then `npx wrangler secret put OPENAI_API_KEY`
- [x] Deleted the three entries on `glboptimise` that had a key as their name, 26 Dec 2026. The OpenAI key still needs replacing. The owner is keeping the current Stripe signing secret
- [x] Add the secrets: `GOOGLE_CLIENT_SECRET`, `AUTH_TURNSTILE_SECRET_KEY`, `AUTH_RESEND_API_KEY`, `AUTH_SECRET` (names checked on `glboptimise`, 26 Dec 2026; the values get their first real test at launch)
- [ ] Seller's name and address: confirm what may be published, then fill in `src/shared/config/seller.js` (pages and emails use it)
- [ ] **Before 1 January 2027:** launch, or stop selling the £7.99 and £50 monthly plans on the live site. New subscriptions from that date come under the new rules, which the live site doesn’t meet
- [ ] Fix the "Not met" and "Partly" points in `legal-drafts/Asset-Bench-legal-check.docx` (compared with GOV.UK, Business Companion and the ICO). A solicitor’s check is the owner’s choice; the questions are in part 4
- [ ] Accountant confirms 6 years for order and consent records
- [x] Owner confirmed, 26 Dec 2026: a full refund of the first payment within 14 days also covers the £7.99 and £50 monthly plans
- [ ] The £50 plan sold by licence key gets no reminder or cancellation emails yet, and can only be ended online if the key is on an account
- [ ] Approve the legal wording (rewritten 26 Dec 2026; the notes below are what it had to cover)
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
- [ ] Run the migrations (0001 to 0005). They only add tables and columns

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
