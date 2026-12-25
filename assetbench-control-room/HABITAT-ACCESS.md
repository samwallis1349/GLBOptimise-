# Protecting habitat.assetbench.co.uk with Cloudflare Access

Goal: **nobody but you** can load any page, asset or API on `habitat.assetbench.co.uk`. Cloudflare checks your identity at the edge, before a request ever reaches the Habitat application. There's no hidden login screen and no password in front-end code. The app and its data stay exactly as they are, and `assetbench.co.uk` is not affected.

> This is configuration you do in the Cloudflare dashboard. The Control Room project doesn't change it for you. Estimated time: 10 minutes.

---

## 1. Open Zero Trust

1. Go to **dash.cloudflare.com → Zero Trust** (or `one.dash.cloudflare.com`).
2. If this is your first time, choose a **team name** (e.g. `assetbench`) and the **Free** plan, which covers up to 50 users. Cloudflare may ask for billing details even on the free plan.

## 2. Choose how you sign in

**Zero Trust → Settings → Authentication → Login methods**

- **One-time PIN** is on by default: Cloudflare emails a code to your address. That's enough for owner-only access.
- *Optional, better:* add **Google** or **GitHub** as a login method, so you sign in with an account that already has two-factor authentication.

## 3. Create the Access application

**Zero Trust → Access → Applications → Add an application → Self-hosted**

| Setting | Value |
|---|---|
| Application name | `Habitat` |
| Session duration | `24 hours` (or shorter) |
| Public hostname | Subdomain `habitat` · Domain `assetbench.co.uk` · **Path: leave empty** |

An empty path protects **every** URL on the subdomain: pages, static files and `/api/...` endpoints.

Don't add `assetbench.co.uk` or `www` here. That keeps the main website public.

## 4. Add an owner-only policy

In the same wizard, under **Policies → Add a policy**:

| Field | Value |
|---|---|
| Policy name | `Owner only` |
| Action | **Allow** |
| Include | **Emails** → *your email address* |

Don't use "Everyone", "Emails ending in" or "Any Access Service Token" rules. With only this policy, any other identity is denied.

Then, on the login methods step, select only the method(s) you set up in step 2. If there's just one, you can turn on **Instant Auth** to skip the chooser screen.

**Save.** Changes apply within a minute.

## 5. Close the side doors

Access protects the `habitat.assetbench.co.uk` **hostname**. Make sure Habitat can't be reached another way. Which step applies depends on how Habitat is hosted:

- **Cloudflare Pages**: the project is also served at `<project>.pages.dev` and preview URLs.
  - Pages project → **Settings → General → Access policy → Enable**. This protects preview deployments.
  - For the production `<project>.pages.dev` address, Cloudflare's recommended approach is a **Bulk Redirect** from `<project>.pages.dev` to `https://habitat.assetbench.co.uk`. It's configured at **account → Rules → Bulk Redirects**, with *preserve path* and *include subdomains* turned on. Then every route lands on the protected hostname.
- **Cloudflare Worker**: in the Worker's **Settings → Domains & Routes**, disable the **workers.dev** route and **Preview URLs**.
- **Your own server (origin)**: make sure the DNS record for `habitat` is **Proxied** (orange cloud). Then allow only Cloudflare to reach the server, with one of these:
  - firewall it to Cloudflare's IP ranges, or
  - better, connect it with a **Cloudflare Tunnel**, which needs no open ports.
  
  Also make sure the server's IP isn't published anywhere else.

*Extra hardening (optional):* the Habitat app can verify the `Cf-Access-Jwt-Assertion` header Cloudflare adds to every authenticated request. It checks it against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, using the **Application Audience (AUD) tag** shown on the application's overview page. Then even a request that somehow bypassed Cloudflare would be rejected.

## 6. Test it

1. Open a **private/incognito** window and go to `https://habitat.assetbench.co.uk`. You should see the Cloudflare Access sign-in page, not Habitat.
2. Sign in with your email or PIN, and Habitat loads normally with its existing data.
3. Check that a direct API URL is also blocked when signed out:
   ```bash
   curl -I https://habitat.assetbench.co.uk/api/anything
   ```
   It should return a **302 redirect** to `…cloudflareaccess.com` (or **403**), never your API's response.
4. Check that `https://assetbench.co.uk` still opens normally without any sign-in.

## Notes

- **Habitat's own API calls** from its pages keep working. The browser sends the Access cookie automatically on same-site requests.
- **Scripts or automations that call Habitat's API** (cron jobs, webhooks) will now be blocked. Create a **Service Token** (Access → Service credentials) and add a second policy with action **Service Auth** for that token only.
- **Control Room figures for Habitat** will show Access redirects (HTTP 302 or 403) for anyone who isn't signed in. That's expected, and it shows the protection working.
- **To remove protection**, delete the Access application. Nothing in Habitat itself was changed.
