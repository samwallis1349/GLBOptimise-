# Go-live checklist

Names only. Never write a secret in this file.

## Live now (26 Dec 2026, version `e67f2f9e-36d3-4ba7-a67b-bba37e819e32`)
- [x] Webhook fix, order delivery, Shop delivery fix, the three privacy fixes
- [x] No new monthly plans, no "All sales are final", paid game submissions paused
- [x] Seven free Shop packs restored (git ignores ZIP files, so the clean copy had been deployed without them)
- [ ] Buy one small Shop item, close the tab, check the email arrives; refund it, check the link stops

## Launch 1: sign-in, /account, Free with 10 exports, the £4.99 pass, www redirect, three-tool limit fix
Settings: `NEW_PLANS` = `on`, `PRO_PLANS` not set, `PRO_ON_SALE` = `false` in `src/shared/config/pricing.js`.

The owner first:
- [ ] Business address: `npx wrangler secret put SELLER_ADDRESS --name glboptimise` (a private setting, never in Git; no pass is sold and `npm run deploy` refuses without it). Put the same one in Stripe's public details, which Stripe's own receipts use
- [x] Google app published: "In production" (owner confirmed, 26 Dec)
- [ ] Revoke the exposed OpenAI key, then `npx wrangler secret put OPENAI_API_KEY`
- [ ] Accept Cloudflare's data processing terms in its dashboard, if they aren't already
- [ ] ICO fee: use the ICO's self-assessment
- [ ] Accountant confirms 6 years for order and consent records

Needs the owner's yes, in this order:
1. [x] **Database:** `assetbench-accounts` made 26 Dec, EU only, migrations 0001 to 0005 run, connected as `DB` in `wrangler.jsonc`, empty (`founder_places` holds its 50 unused places). Undo before launch: remove the `d1_databases` line, then `npx wrangler d1 delete assetbench-accounts`. After launch, keep it: it holds people's accounts
2. [x] **Stripe live mode:** product "Asset Bench 7-day pass" (`prod_Vsirg9icjGa64c`), £4.99 once, made and checked by the owner 26 Dec; its price ID is in `wrangler.jsonc` as `PRICE_PASS_7DAY`
   - [ ] Check the live webhook has these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`. Undo: archive the product
3. [ ] **Wording:** terms, refunds, privacy, the tick box and the pass email. Undo: roll back
4. [ ] **Deploy:** note the live version first. Undo: see below

After deploying: real Google, an emailed link, Turnstile, the www redirect, one real pass (then refund it), the step totals at /backroom.
- [ ] Once the redirect is confirmed: make it permanent in Cloudflare, leaving out `/api`

### How to deploy safely
- Git ignores `*.zip`, so a clean copy misses the free Shop packs and the extension ZIPs. Before deploying, check that every download the site offers is in `dist`
- Don't push to `main`: `.github/workflows/deploy.yml` puts it on staging

### Undo
- Stop selling only: `NEW_PLANS` = `off` and deploy. The old checkouts come back while the pages still describe the pass, so only for a short time. Passes already bought keep working
- Whole release: `npx wrangler rollback <version noted before deploying> --name glboptimise`. Sign-in and passes stop working until it's put back, so refund anyone with a running pass
- A rollback also brings back the secrets that version had. After replacing a secret, deploy the older code again instead

### A buyer cancels a pass (within 14 days of buying it)
Refund the unused days in Stripe as a part refund. That ends the pass by itself. Days not started yet: 6 = £4.28, 5 = £3.57, 4 = £2.86, 3 = £2.14, 2 = £1.43, 1 = £0.72. If the pass hasn't started because another was running, refund all of it.
Any part refund ends a pass, so don't use one as a goodwill gesture.

## Launch 2: Pro monthly, Pro yearly and the founder price (off until the owner approves)
- [ ] `PRO_PLANS` = `on`, `PRO_ON_SALE` = `true`, and `PRICE_PRO_MONTHLY` (£9), `PRICE_PRO_YEARLY` (£79), `PRICE_FOUNDER_YEARLY` (£59)
- [ ] Put Pro back in the static text: `index.html` offers, `src/shared/config/seo.js`, `guides.js`, `KeysPage.js`, `scripts/seo-pages.mjs`
- [ ] Billing portal: cancel at period end, update card, invoices, switch monthly/yearly. Failed payments: stop within 7 days, then cancel
- [ ] Webhook events: `checkout.session.expired` (frees a founder place), `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`
- [ ] The subscription points marked "Not met" or "Partly" in `legal-drafts/Asset-Bench-legal-check.docx`, and proof that reminders arrive

## Later
- [ ] Extensions still have an "Every tool with All Access, £39.99" button. It now opens the pricing page, which says the plan has ended. Remove it in the next extension version
- [ ] Merchandise: a cancellation form, return postage shown beside the items, and the refund time limit
- [ ] The £5 game fee needs its agreement step before `GAME_SUBMISSIONS` goes `on`
