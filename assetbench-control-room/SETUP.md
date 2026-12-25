# AssetBench Control Room: setup guide

A private, owner-only analytics dashboard for **assetbench.co.uk** and **habitat.assetbench.co.uk**. It runs as a single Cloudflare Worker: the Worker serves the app and the secure API. The app installs on your iPhone home screen.

This project is **separate from the live AssetBench website**. Deploying it creates one new Worker and one KV namespace. It doesn't change your DNS, the live site, payment systems or any other Worker or Pages project.

---

## 0. What you need

- Node.js 20 or newer (`node -v`)
- Access to the Cloudflare account that holds `assetbench.co.uk`
- About 20 minutes

```bash
cd assetbench-control-room
npm install
npx wrangler login        # opens a browser to authorise Wrangler
```

---

## 1. Create the Cloudflare API token (read-only)

The token stays on the server as a Worker secret. It never reaches the browser.

1. Go to **dash.cloudflare.com → My Profile → API Tokens → Create Token → Create Custom Token**.
2. Name it: `AssetBench Control Room (read-only)`.
3. **Permissions**: add exactly these:

| Type | Permission | Access | Used for |
|---|---|---|---|
| Zone | **Analytics** | Read | Traffic, page views, bandwidth, cache, status codes, countries, crawlers, security events (GraphQL) |
| Account | **Account Analytics** | Read | Web Analytics (real-browser visitors, pages, referrers) and Workers metrics |

   *Optional:* If the **Security events** card says "permission", also add **Zone → Firewall Services → Read**.

4. **Zone Resources**: Include → Specific zone → `assetbench.co.uk`.
5. **Account Resources**: Include → your account only.
6. Leave **Client IP filtering** empty. Workers don't have fixed outbound IPs.
7. *Optional:* Set a **TTL** (expiry date) and rotate the token yearly.
8. Click **Continue to summary → Create Token**, then copy the token. It's only shown once.

None of these permissions can change anything. They're all read-only.

---

## 2. Find your IDs

- **Zone ID** and **Account ID**: open `assetbench.co.uk` in the dashboard. Both are in the right-hand sidebar of the zone's **Overview** page under **API**.
- **Web Analytics site tags** (optional, recommended): see step 5.

---

## 3. Configure the Worker

### 3a. Create the KV namespace

This stores sessions, login rate limits and the analytics cache.

```bash
npx wrangler kv namespace create ACR_KV
```

Paste the `id` it prints into `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "KV"
id = "paste-the-id-here"
```

### 3b. Fill in `[vars]` in `wrangler.toml`

```toml
CF_ZONE_ID = "your zone id"
CF_ACCOUNT_ID = "your account id"
RUM_SITE_TAG_MAIN = ""          # step 5
RUM_SITE_TAG_HABITAT = ""       # step 5
TOOL_PATH_PATTERN = "^/tools?/[^/]+"
```

**`TOOL_PATH_PATTERN`** is a regular expression that tells the dashboard which URLs are individual browser tools. The default matches `/tools/anything` and `/tool/anything`. If your tools live elsewhere, change it. For example:

- Tools at the root, like `/depreciation-calculator` → `^/[a-z0-9-]+-(calculator|checker|generator|tool)$`
- An explicit list → `^/(depreciation-calculator|lease-calculator|asset-register)$`

### 3c. Set the secrets

**Password.** Generate a strong one, or hash your own:

```bash
npm run hash-password -- --generate   # creates a random passphrase and its hash
# or
npm run hash-password                 # type your own (min 14 chars, hidden input)
```

Copy the `pbkdf2-sha256$…` line it prints, then:

```bash
npx wrangler secret put PASSWORD_HASH      # paste the hash
npx wrangler secret put CF_API_TOKEN       # paste the API token from step 1
```

Only the PBKDF2 hash is stored, never the password. Keep the password in your password manager.

---

## 4. Deploy

```bash
npm run deploy
```

Wrangler prints the URL, for example `https://assetbench-control-room.<your-subdomain>.workers.dev`. It's HTTPS only: plain HTTP requests are redirected.

Open it, sign in, and check the **Data sources** card at the bottom of **Overview**. Each source shows green when working, or the exact reason it isn't available.

### Optional: a nicer address

To use e.g. `control.assetbench.co.uk`, add it in **Workers & Pages → assetbench-control-room → Settings → Domains & Routes → Add → Custom domain**. This creates a DNS record, so it's left for you to decide.

### Optional: a second lock (recommended)

You can put **Cloudflare Access** in front of the Control Room as well, so even the login page is hidden. Use the same steps as in `HABITAT-ACCESS.md`, with the Control Room's hostname. For workers.dev you can instead enable **Settings → Domains & Routes → workers.dev → Cloudflare Access**.

---

## 5. Recommended: Cloudflare Web Analytics

The zone analytics include bots, and Cloudflare samples the per-page data. **Web Analytics** counts real browsers only. It gives the most accurate page views, visits, referrers, search traffic, devices and countries. Without it, those cards fall back to edge data and say so.

1. **Analytics & Logs → Web Analytics → Add a site** → choose `assetbench.co.uk` → **Automatic setup**.
   > Automatic setup makes Cloudflare inject a small, cookieless beacon script into your HTML pages. That changes your live site's output, so it's your decision. It's not required for the dashboard to work.
2. Repeat for `habitat.assetbench.co.uk` if you want visitor data for Habitat. Once Access protects it, that will mostly be your own visits.
3. Open each site in Web Analytics. The browser address bar contains `siteTag~in=XXXXXXXX`. Copy that value into `RUM_SITE_TAG_MAIN` or `RUM_SITE_TAG_HABITAT` in `wrangler.toml`. This is the *site tag*, not the token in the JS snippet.
4. Run `npm run deploy` again.

---

## 6. Install on your iPhone

1. Open the Control Room URL in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open it from the home screen and **sign in once inside the app**. Home-screen apps keep their own sign-in, separate from Safari.

It opens full-screen with the AssetBench icon. **Stay signed in** (ticked by default) keeps you signed in for up to 90 days, or until 30 days without opening it. Unticked, the session ends when the browser closes, after 12 hours at most. To change these, edit `REMEMBER_MAX_HOURS`, `REMEMBER_IDLE_HOURS` and `SESSION_SHORT_HOURS`.

---

## How security works

| Requirement | Implementation |
|---|---|
| Strong password | PBKDF2-SHA256, 100,000 iterations (the Workers maximum), random salt. Only the hash is stored, as a secret. The hash script rejects weak passwords. |
| Server-side sessions | 256-bit random token in an `HttpOnly; Secure; SameSite=Strict` `__Host-` cookie. The server stores only a SHA-256 hash of the token in KV. |
| Expiry and logout | Idle timeout (72 h) plus an absolute limit (14 days). **Sign out** deletes the session on the server. |
| Rate limiting | 5 failed attempts per IP per 15 min, and 25 per hour across all IPs. Failed attempts also get a random delay. |
| HTTPS | Enforced (HTTP → HTTPS redirect), plus an HSTS header. |
| No exposed tokens | The Cloudflare token exists only as a Worker secret. The browser talks only to `/api/*` on the same origin. |
| No passwords in localStorage | Only UI preferences (period, site, tab) are stored on the device. |
| No public analytics | Every `/api/dashboard` request requires a valid session (401 otherwise). Login and logout check the request origin (CSRF). |
| Hardening | A strict Content-Security-Policy with no inline scripts or styles, `X-Frame-Options: DENY`, `noindex`, and no referrer. |
| Service worker | Caches the app shell only. Analytics responses are never cached on the device. |

---

## Data, caching and refresh

- **Sources** (all official Cloudflare GraphQL Analytics):
  - `httpRequests1dGroups` and `httpRequests1hGroups`: zone totals, long history
  - `httpRequestsAdaptiveGroups`: per-host, per-page, status, cache, devices, crawlers (sampled)
  - `rumPageloadEventsAdaptiveGroups`: Web Analytics
  - `firewallEventsAdaptiveGroups`: security events
  - `workersInvocationsAdaptive`: Workers metrics
- **Plan limits are detected automatically.** The Worker reads your plan's history and query-width limits for each dataset. When a period is longer than your plan allows, the card is tagged, for example *"covers last 7d"*, rather than guessing.
- **Periods** use complete hours (24H) or complete UTC days (7D/30D/90D). That way the comparison with the previous period is fair.
- **Caching:** results are cached in KV for 5 min (24H), 15 min (7D), 30 min (30D) or 60 min (90D). Manual refresh bypasses the cache, but at most once a minute. If Cloudflare fails, the last good data is shown with a clear "cached" warning.
- **Auto refresh:** every 5 minutes while the app is open and visible, and when you return to it.
- **Never fabricated:** if something isn't available (e.g. new vs returning visitors, which Cloudflare doesn't provide), the card says so.

### What some numbers mean

- **Unique visitors** (zone): Cloudflare's unique IPs per day (or per hour for 24H), summed over the period, including bots. It's the same figure Cloudflare's own dashboard uses.
- **Visits** (Web Analytics): real-browser visits that start from outside the site.
- **Bots:** *Verified* comes from Cloudflare's verified-bot classification. *Estimated* means matched by user-agent text, which can be spoofed. The two are always labelled separately.
- **"Attracting visitors, little onward use"** is a proxy: pages whose views are mostly entrances from outside. Cloudflare doesn't record time on page or bounce rate.

---

## Local development

```bash
cp .dev.vars.example .dev.vars   # fill in CF_API_TOKEN, PASSWORD_HASH, CF_ZONE_ID, CF_ACCOUNT_ID …
npm run dev:worker               # builds the app, serves everything on http://localhost:8787
npm test                         # unit + pipeline tests (offline, mocked API)
```

Use Chrome or Edge locally: they accept the secure session cookie on `localhost`. Run on your own machine, `wrangler dev` talks to the real Cloudflare API with your token. That's the way to see real data before deploying.

The tests use a **test-only** mock of the GraphQL API (`test/mock-cf.js`). It checks that every query is valid GraphQL and that the processing copes with missing or failed sources. That mock is never bundled into the app.

---

## Future integrations (payments and accounts)

The **Insights** tab has a *Sales & accounts: not connected* card. To add real revenue or user data later:

1. Add a new source function in `worker/src/analytics.js`, next to `workersPerf`. It should return `{ status, data }` from your payment or account system's API, using a new secret.
2. Add it to the `Promise.all` in `buildDashboard`.
3. Use it in `worker/src/insights.js` (replace the `revenue` placeholder) and render it in `web/src/views.js → insights()`.

Nothing in the current version estimates or invents revenue.

---

## Files

```
worker/src/index.js      routing, security headers, caching
worker/src/auth.js       login, sessions, rate limiting
worker/src/crypto.js     PBKDF2 hashing (shared with the hash script)
worker/src/gql.js        GraphQL client, plan-limit discovery, chunked queries
worker/src/analytics.js  all Cloudflare queries + processing
worker/src/insights.js   business insights (derived only from real data)
worker/src/classify.js   crawler / referrer / path classification
web/                     Vite + vanilla JS app (uPlot charts), PWA files
scripts/hash-password.mjs
HABITAT-ACCESS.md        protecting habitat.assetbench.co.uk
```
