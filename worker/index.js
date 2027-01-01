/**
 * Cloudflare Worker entry for www.assetbench.co.uk.
 *
 * Everything is static assets (./dist) except /api/*, which runs here first
 * (see run_worker_first in wrangler.jsonc): the per-visitor free trial
 * clock and the site-wide tool usage counter.
 *
 * Trial clock: the first time a visitor is seen, their trial start time is
 * stored in KV under a salted SHA-256 of their IP — the raw IP is never
 * stored. The browser also keeps its own copy in localStorage and sends it
 * up; the server keeps whichever start is EARLIEST. So clearing browser
 * storage doesn't reset the trial (the IP remembers), and moving networks
 * doesn't either (the browser remembers). A client can only ever shorten
 * its own trial by sending a value, never extend it.
 *
 * Trial stats: each trial record also carries { startedAt } as KV metadata,
 * so GET /api/stats (owner only: "Authorization: Bearer <STATS_KEY>" secret)
 * can count trials per day from one list() - no IPs or hashes are returned.
 *
 * Usage counter (23 Oct 2026): opens (a visit to a tool's page) and runs (a
 * file picked or dropped into a tool) per tool, kept by one Durable Object
 * (UsageCounter below, binding USAGE) so every hit is added one at a time and
 * none is lost. On its first use it takes the old KV counts (usage:<id>, which
 * were opens once per browser per day and could drop hits under a race) as its
 * starting opens. Without the USAGE binding it falls back to those KV keys.
 * Reads are edge-cached for a minute.
 */

import { TOOLS, getOrderedTools } from '../src/shared/config/tools.js';
import { homeSections, advertPlaces, advertName } from '../src/shared/config/homeLayout.js';
import { TRIPO_URL } from '../src/shared/config/tripo.js';
import { bump } from './api/stats.js';
import { fixPlan, optimiserAdvice, routeQuery, colouringPage, colouringPipeline, pipelineConfig, pbrTexture, boneMap, iconGenerate, screenshotCopy, bookCover, chibiPromoArt, aiSegment } from './api/ai.js';
import { nameParts, writeListing } from './api/assetWriter.js'; // listing writer + part namer (23 Dec)
import { assetIdentify } from './api/assetIdentify.js';
import { autorigInfo, autorigStart, autorigStatus, autorigFile, pipelineCheckout, pipelinePass, refundPass, pipelinePaidPage, onPipelinePassPaid } from './api/autorig.js';
import { handleFactory, onFactoryPaid, advanceFactoryJobs, cleanUpFactory } from './api/factory.js';
import { handleApiV1 } from './api/index.js';
import { checkoutRoute, handleCheckoutResult, handleStripeWebhook, handleLicenses, handleResendKeys, sha256 as sha256Hex2 } from './stripe.js';
import { cleanUpAuth, handleAuth } from './auth.js';
import { handleAccount } from './account.js';
import { newPlansOn, syncSubscription } from './accountPlans.js';
import { sellerDetails } from './seller.js';
import { sendReminders } from './planMail.js';
import { cleanUpEnquiries, cleanUpUnusedAccounts } from './retention.js';
import { cleanUpExports, handleExports } from './exports.js';
import { addStep, countStep, readSteps, sumSteps } from './steps.js';
import { BROWSER_STEPS } from '../src/shared/config/steps.js';
import { basketOrderLink, deliverBasketOrder, handleBasketApi, markShopRefund } from './basketCheckout.js';
import { deliverShopOrder, handleShopOrdersApi, shopOrderLink } from './shopOrders.js';
import { deliverPackOrder, PACK_LINK_ID, packOrderLink, serveFreeFile } from './packs.js';
import { handleApiBillingEvent, isApiProduct } from './api/billing.js';
import { handleVaultApi, serveVault, serveShop, serveSitemap } from './vault.js';
import { handleDesktopApi } from './desktop.js';
import { handleMerchApi } from './merch.js'; // 👕 Merch Studio designs from the Vault Artist (20 Nov)
import { handleColouringApi } from './colouring.js'; // 🎨 ColouringStudio live gallery from Vault Artist automation
import { handleLairInboxApi } from './lairInbox.js'; // 🤖 Robot Lair -> Shop Agent Inbox relay (6 Dec 2026)
import { handleNewsApi, handleNewsRss, serveNews } from './newsroom.js'; // 📰 AssetBench Newsroom API & RSS
import { handleGamesApi, handleGamesDownload, serveGames, markGameSubmissionPaid } from './games.js'; // 🎮 £2 Indie Game Showcase Hosting

const TOOL_IDS = new Set(TOOLS.map((tool) => tool.id));
const USES_IDS = new Set([...TOOL_IDS, 'api-sandbox']);
const USAGE_PREFIX = 'usage:';
const USAGE_CACHE_SECONDS = 60;
const USAGE_KINDS = new Set(['open', 'run', 'download']);
const ITEM_DOWNLOAD_ID = /^[a-z0-9][a-z0-9._:/-]{0,118}$/i;
// Same visitor + tool within this window counts once: an open is one visit (30 min), a run one file batch (10 s), a download one save (4 s).
const USAGE_DEDUPE_MS = { open: 30 * 60 * 1000, run: 10 * 1000, download: 4 * 1000, item_download: 4 * 1000, step: 1000, limit_reached: 30 * 60 * 1000 };
// Crawlers, link previews and headless browsers render tool pages and would count as opens.
const BOT_UA = /bot|crawl|spider|slurp|preview|fetch|headless|lighthouse|pagespeed|phantom|puppeteer|playwright|selenium|python|curl|wget|httpclient|axios|node-fetch|go-http|java\//i;
const TRIAL_PREFIX = 'trial:';
const SITE_SALE_PREFIX = 'site-sale:';
const LICENSE_PRODUCT_ID = 1420844;
const SINGLE_TOOL_PRODUCT_ID = 1420925;
const BACKFILL_PER_CALL = 200; // older trial records without metadata, upgraded a few at a time
const DAY_MS = 86_400_000;
const VISIT_DAYS_KEPT = 400;

function trialPrefix(env) {
  return env.TRIAL_GENERATION ? `${TRIAL_PREFIX}${env.TRIAL_GENERATION}:` : TRIAL_PREFIX;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, x-banner-key',
};

/** IPv6 visitors often rotate the low 64 bits, so key on the /64 prefix. */
function ipKeySource(ip) {
  if (!ip.includes(':')) return ip;
  const [head] = ip.split('::');
  const groups = ip.includes('::') ? head.split(':') : ip.split(':');
  return `${groups.slice(0, 4).join(':')}::/64`;
}

async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
}

async function hashKey(key, salt) {
  const digest = await sha256Bytes(`${salt}|${key}`);
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashIp(ip, salt) {
  return hashKey(ipKeySource(ip), salt);
}

async function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const [da, db] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < da.length; i += 1) diff |= da[i] ^ db[i];
  return diff === 0;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

/**
 * New visitors: adds one to today's total in the UsageCounter, and stores nothing about who it was. The browser asks
 * once, and only while Analytics is on (services/VisitService.js).
 */
async function handleVisit(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const ua = request.headers.get('User-Agent') || '';
  if (ua && !BOT_UA.test(ua) && env.USAGE) await usageStub(env).fetch('https://usage/visit', { method: 'POST' });
  return json({ ok: true });
}

/**
 * Tabs opened before 26 Dec 2026 still ask for a first-visit time. They get an answer, nothing is stored, and the old
 * 10-year cookie is removed. The `trial:` records from before stay only for the owner's stats (handleStats).
 */
async function handleOldTrial(request) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const now = Date.now();
  const start = Number((await request.json().catch(() => ({})))?.startedAt);
  const res = json({ startedAt: start > 0 && start <= now ? start : now, now });
  res.headers.set('Set-Cookie', '__ab_trial=; Path=/; Max-Age=0; SameSite=Lax; Secure');
  return res;
}

/**
 * Free downloads per tool (14 Nov, user: "10 uses each tool then the pricing block ... instead of 4 days"; a use is a
 * download). The browser keeps its own counts (services/UsesService.js) and sends them with each call; this keeps the
 * same counts against the visitor's network (hashed IP, like the trial record), so clearing the browser doesn't hand
 * out another 10. Counts only ever go up: each tool's count is the highest of the stored one and the browser's, plus
 * one for a download (`tool`). POST { counts?, tool? } -> { counts }.
 */
const USES_PREFIX = 'uses:';
const USES_COOKIE = '__ab_uses';
const USES_COOKIE_SECONDS = 365 * 24 * 3600; // was 10 years; restarts with each count
function parseUsesCookie(request, clean) {
  try {
    const raw = request.headers.get('Cookie') || '';
    const m = raw.match(/(?:^|;\s*)__ab_uses=([A-Za-z0-9._~%-]+)/);
    if (!m) return {};
    const decoded = decodeURIComponent(m[1]);
    return clean(JSON.parse(decoded));
  } catch {
    return {};
  }
}
function serializeUsesCookie(counts) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0).slice(0, 48);
  const val = encodeURIComponent(JSON.stringify(Object.fromEntries(entries)));
  return `${USES_COOKIE}=${val}; Path=/; Max-Age=${USES_COOKIE_SECONDS}; SameSite=Lax; Secure; HttpOnly`;
}
async function handleUses(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const body = await request.json().catch(() => ({}));
  const clean = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {})
    .filter(([id, n]) => USES_IDS.has(id) && Number.isFinite(Number(n)))
    .map(([id, n]) => [id, Math.max(0, Math.min(1e6, Math.floor(Number(n))))]));
  const client = clean(body?.counts);
  const cookieCounts = parseUsesCookie(request, clean);
  const tool = USES_IDS.has(body?.tool) ? body.tool : null;
  const ip = request.headers.get('CF-Connecting-IP');
  if (newPlansOn(env)) { // only the API page's sandbox still counts by network, on its own and for 90 days
    const at = ip && env.TRIALS ? `sandbox:${await hashIp(ip, env.TRIAL_SALT || 'assetbench-trial')}` : null;
    const had = at ? Number(await env.TRIALS.get(at)) || 0 : 0;
    const n = tool === 'api-sandbox' || (client['api-sandbox'] ?? 0) > had ? had + 1 : had;
    if (at && n !== had) await env.TRIALS.put(at, String(n), { expirationTtl: 90 * 86400 });
    const res = json({ counts: n ? { 'api-sandbox': n } : {} });
    if (parseUsesCookie(request, clean) && /__ab_uses=/.test(request.headers.get('Cookie') || '')) res.headers.set('Set-Cookie', `${USES_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; Secure`);
    return res;
  }
  const key = ip && env.TRIALS ? `${USES_PREFIX}${await hashIp(ip, env.TRIAL_SALT || 'assetbench-trial')}` : null;
  const stored = key ? clean(JSON.parse((await env.TRIALS.get(key)) || '{}')) : {};
  const counts = { ...stored };
  // SEC-07: prevent shared-IP poisoning — a single request may advance any tool's stored IP count by at most +1.
  for (const [id, n] of Object.entries(client)) {
    const prev = counts[id] ?? 0;
    if (n > prev) counts[id] = prev + 1;
  }
  if (tool) {
    const prev = stored[tool] ?? 0;
    const base = Math.min(prev + 1, Math.max(prev, client[tool] ?? 0, cookieCounts[tool] ?? 0));
    counts[tool] = Math.min(prev + 1, base + 1);
  }
  if (key && JSON.stringify(counts) !== JSON.stringify(stored)) await env.TRIALS.put(key, JSON.stringify(counts));
  // Visitor's own response merges IP store + HttpOnly cookie backup (so clearing localStorage alone never resets uses)
  const visitorCounts = { ...counts };
  for (const [id, n] of Object.entries(cookieCounts)) {
    visitorCounts[id] = Math.max(visitorCounts[id] ?? 0, n);
  }
  if (tool) {
    visitorCounts[tool] = Math.max(visitorCounts[tool] ?? 0, (cookieCounts[tool] ?? 0) + 1);
  }
  const res = json({ counts: visitorCounts });
  res.headers.set('Set-Cookie', serializeUsesCookie(visitorCounts));
  return res;
}

async function handleUsage(request, env, ctx) {
  if (request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const kind = body?.kind ?? 'open';
    const ua = request.headers.get('User-Agent') || '';
    if (kind === 'item_download') {
      const item = String(body?.item ?? '').trim().slice(0, 119);
      if (!ITEM_DOWNLOAD_ID.test(item)) return json({ error: 'Unknown item' }, 400);
      if (!ua || BOT_UA.test(ua)) return json({ ok: true });
      if (env.USAGE) {
        const ip = request.headers.get('CF-Connecting-IP');
        const visitor = ip ? await hashKey(`${ip}|${ua}`, env.TRIAL_SALT || 'assetbench-usage') : null;
        const name = String(body?.name ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, 120);
        const category = String(body?.category ?? '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, 48);
        await usageStub(env).fetch('https://usage/hit', {
          method: 'POST',
          body: JSON.stringify({ kind: 'item_download', item, name, category, visitor }),
        });
      }
      return json({ ok: true });
    }
    if (kind === 'step') {
      if (!BROWSER_STEPS.has(body?.step)) return json({ error: 'Unknown step' }, 400);
      if (!ua || BOT_UA.test(ua)) return json({ ok: true });
      const ip = request.headers.get('CF-Connecting-IP');
      await countStep(env, body.step, ip ? await hashKey(`${ip}|${ua}`, env.TRIAL_SALT || 'assetbench-usage') : null);
      return json({ ok: true });
    }
    const tool = body?.tool;
    if (!TOOL_IDS.has(tool) || !USAGE_KINDS.has(kind)) return json({ error: 'Unknown tool' }, 400);
    if (!ua || BOT_UA.test(ua)) return json({ ok: true }); // not counted
    if (env.USAGE) {
      const ip = request.headers.get('CF-Connecting-IP');
      const visitor = ip ? await hashKey(`${ip}|${ua}`, env.TRIAL_SALT || 'assetbench-usage') : null;
      await usageStub(env).fetch('https://usage/hit', { method: 'POST', body: JSON.stringify({ tool, kind, visitor }) });
      return json({ ok: true });
    }
    if (!env.TRIALS || kind !== 'open') return json({ ok: true });
    const key = USAGE_PREFIX + tool;
    const { metadata } = await env.TRIALS.getWithMetadata(key);
    const count = (Number(metadata?.count) || 0) + 1;
    await env.TRIALS.put(key, '', { metadata: { count } });
    return json({ ok: true });
  }
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const cache = globalThis.caches?.default;
  const cacheKey = new Request(new URL('/api/usage', request.url));
  const hit = await cache?.match(cacheKey);
  if (hit) return hit;

  // `counts` (= opens) is what the tool grids rank by; `opens`, `runs`, `downloads` and `itemDownloads` are the full picture.
  let data;
  if (env.USAGE) data = await (await usageStub(env).fetch('https://usage/counts')).json();
  else {
    const opens = await kvUsageCounts(env);
    data = { opens, runs: {}, downloads: {}, itemDownloads: {}, since: null };
  }
  const response = new Response(JSON.stringify({
    counts: data.opens,
    opens: data.opens,
    runs: data.runs,
    downloads: data.downloads ?? {},
    itemDownloads: data.itemDownloads ?? {},
    byDay: data.byDay ?? [],
    byHour: data.byHour ?? [],
    last24h: data.last24h ?? null,
    since: data.since,
  }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${USAGE_CACHE_SECONDS}` },
  });
  if (cache) ctx?.waitUntil?.(cache.put(cacheKey, response.clone()));
  return response;
}

const usageStub = (env) => env.USAGE.get(env.USAGE.idFromName('site'));

/** The old KV counters: { toolId: count }. */
async function kvUsageCounts(env) {
  const counts = {};
  if (!env.TRIALS) return counts;
  let cursor;
  do {
    const page = await env.TRIALS.list({ prefix: USAGE_PREFIX, cursor });
    for (const { name, metadata } of page.keys) {
      const id = name.slice(USAGE_PREFIX.length);
      if (TOOL_IDS.has(id)) counts[id] = Number(metadata?.count) || 0;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return counts;
}

/**
 * The site's one usage counter (Durable Object). Requests reach it one at a time,
 * so read + add + write can't lose a hit. Keys: "open:<tool>", "run:<tool>", "since".
 */
export class UsageCounter {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
    this.recent = new Map(); // "kind|tool|visitor" -> last counted (ms); memory only, so it's lost on restart (rare)
  }

  /** True if this visitor already counted this kind + tool within its window. */
  seenRecently(kind, tool, visitor) {
    if (!visitor) return false;
    const now = Date.now();
    const key = `${kind}|${tool}|${visitor}`;
    const last = this.recent.get(key);
    if (last && now - last < (USAGE_DEDUPE_MS[tool] ?? USAGE_DEDUPE_MS[kind])) return true;
    this.recent.set(key, now);
    if (this.recent.size > 20000) {
      for (const [k, t] of this.recent) if (now - t > USAGE_DEDUPE_MS.open) this.recent.delete(k);
    }
    return false;
  }

  async seed() {
    if (await this.storage.get('since')) return;
    const old = await kvUsageCounts(this.env);
    const entries = Object.fromEntries(Object.entries(old).map(([id, n]) => [`open:${id}`, n]));
    await this.storage.put({ ...entries, since: new Date().toISOString() });
  }

  // Strictly one request after another (a Durable Object already holds other requests while it waits on its
  // storage; the queue makes the read + add + write safe without relying on that).
  fetch(request) {
    const run = (this.queue ?? Promise.resolve()).then(() => this.handle(request));
    this.queue = run.catch(() => {});
    return run;
  }

  async handle(request) {
    await this.seed();
    const { pathname } = new URL(request.url);
    if (pathname === '/hit' && request.method === 'POST') {
      const payload = await request.json();
      const { tool, kind, visitor } = payload;
      const nowIso = new Date().toISOString();
      if (kind === 'item_download') {
        const item = String(payload?.item ?? '').trim().slice(0, 119);
        if (!ITEM_DOWNLOAD_ID.test(item)) return json({ error: 'Unknown item' }, 400);
        if (this.seenRecently('item_download', item, visitor)) return json({ ok: true });
        const key = `dlitem:${item}`;
        const metaKey = `dlitem_meta:${item}`;
        const dayKey = `day:${nowIso.slice(0, 10)}:download`;
        const hourKey = `hour:${nowIso.slice(0, 13)}:download`;
        const prevMeta = (await this.storage.get(metaKey)) ?? {};
        const nextMeta = {
          name: String(payload?.name || prevMeta.name || item).slice(0, 120),
          category: String(payload?.category || prevMeta.category || 'Asset').slice(0, 48),
          lastAt: nowIso,
        };
        await Promise.all([
          this.storage.put(key, ((await this.storage.get(key)) ?? 0) + 1),
          this.storage.put(metaKey, nextMeta),
          this.storage.put(dayKey, ((await this.storage.get(dayKey)) ?? 0) + 1),
          this.storage.put(hourKey, ((await this.storage.get(hourKey)) ?? 0) + 1),
        ]);
        return json({ ok: true });
      }
      if (!TOOL_IDS.has(tool) || !USAGE_KINDS.has(kind)) return json({ error: 'Unknown tool' }, 400);
      if (this.seenRecently(kind, tool, visitor)) return json({ ok: true });
      const key = `${kind}:${tool}`;
      const dayKey = `day:${nowIso.slice(0, 10)}:${kind}`;
      const hourKey = `hour:${nowIso.slice(0, 13)}:${kind}`;
      await Promise.all([
        this.storage.put(key, ((await this.storage.get(key)) ?? 0) + 1),
        this.storage.put(dayKey, ((await this.storage.get(dayKey)) ?? 0) + 1),
        this.storage.put(hourKey, ((await this.storage.get(hourKey)) ?? 0) + 1),
      ]);
      return json({ ok: true });
    }
    if (pathname === '/step' && request.method === 'POST') {
      const { step, visitor } = await request.json();
      if (!this.seenRecently('step', step, visitor)) await addStep(this.storage, step);
      return json({ ok: true });
    }
    if (pathname === '/steps') return json(await sumSteps(this.storage, Math.min(400, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 30))));
    if (pathname === '/visit' && request.method === 'POST') {
      const key = `visit:${new Date().toISOString().slice(0, 10)}`;
      const count = (await this.storage.get(key)) ?? 0;
      await this.storage.put(key, count + 1);
      if (!count) { // first of the day: drop totals past their time
        const oldest = `visit:${new Date(Date.now() - VISIT_DAYS_KEPT * DAY_MS).toISOString().slice(0, 10)}`;
        const old = await this.storage.list({ prefix: 'visit:', end: oldest });
        if (old.size) await this.storage.delete([...old.keys()].slice(0, 128));
      }
      return json({ ok: true });
    }
    if (pathname === '/visits') {
      const all = await this.storage.list({ prefix: 'visit:' });
      return json(Object.fromEntries([...all].map(([key, n]) => [key.slice(6), n])));
    }
    if (pathname === '/counts') {
      const all = await this.storage.list();
      const opens = {};
      const runs = {};
      const downloads = {};
      const itemCounts = new Map();
      const itemMeta = new Map();
      const dayMap = new Map();
      const hourMap = new Map();
      const cutoff24h = Date.now() - 24 * 3600e3;
      const staleHourKeys = [];
      for (const [key, n] of all) {
        if (key.startsWith('day:')) {
          const [, date, kind] = key.split(':');
          if (date && (kind === 'open' || kind === 'run' || kind === 'download')) {
            const row = dayMap.get(date) ?? { date, opens: 0, runs: 0, downloads: 0 };
            if (kind === 'open') row.opens = Number(n) || 0;
            if (kind === 'run') row.runs = Number(n) || 0;
            if (kind === 'download') row.downloads = Number(n) || 0;
            dayMap.set(date, row);
          }
          continue;
        }
        if (key.startsWith('hour:')) {
          const rest = key.slice(5);
          const sep = rest.lastIndexOf(':');
          const hour = sep > 0 ? rest.slice(0, sep) : '';
          const kind = sep > 0 ? rest.slice(sep + 1) : '';
          const ts = Date.parse(`${hour}:00:00Z`);
          if (Number.isFinite(ts) && ts < cutoff24h - 48 * 3600e3) {
            staleHourKeys.push(key);
            continue;
          }
          if (hour && Number.isFinite(ts) && ts >= cutoff24h && (kind === 'open' || kind === 'run' || kind === 'download')) {
            const row = hourMap.get(hour) ?? { hour, opens: 0, runs: 0, downloads: 0 };
            if (kind === 'open') row.opens = Number(n) || 0;
            if (kind === 'run') row.runs = Number(n) || 0;
            if (kind === 'download') row.downloads = Number(n) || 0;
            hourMap.set(hour, row);
          }
          continue;
        }
        if (key.startsWith('dlitem_meta:')) {
          itemMeta.set(key.slice('dlitem_meta:'.length), n && typeof n === 'object' ? n : {});
          continue;
        }
        if (key.startsWith('dlitem:')) {
          itemCounts.set(key.slice('dlitem:'.length), Number(n) || 0);
          continue;
        }
        const [kind, id] = key.split(/:(.+)/);
        if (kind === 'open' && TOOL_IDS.has(id)) opens[id] = n;
        if (kind === 'run' && TOOL_IDS.has(id)) runs[id] = n;
        if (kind === 'download' && TOOL_IDS.has(id)) downloads[id] = n;
      }
      if (staleHourKeys.length) this.storage.delete(staleHourKeys).catch(() => {});
      const itemDownloads = {};
      for (const [id, count] of itemCounts) {
        if (!count) continue;
        const meta = itemMeta.get(id) ?? {};
        itemDownloads[id] = {
          count,
          name: meta.name || id,
          category: meta.category || 'Asset',
          lastAt: meta.lastAt || null,
        };
      }
      const byDay = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-90);
      const byHour = [...hourMap.values()].sort((a, b) => a.hour.localeCompare(b.hour));
      const last24h = byHour.length
        ? {
            opens: byHour.reduce((s, r) => s + r.opens, 0),
            runs: byHour.reduce((s, r) => s + r.runs, 0),
            downloads: byHour.reduce((s, r) => s + r.downloads, 0),
            hoursCount: byHour.length,
          }
        : null;
      return json({ opens, runs, downloads, itemDownloads, byDay, byHour, last24h, since: all.get('since') ?? null });
    }
    return json({ error: 'Not found' }, 404);
  }
}

async function validWebhookSignature(rawBody, signature, secret) {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody)));
  const expected = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (signature.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
  return mismatch === 0;
}

/** Store only order ID, product, amount, currency and date; never customer details. */
async function handleSalesWebhook(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.LEMONSQUEEZY_WEBHOOK_SECRET || !env.TRIALS) return json({ error: 'Sales webhook is not configured' }, 503);
  const rawBody = await request.text();
  if (!await validWebhookSignature(rawBody, request.headers.get('X-Signature'), env.LEMONSQUEEZY_WEBHOOK_SECRET)) return json({ error: 'Invalid signature' }, 401);
  const payload = JSON.parse(rawBody);
  const event = payload.meta?.event_name ?? request.headers.get('X-Event-Name');
  // Cloud API subscriptions (license key = API key) are handled separately from site sales.
  const api = await handleApiBillingEvent(env, event, payload);
  if (api.handled) return json({ ok: true, api: api.action });
  if (event !== 'order_created') return json({ ok: true, ignored: true });
  const order = payload.data;
  const attributes = order?.attributes ?? {};
  const orderProductId = Number(attributes.first_order_item?.product_id);
  const isKnownProduct = orderProductId === LICENSE_PRODUCT_ID || orderProductId === SINGLE_TOOL_PRODUCT_ID || isApiProduct(env, orderProductId);
  if (!isKnownProduct || attributes.test_mode || attributes.status !== 'paid') return json({ ok: true, ignored: true });
  const totalCents = Math.round(Number(attributes.total)); // Lemon Squeezy sends totals in the smallest unit already (pence)
  const currency = String(attributes.currency ?? '').toUpperCase();
  if (!order?.id || !Number.isFinite(totalCents) || totalCents < 0 || !/^[A-Z]{3}$/.test(currency)) return json({ error: 'Invalid order data' }, 400);
  const sale = { productId: orderProductId, cents: totalCents, currency, createdAt: attributes.created_at ?? new Date().toISOString() };
  await env.TRIALS.put(`${SITE_SALE_PREFIX}${order.id}`, JSON.stringify(sale), { metadata: sale });
  return json({ ok: true });
}

/** Owner-only trial counts: total, today, last 7 / 30 days and a per-day series. */
async function handleStats(request, env) {
  if (!env.STATS_KEY) return json({ error: 'Not found' }, 404); // disabled until the secret is set
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!(await timingSafeEqual(request.headers.get('Authorization') || '', `Bearer ${env.STATS_KEY}`))) {
    return json({ error: 'Unauthorized' }, 401);
  }
  if (!env.TRIALS) return json({ ok: true, total: 0, days: [] });

  const now = Date.now();
  const starts = [];
  let unknown = 0;
  let backfill = BACKFILL_PER_CALL;
  let cursor;
  do {
    const page = await env.TRIALS.list({ prefix: trialPrefix(env), cursor });
    for (const { name, metadata } of page.keys) {
      let startedAt = Number(metadata?.startedAt) || null;
      if (!startedAt && backfill > 0) {
        backfill--;
        startedAt = Number(await env.TRIALS.get(name)) || null;
        if (startedAt) await env.TRIALS.put(name, String(startedAt), { metadata: { startedAt } });
      }
      if (startedAt) starts.push(startedAt);
      else unknown++;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);

  const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
  const byDay = new Map();
  for (const s of starts) byDay.set(dayOf(s), (byDay.get(dayOf(s)) ?? 0) + 1);
  // Since 26 Dec 2026 new visitors are only a total per day; the records above are from before.
  const visits = env.USAGE ? await (await usageStub(env).fetch('https://usage/visits')).json() : {};
  let visitTotal = 0;
  for (const [date, n] of Object.entries(visits)) {
    byDay.set(date, (byDay.get(date) ?? 0) + n);
    visitTotal += n;
  }
  const days = Array.from({ length: 30 }, (_, i) => dayOf(now - (29 - i) * DAY_MS)).map((date) => ({ date, trials: byDay.get(date) ?? 0 }));
  const since = (ms) => starts.filter((s) => s >= now - ms).length
    + Object.entries(visits).reduce((sum, [date, n]) => sum + (date > dayOf(now - ms) ? n : 0), 0);
  const sales = new Map();
  let saleCount = 0;
  let saleCursor;
  do {
    const page = await env.TRIALS.list({ prefix: SITE_SALE_PREFIX, cursor: saleCursor });
    for (const { name } of page.keys) {
      const sale = await env.TRIALS.get(name, 'json');
      if (sale?.source !== 'stripe' && sale?.productId !== LICENSE_PRODUCT_ID && sale?.productId !== SINGLE_TOOL_PRODUCT_ID && !isApiProduct(env, sale?.productId)) continue;
      saleCount++;
      sales.set(sale.currency, (sales.get(sale.currency) ?? 0) + Number(sale.cents ?? 0));
    }
    saleCursor = page.list_complete ? null : page.cursor;
  } while (saleCursor);
  return json({
    ok: true,
    total: starts.length + unknown + visitTotal,
    today: byDay.get(dayOf(now)) ?? 0,
    last7: since(7 * DAY_MS),
    last30: since(30 * DAY_MS),
    active: since(4 * DAY_MS), // trials still running (4-day trial)
    days,
    undated: unknown,
    journey: await readSteps(env, 30),
    sales: { count: saleCount, amounts: [...sales].map(([currency, cents]) => ({ currency, cents })) },
    now,
  });
}

async function handleToolBinding(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const body = await request.json().catch(() => ({}));
  const rawKey = String(body?.key ?? '').trim().toLowerCase();
  const toolId = body?.toolId;
  if (!rawKey || rawKey.length > 256) return json({ error: 'Missing key' }, 400);
  if (!env.TRIALS) return json({ ok: true, toolId: toolId ?? null });
  // Stripe single-tool keys carry their tool from checkout (stripe.js).
  const ours = await env.TRIALS.get(`lic:${await sha256Hex2(rawKey.toUpperCase())}`, 'json');
  if (ours?.tool) return json({ ok: true, toolId: ours.tool });

  const kvKey = `bound-tool:${await hashKey(rawKey, env.TRIAL_SALT || 'assetbench-binding')}`;
  const existing = await env.TRIALS.get(kvKey);
  if (existing) {
    return json({ ok: true, toolId: existing });
  }
  if (toolId && TOOL_IDS.has(toolId)) {
    await env.TRIALS.put(kvKey, toolId);
    return json({ ok: true, toolId });
  }
  return json({ ok: true, toolId: null });
}

/**
 * Owner unlock: the site owner types their admin passcode (prefix "ab-admin-") into the normal licence box and this
 * checks it against the ADMIN_UNLOCK_KEY secret (set with `npx wrangler secret put ADMIN_UNLOCK_KEY`; never in the
 * site code). Wrong guesses are capped at 10 per IP per hour. Lemon Squeezy won't let an owner buy from their own store.
 */
const ADMIN_FAIL_LIMIT = 10;
async function handleAdminUnlock(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.ADMIN_UNLOCK_KEY) return json({ ok: false }, 403);
  const body = await request.json().catch(() => ({}));
  const code = String(body?.code ?? '').trim();
  if (!code || code.length > 256) return json({ ok: false }, 400);

  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const failKey = `admin-fail:${await hashKey(ip, env.TRIAL_SALT || 'assetbench-admin')}`;
  const fails = env.TRIALS ? Number(await env.TRIALS.get(failKey)) || 0 : 0;
  if (fails >= ADMIN_FAIL_LIMIT) return json({ ok: false, error: 'Too many attempts. Try again in an hour.' }, 429);

  if (await timingSafeEqual(code, env.ADMIN_UNLOCK_KEY)) return json({ ok: true });
  if (env.TRIALS) await env.TRIALS.put(failKey, String(fails + 1), { expirationTtl: 3600 });
  return json({ ok: false }, 403);
}

const BANNER_PREFIX = 'banner:';
const BANNER_ACTIVE_KEY = 'banner_active:current';

function sanitizeBannerUrl(raw) {
  const s = String(raw ?? '').trim().slice(0, 1024);
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return s;
  } catch { /* reject malformed or dangerous schemes like javascript: */ }
  return '';
}

async function isBannerAuthorized(request, env) {
  const secret = env.BANNER_SECRET || env.API_ADMIN_KEY || env.STATS_KEY;
  if (!secret) return true; // Simple route: open in local dev/test unless an admin secret is configured
  const authHeader = request.headers.get('Authorization');
  if (authHeader && ((await timingSafeEqual(authHeader, `Bearer ${secret}`)) || (await timingSafeEqual(authHeader, secret)))) {
    return true;
  }
  const keyHeader = request.headers.get('x-api-key') || request.headers.get('x-banner-key');
  if (keyHeader && (await timingSafeEqual(keyHeader, secret))) return true;
  // SEC-06: query-string ?key= removed so admin secrets never leak into logs or browser history.
  return false;
}

function detectMediaType(url) {
  if (!url) return 'image';
  const clean = url.toLowerCase().split('?')[0];
  if (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.m4v') ||
    url.includes('youtube.com') ||
    url.includes('youtu.be') ||
    url.includes('vimeo.com')
  ) {
    return 'video';
  }
  return 'image';
}

// Banner pictures and videos sent as files (the Game's social agent posts local files), kept in KV beside
// the banner: POST /api/banner/media?name=<banner> with the raw bytes and their Content-Type, then use the
// returned mediaUrl in POST /api/banner. GET serves it, with byte ranges so Safari plays videos.
const BANNER_MEDIA_PREFIX = 'banner_media:';
const BANNER_MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']);
const BANNER_MEDIA_MAX = 24 * 1024 * 1024; // KV values top out at 25 MiB

async function handleBannerMedia(request, env, url, ctx) {
  const name = String(url.searchParams.get('name') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 80);
  if (!name) return json({ error: 'Missing banner name' }, 400);
  if (!env.TRIALS) return json({ error: 'KV unavailable' }, 503);

  // Public alias /banner-media is read-only (uploads stay strictly on POST /api/banner/media)
  if (request.method === 'POST' && url.pathname === '/api/banner/media') {
    if (!(await isBannerAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    const type = String(request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!BANNER_MEDIA_TYPES.has(type)) return json({ error: `Unsupported type '${type}' (JPEG, PNG, WebP, GIF, MP4 or WebM)` }, 415);
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return json({ error: 'Empty file' }, 400);
    if (bytes.byteLength > BANNER_MEDIA_MAX) return json({ error: 'File over 24 MB' }, 413);
    const version = Date.now();
    await env.TRIALS.put(`${BANNER_MEDIA_PREFIX}${name}`, bytes, { metadata: { type, version } });
    return json({
      ok: true,
      mediaUrl: `/banner-media?name=${encodeURIComponent(name)}&v=${version}`,
      mediaType: type.startsWith('video/') ? 'video' : 'image',
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Method not allowed' }, 405);

  const rangeHeader = request.headers.get('Range') || '';
  const edgeCache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheKey = edgeCache && request.method === 'GET' && !rangeHeader
    ? new Request(`${url.origin}/banner-media?name=${encodeURIComponent(name)}${url.searchParams.has('v') ? `&v=${encodeURIComponent(url.searchParams.get('v'))}` : ''}`, { method: 'GET' })
    : null;
  if (cacheKey) {
    const cached = await edgeCache.match(cacheKey).catch(() => null);
    if (cached) return cached;
  }

  const { value, metadata } = await env.TRIALS.getWithMetadata(`${BANNER_MEDIA_PREFIX}${name}`, 'arrayBuffer');
  if (!value) return json({ error: 'Not found' }, 404);
  const size = value.byteLength;
  const headers = {
    'Content-Type': metadata?.type || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    // Each upload gets a new ?v=, so a given address never changes.
    'Cache-Control': url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(request.method === 'HEAD' ? null : value.slice(start, end + 1), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }
  const res = new Response(request.method === 'HEAD' ? null : value, { headers: { ...headers, 'Content-Length': String(size) } });
  if (cacheKey && ctx?.waitUntil) {
    ctx.waitUntil(edgeCache.put(cacheKey, res.clone()).catch(() => {}));
  }
  return res;
}

const HOME_SLOT_SPEC = {
  card: { width: 1180, height: 200 },
  media: { width: 1280, height: 720, aspect: '16:9', minAspect: 1.5, maxAspect: 2.0 },
  fullCard: { width: 2360, height: 400, aspect: '5.9:1' },
  safeCopy: { maxTitleChars: 65, maxTextChars: 140 },
};

const TOOL_SLOT_SPEC = {
  card: { width: 1132, height: 126 },
  media: { width: 1280, height: 720, aspect: '16:9', minAspect: 1.5, maxAspect: 2.0 },
  fullCard: { width: 2264, height: 252, aspect: '9:1' },
  safeCopy: { maxTitleChars: 55, maxTextChars: 100 },
};

const VAULT_SLOT_SPEC = {
  card: { width: 1132, height: 200 },
  media: { width: 1280, height: 720, aspect: '16:9', minAspect: 1.5, maxAspect: 2.0 },
  fullCard: { width: 2264, height: 400, aspect: '5.66:1' },
  safeCopy: { maxTitleChars: 65, maxTextChars: 140 },
};

/**
 * GET /api/banner/slots - every advert card's reference name, as a shortlist for other programs: the homepage's
 * (advert, advert-2... one every 3 rows of tools, pages/home/HomePage.js) and one per tool page (ad-<tool id>,
 * app/routes.js), each with what's in it now plus exact boundary specs for Showrunner. Public, like GET /api/banner.
 */
async function bannerSlots(env) {
  const home = [];
  // The same banners the homepage draws (shared/config/homeLayout.js): one every 6 tools, at a row end, sections by category.
  const groups = homeSections(getOrderedTools());
  home.push({ name: 'advert-row-3', page: '/', where: 'homepage, after 3rd tool row', spec: HOME_SLOT_SPEC });
  for (const [k, p] of advertPlaces(groups.map((g) => g.tools.length)).entries()) {
    home.push({ name: advertName(k), page: '/', where: `homepage, after ${p.afterTools} tools (${groups[p.group].category.label})`, spec: HOME_SLOT_SPEC });
  }
  const tools = TOOLS.filter((t) => t.route).map((t) => ({ name: `ad-${t.id}`, page: t.route, where: `under ${t.name}`, spec: TOOL_SLOT_SPEC }));
  // Other pages' slots ride in `tools` too, so Showrunner (which reads home + tools) books them with no change on its side.
  tools.push(
    { name: 'ad-games', page: '/games', where: 'Games Showcase, under the Game Chooser', spec: VAULT_SLOT_SPEC },
    { name: 'ad-vault', page: '/vault', where: 'Vault, between the gallery and merch', spec: VAULT_SLOT_SPEC },
    { name: 'ad-vault-2', page: '/vault', where: 'Vault, after the libraries', spec: VAULT_SLOT_SPEC },
  );
  const filled = async (slot) => ({ ...slot, filled: !!(env.TRIALS && (await env.TRIALS.get(`${BANNER_PREFIX}${slot.name}`))) });
  return {
    ok: true,
    update: `POST /api/banner (Authorization: Bearer <API_ADMIN_KEY>) { name, active: false, text, title?, badge?, style?, mediaUrl?, mediaType?, mediaWidth?, mediaHeight?, linkUrl?, linkText? }`,
    home: await Promise.all(home.map(filled)),
    tools: await Promise.all(tools.map(filled)),
  };
}

function purgeBannerFeedCache(url, ctx) {
  if (typeof caches === 'undefined' || !caches.default) return;
  const key = new Request(`${url.origin}/banners-feed.json`, { method: 'GET' });
  const p = caches.default.delete(key).catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(p);
}

async function handleBanner(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (pathname === '/api/banner/slots' && request.method === 'GET') return json(await bannerSlots(env));

  if ((pathname === '/api/banner/media' || pathname === '/banner-media') && request.method !== 'OPTIONS') {
    return handleBannerMedia(request, env, url, ctx);
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, x-banner-key',
      },
    });
  }

  // GET /api/banners or /banners-feed.json — list all stored named banners (edge-cached for 60s)
  if ((pathname === '/api/banners' || pathname === '/banners-feed.json') && request.method === 'GET') {
    const edgeCache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
    const feedCacheKey = edgeCache && pathname === '/banners-feed.json'
      ? new Request(`${url.origin}/banners-feed.json`, { method: 'GET' })
      : null;
    if (feedCacheKey) {
      const cached = await edgeCache.match(feedCacheKey).catch(() => null);
      if (cached) return cached;
    }
    if (!env.TRIALS) return json({ ok: true, active: null, count: 0, banners: [] });
    const activeName = (await env.TRIALS.get(BANNER_ACTIVE_KEY)) || null;
    const list = await env.TRIALS.list({ prefix: BANNER_PREFIX });
    const banners = [];
    for (const key of list.keys) {
      const data = await env.TRIALS.get(key.name, 'json');
      if (data) banners.push(data);
    }
    const res = new Response(JSON.stringify({ ok: true, active: activeName, count: banners.length, banners }), {
      status: 200,
      headers: {
        ...JSON_HEADERS,
        'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
      },
    });
    if (feedCacheKey && ctx?.waitUntil) {
      ctx.waitUntil(edgeCache.put(feedCacheKey, res.clone()).catch(() => {}));
    }
    return res;
  }

  // POST /api/banner/active — switch active banner by name
  if (pathname === '/api/banner/active' && request.method === 'POST') {
    if (!(await isBannerAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    if (!env.TRIALS) return json({ error: 'KV unavailable' }, 503);
    const body = await request.json().catch(() => ({}));
    const targetName = String(body?.name ?? '').trim().toLowerCase();
    if (!targetName) return json({ error: 'Missing banner name' }, 400);

    const exists = await env.TRIALS.get(`${BANNER_PREFIX}${targetName}`);
    if (!exists) return json({ error: `Banner '${targetName}' not found` }, 404);

    await env.TRIALS.put(BANNER_ACTIVE_KEY, targetName);
    purgeBannerFeedCache(url, ctx);
    return json({ ok: true, message: `Active banner switched to '${targetName}'`, active: targetName });
  }

  // DELETE /api/banner — delete a named banner
  if (pathname === '/api/banner' && request.method === 'DELETE') {
    if (!(await isBannerAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    if (!env.TRIALS) return json({ error: 'KV unavailable' }, 503);
    const body = await request.json().catch(() => ({}));
    const targetName = String(url.searchParams.get('name') || body?.name || '').trim().toLowerCase();
    if (!targetName) return json({ error: 'Missing banner name' }, 400);

    await env.TRIALS.delete(`${BANNER_PREFIX}${targetName}`);
    const active = await env.TRIALS.get(BANNER_ACTIVE_KEY);
    if (active === targetName) {
      await env.TRIALS.delete(BANNER_ACTIVE_KEY);
    }
    purgeBannerFeedCache(url, ctx);
    return json({ ok: true, message: `Banner '${targetName}' deleted`, deleted: targetName });
  }

  // GET /api/banner — retrieve active banner (or specific banner by ?name=...)
  if (request.method === 'GET') {
    if (!env.TRIALS) return json({ ok: true, active: null, banner: null });
    const requested = url.searchParams.get('name');
    const activeName = (await env.TRIALS.get(BANNER_ACTIVE_KEY)) || null;
    const targetName = requested ? requested.trim().toLowerCase() : activeName;

    if (!targetName) return json({ ok: true, active: null, banner: null });
    const banner = await env.TRIALS.get(`${BANNER_PREFIX}${targetName}`, 'json');
    return json({ ok: true, active: activeName, banner: banner || null });
  }

  // POST /api/banner — create or update a banner post
  if (request.method === 'POST') {
    if (!(await isBannerAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    if (!env.TRIALS) return json({ error: 'KV unavailable' }, 503);
    const body = await request.json().catch(() => ({}));

    const rawName = String(body?.name ?? body?.id ?? 'featured').trim().toLowerCase();
    const cleanName = rawName.replace(/[^a-z0-9_-]/g, '-').slice(0, 80) || 'featured';

    const mediaUrl = sanitizeBannerUrl(body?.mediaUrl || body?.videoUrl || body?.imageUrl || '');
    const mediaType = body?.mediaType === 'video' || body?.mediaType === 'image'
      ? body.mediaType
      : detectMediaType(mediaUrl);

    const VALID_STYLES = new Set([
      'classic',
      'full-card',
      'full-card-fit',
      'full-card-btn',
      'full-card-plus',
      'neon-cyber',
      'cinema-backdrop',
      'spotlight-right',
      'terminal-dev',
      'royal-gold',
      'versus-split',
      'glass-pill',
      'jumbo-left',
      'jumbo-right',
      'panoramic-bleed',
      'center-stage',
      'center-cinema',
      'center-neon',
    ]);
    const normalizeBannerItem = (src) => {
      const mUrl = sanitizeBannerUrl(src?.mediaUrl || src?.videoUrl || src?.imageUrl || '');
      const mType = src?.mediaType === 'video' || src?.mediaType === 'image'
        ? src.mediaType
        : detectMediaType(mUrl);
      const rStyle = String(src?.style || src?.template || 'classic').trim().toLowerCase();
      const mW = Number(src?.mediaWidth) > 0 ? Math.round(Number(src.mediaWidth)) : null;
      const mH = Number(src?.mediaHeight) > 0 ? Math.round(Number(src.mediaHeight)) : null;
      let resStyle = VALID_STYLES.has(rStyle) ? rStyle : 'classic';
      if (resStyle === 'full-card' && mW && mH && (mW / mH) < 3.0) {
        resStyle = 'full-card-fit';
      }
      return {
        title: String(src?.title ?? '').trim().slice(0, 200),
        text: String(src?.text || src?.description || '').trim().slice(0, 1000),
        badge: String(src?.badge ?? '').trim().slice(0, 40),
        style: resStyle,
        mediaUrl: mUrl,
        mediaType: mType,
        ...(mW && mH ? { mediaWidth: mW, mediaHeight: mH } : {}),
        linkUrl: sanitizeBannerUrl(src?.linkUrl || src?.url || ''),
        linkText: String(src?.linkText || src?.ctaText || 'Learn More →').trim().slice(0, 80),
        ...(src?.kind ? { kind: String(src.kind).slice(0, 24) } : {}),
      };
    };

    if (Array.isArray(body?.banners) && body.banners.length) {
      const saved = [];
      for (const entry of body.banners.slice(0, 80)) {
        const eRaw = String(entry?.name ?? entry?.id ?? '').trim().toLowerCase();
        const eName = eRaw.replace(/[^a-z0-9_-]/g, '-').slice(0, 80);
        if (!eName) continue;
        const eItems = Array.isArray(entry?.items)
          ? entry.items.slice(0, 5).map(normalizeBannerItem).filter((it) => it.text || it.mediaUrl)
          : [];
        const ePrimary = eItems.length ? eItems[0] : normalizeBannerItem(entry);
        const eRec = {
          name: eName,
          ...ePrimary,
          ...(eItems.length ? { items: eItems } : {}),
          updatedAt: Date.now(),
        };
        await env.TRIALS.put(`${BANNER_PREFIX}${eName}`, JSON.stringify(eRec));
        saved.push({ name: eName, count: eItems.length || 1 });
      }
      purgeBannerFeedCache(url, ctx);
      return json({ ok: true, count: saved.length, saved });
    }

    const rawItems = Array.isArray(body?.items)
      ? body.items.slice(0, 5).map(normalizeBannerItem).filter((it) => it.text || it.mediaUrl)
      : [];
    const primary = rawItems.length ? rawItems[0] : normalizeBannerItem(body);
    const record = {
      name: cleanName,
      ...primary,
      ...(rawItems.length ? { items: rawItems } : {}),
      updatedAt: Date.now(),
    };

    await env.TRIALS.put(`${BANNER_PREFIX}${cleanName}`, JSON.stringify(record));

    // Make active if requested or if no active banner currently exists
    const makeActive = body?.active !== false;
    const currentActive = await env.TRIALS.get(BANNER_ACTIVE_KEY);
    if (makeActive || !currentActive) {
      await env.TRIALS.put(BANNER_ACTIVE_KEY, cleanName);
    }

    purgeBannerFeedCache(url, ctx);
    return json({
      ok: true,
      message: `Banner '${cleanName}' saved successfully`,
      active: makeActive || !currentActive,
      banner: record,
    });
  }

  return json({ error: 'Method not allowed' }, 405);
}

async function verifyTurnstileIfConfigured(request, env, token) {
  if (!env?.TURNSTILE_SECRET_KEY) return true;
  const t = String(token || request.headers.get('CF-Turnstile-Token') || '').trim();
  if (!t) return false;
  try {
    const fd = new FormData();
    fd.append('secret', env.TURNSTILE_SECRET_KEY);
    fd.append('response', t);
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) fd.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
    const data = await r.json().catch(() => null);
    return Boolean(data?.success);
  } catch {
    return false;
  }
}

async function handleIllustrationEnquiry(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: JSON_HEADERS,
    });
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const body = await request.json().catch(() => ({}));
  if (!(await verifyTurnstileIfConfigured(request, env, body?.turnstileToken || body?.['cf-turnstile-response']))) {
    return json({ error: 'Verification failed. Please retry.' }, 403);
  }
  const name = String(body?.name ?? '').trim().slice(0, 200);
  const email = String(body?.email ?? '').trim().slice(0, 254);
  const projectType = String(body?.projectType ?? '').trim().slice(0, 120);
  const budget = String(body?.budget ?? '').trim().slice(0, 120);
  const description = String(body?.description ?? '').trim().slice(0, 5000);

  if (!name || !email || !description) {
    return json({ error: 'Missing required fields (name, email, description)' }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Invalid email address' }, 400);
  }

  const rawIp = request.headers.get('CF-Connecting-IP') || '';
  const ipHash = rawIp ? (await hashIp(rawIp, env.TRIAL_SALT || 'assetbench-enquiry')).slice(0, 24) : 'unknown';
  const record = {
    name,
    email,
    projectType,
    budget,
    description,
    source: String(body?.source ?? 'illustration.assetbench.co.uk').slice(0, 120),
    ipHash,
    submittedAt: new Date().toISOString(),
  };

  if (env.TRIALS) {
    const suffix = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
    const key = `illustration-enquiry:${Date.now()}-${suffix}`;
    await env.TRIALS.put(key, JSON.stringify(record), { metadata: { name, email, projectType, budget, submittedAt: record.submittedAt }, expirationTtl: 365 * 86400 });
  }

  return json({
    ok: true,
    message: 'Thank you! Your project enquiry has been received. I will be in touch shortly.',
    enquiry: { name, projectType, budget },
  });
}

/**
 * Email list (homepage free-model download). POST {email, source} saves one
 * record per address in KV (subscriber:<email>); signing up again only
 * refreshes it. GET with the STATS_KEY bearer exports the list as CSV.
 */
const SUBSCRIBER_PREFIX = 'subscriber:';
async function handleSubscribe(request, env) {
  if (request.method === 'GET') {
    if (!env.STATS_KEY) return json({ error: 'Not found' }, 404);
    if (!(await timingSafeEqual(request.headers.get('Authorization') || '', `Bearer ${env.STATS_KEY}`))) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const rows = [['email', 'source', 'subscribed_at']];
    let cursor;
    do {
      const page = env.TRIALS ? await env.TRIALS.list({ prefix: SUBSCRIBER_PREFIX, cursor }) : { keys: [], list_complete: true };
      for (const { name, metadata } of page.keys) rows.push([name.slice(SUBSCRIBER_PREFIX.length), metadata?.source || '', metadata?.at || '']);
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const body = await request.json().catch(() => ({}));
  if (!(await verifyTurnstileIfConfigured(request, env, body?.turnstileToken || body?.['cf-turnstile-response']))) {
    return json({ error: 'Verification failed. Please retry.' }, 403);
  }
  const email = String(body?.email ?? '').trim().toLowerCase().slice(0, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Invalid email address' }, 400);
  const record = { email, source: String(body?.source ?? 'site').slice(0, 60), at: new Date().toISOString() };
  if (env.TRIALS) await env.TRIALS.put(`${SUBSCRIBER_PREFIX}${email}`, JSON.stringify(record), { metadata: { source: record.source, at: record.at } });
  return json({ ok: true });
}

// Static files get their security headers from public/_headers, which does not
// cover responses made here, so the API sets the ones that apply to it.
const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

// INF-01: Nightly backup of critical KV records (licences, API keys, sales, subscribers, newsroom, games) to private R2.
const BACKUP_PREFIXES = ['basket-order:', 'lic:', 'licsub:', 'licpi:', 'liccus:', 'licsession:', 'apikey:', 'apiuse:', 'site-sale:', 'subscriber:', 'newsroom:', 'games:'];
const BACKUP_RETENTION_DAYS = 30;

export async function backupCriticalKv(env, now = new Date()) {
  const bucket = env?.BACKUPS || env?.PACKS;
  if (!env?.TRIALS || !bucket) return { ok: false, reason: 'missing_binding' };
  const dateStr = now.toISOString().slice(0, 10);
  const entries = {};
  let totalKeys = 0;
  for (const prefix of BACKUP_PREFIXES) {
    const group = [];
    let cursor;
    do {
      const page = await env.TRIALS.list({ prefix, cursor });
      for (const { name, metadata } of page.keys) {
        const value = await env.TRIALS.get(name);
        group.push({ name, value, metadata: metadata ?? null });
        totalKeys += 1;
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    entries[prefix] = group;
  }
  const key = `backups/kv-${dateStr}.json`;
  const payload = JSON.stringify({
    version: 1,
    createdAt: now.toISOString(),
    totalKeys,
    prefixes: BACKUP_PREFIXES,
    entries,
  });
  await bucket.put(key, payload, { httpMetadata: { contentType: 'application/json; charset=utf-8' } });

  // Prune snapshots older than BACKUP_RETENTION_DAYS
  const cutoffDate = new Date(now.getTime() - BACKUP_RETENTION_DAYS * DAY_MS).toISOString().slice(0, 10);
  let pruned = 0;
  if (typeof bucket.list === 'function' && typeof bucket.delete === 'function') {
    let r2Cursor;
    do {
      const listed = await bucket.list({ prefix: 'backups/kv-', cursor: r2Cursor });
      for (const obj of listed.objects ?? []) {
        const m = /^backups\/kv-(\d{4}-\d{2}-\d{2})\.json$/.exec(obj.key);
        if (m && m[1] < cutoffDate) {
          await bucket.delete(obj.key).catch(() => {});
          pruned += 1;
        }
      }
      r2Cursor = listed.truncated ? listed.cursor : undefined;
    } while (r2Cursor);
  }
  return { ok: true, key, totalKeys, pruned };
}

export default {
  async fetch(request, env, ctx) {
    const res = await route(request, env, ctx);
    const secured = new Response(res.body, res);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (!secured.headers.has(name)) secured.headers.set(name, value);
    }
    return secured;
  },
  async scheduled(event, env, ctx) {
    // the five-minute run only moves the Character Factory on; everything else stays daily
    if (event?.cron === '*/5 * * * *') {
      const step = advanceFactoryJobs(env).catch((err) => console.error('[factory] failed:', err));
      if (ctx?.waitUntil) ctx.waitUntil(step);
      else await step;
      return;
    }
    const run = Promise.all([
      backupCriticalKv(env).catch((err) => console.error('[backup] failed:', err)),
      cleanUpAuth(env).catch((err) => console.error('[accounts] clean-up failed:', err)),
      cleanUpFactory(env).catch((err) => console.error('[factory] clean-up failed:', err)),
      cleanUpExports(env).catch((err) => console.error('[exports] clean-up failed:', err)),
      sendReminders(env, syncSubscription).catch((err) => console.error('[plans] reminders failed:', err)),
      cleanUpUnusedAccounts(env).catch((err) => console.error('[accounts] unused accounts failed:', err)),
      cleanUpEnquiries(env).catch((err) => console.error('[enquiries] clean-up failed:', err)),
    ]);
    if (ctx?.waitUntil) ctx.waitUntil(run);
    else await run;
  },
};

async function route(request, env, ctx) {
  const { pathname } = new URL(request.url);
  // /go/tripo: our own short link to the Tripo affiliate link, counted here (tripo_go) whatever the visitor's blocker
  // does next. Compare it with Impact's click count to see how many are lost (services/TripoLinks.js).
  // 💳 Stripe (16 Nov 2026, replaces Lemon Squeezy): /checkout sends the buyer to Stripe; keys are ours (stripe.js).
  if (pathname === '/checkout') return checkoutRoute(request, env, TOOL_IDS);
  if (pathname === '/api/seller') return sellerDetails(env);
  if (pathname === '/api/checkout/result') return handleCheckoutResult(request, env);
  if (pathname === '/api/stripe/webhook') {
    return handleStripeWebhook(request, env, {
      onBasketPaid: deliverBasketOrder,
      isPackLink: (session) => (session.payment_link?.id ?? session.payment_link) === PACK_LINK_ID,
      onPackPaid: deliverPackOrder,
      onShopRefund: markShopRefund,
      onShopOrderPaid: deliverShopOrder,
      onGameSubmissionPaid: async (e, id, session) => {
        if (!await markGameSubmissionPaid(e, id, session)) throw new Error(`Paid game ${id} was not found`);
      },
      onPipelinePassPaid,
      onFactoryPaid,
    });
  }
  if (pathname.startsWith('/api/auth/')) return handleAuth(request, env);
  if (pathname === '/api/factory' || pathname.startsWith('/api/factory/')) return handleFactory(request, env);
  if (pathname === '/api/exports' || pathname.startsWith('/api/exports/')) return handleExports(request, env);
  if (pathname === '/api/account' || pathname.startsWith('/api/account/')) return handleAccount(request, env);
  if (pathname === '/api/licence/resend') return handleResendKeys(request, env, { orderLink: async (e, s) => await basketOrderLink(e, s) ?? await packOrderLink(e, s) ?? await shopOrderLink(e, s) });
  { const m = pathname.match(/^\/api\/licenses\/(activate|validate|deactivate|spend)$/); if (m) return handleLicenses(request, env, m[1]); }
  if (pathname === '/go/tripo') {
    ctx.waitUntil(bump(env, 'tripo_go'));
    return new Response(null, { status: 302, headers: { Location: TRIPO_URL, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  }
  // Cheap AI (worker/api/ai.js): fix plan, plain-English tool search, ColouringStudio, and free pipeline AI addons
  if ((pathname.startsWith('/api/ai/') || pathname === '/api/ai-segment') && request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' } });
  }
  // Auto-rig through Meshy for the AI Game-Ready Optimiser (worker/api/autorig.js): key is the MESHY_API_KEY secret
  if (pathname === '/api/ai/autorig') {
    if (request.method === 'GET') return autorigInfo(request, env);
    if (request.method === 'POST') return autorigStart(request, env);
  }
  // AI name & real-world size for models dropped into the Asset Arranger (worker/api/assetIdentify.js)
  if (pathname === '/api/ai/asset-identify' && request.method === 'POST') return assetIdentify(request, env);
  // the £2 premium pipeline run: Stripe Checkout, the pass it pays for, and the page Stripe returns to
  if (pathname === '/api/ai/autorig/checkout' && request.method === 'POST') return pipelineCheckout(request, env);
  if (pathname === '/api/ai/autorig/paid' && request.method === 'GET') return pipelinePaidPage(request);
  { const m = pathname.match(/^\/api\/ai\/autorig\/pass\/(pp_[0-9a-f]{32})\/refund$/); if (m && request.method === 'POST') return refundPass(request, env, m[1]); }
  { const m = pathname.match(/^\/api\/ai\/autorig\/pass\/(pp_[0-9a-f]{32})$/); if (m && request.method === 'GET') return pipelinePass(request, env, m[1]); }
  { const m = pathname.match(/^\/api\/ai\/autorig\/([0-9a-f-]{36})(?:\/file\/([a-z_]{1,32}))?$/i); if (m && request.method === 'GET') return m[2] ? autorigFile(request, env, m[1], m[2]) : autorigStatus(request, env, m[1]); }
  if (pathname === '/api/ai-segment' && request.method === 'POST') return aiSegment(request, env);
  if (pathname === '/api/ai/fixplan' && request.method === 'POST') return fixPlan(request, env);
  if (pathname === '/api/ai/optimiser-advice' && request.method === 'POST') return optimiserAdvice(request, env);
  if (pathname === '/api/ai/route' && request.method === 'POST') return routeQuery(request, env);
  if (pathname === '/api/ai/colouring-page' && request.method === 'POST') return colouringPage(request, env);
  if (pathname === '/api/ai/colouring-pipeline' && request.method === 'POST') return colouringPipeline(request, env);
  if (pathname === '/api/ai/pipeline-config' && request.method === 'POST') return pipelineConfig(request, env);
  if (pathname === '/api/ai/pbr-texture' && request.method === 'POST') return pbrTexture(request, env);
  if (pathname === '/api/ai/bone-map' && request.method === 'POST') return boneMap(request, env);
  if (pathname === '/api/ai/icon-generate' && request.method === 'POST') return iconGenerate(request, env);
  if (pathname === '/api/ai/screenshot-copy' && request.method === 'POST') return screenshotCopy(request, env);
  if (pathname === '/api/ai/listing' && request.method === 'POST') return writeListing(request, env);
  if (pathname === '/api/ai/name-parts' && request.method === 'POST') return nameParts(request, env);
  if (pathname === '/api/ai/book-cover' && request.method === 'POST') return bookCover(request, env);
  if (pathname === '/api/ai/chibi-promo' && request.method === 'POST') return chibiPromoArt(request, env);
  if (pathname === '/api/visit') return handleVisit(request, env);
  if (pathname === '/api/trial') return handleOldTrial(request);
  if (pathname === '/api/uses') return handleUses(request, env);
  if (pathname === '/api/usage') return handleUsage(request, env, ctx);
  if (pathname === '/api/tool-binding') return handleToolBinding(request, env);
  if (pathname === '/api/admin-unlock') return handleAdminUnlock(request, env);
  if (pathname === '/api/stats') return handleStats(request, env);
  if (pathname === '/api/sales-webhook') return handleSalesWebhook(request, env);
  if (pathname === '/api/illustration-enquiry') return handleIllustrationEnquiry(request, env);
  if (pathname === '/api/subscribe') return handleSubscribe(request, env);
  if (pathname === '/banner-media' || pathname === '/banners-feed.json' || pathname === '/api/banner' || pathname === '/api/banners' || pathname === '/api/banner/active' || pathname === '/api/banner/media' || pathname === '/api/banner/slots') {
    return handleBanner(request, env, ctx);
  }
  if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) return handleApiV1(request, env, ctx);
  // 🏪 Live Vault listings (worker/vault.js): published by the Vault Keeper, no deploy needed.
  if (pathname.startsWith('/api/basket/')) return handleBasketApi(request, env, new URL(request.url));
  if (pathname.startsWith('/api/shop-orders/')) return handleShopOrdersApi(request, env, new URL(request.url));
  if (pathname.startsWith('/api/desktop/')) return handleDesktopApi(request, env, new URL(request.url));
  if (pathname.startsWith('/api/vault/')) return handleVaultApi(request, env, new URL(request.url));
  if (pathname.startsWith('/api/merch/')) return handleMerchApi(request, env, new URL(request.url));
  if (pathname.startsWith('/api/colouring/')) return handleColouringApi(request, env, new URL(request.url));
  if (pathname.startsWith('/api/lair-inbox/')) return handleLairInboxApi(request, env, new URL(request.url));
  if (pathname === '/api/games' || pathname.startsWith('/api/games/')) return handleGamesApi(request, env, new URL(request.url));
  if (pathname.startsWith('/dl/')) return handleGamesDownload(request, env, new URL(request.url));
  if (pathname === '/games' || pathname.startsWith('/games/')) return serveGames(request, env, new URL(request.url));
  if (pathname === '/api/news' || pathname.startsWith('/api/news/')) return handleNewsApi(request, env, new URL(request.url));
  if (pathname === '/rss.xml' || pathname === '/news/rss.xml') return handleNewsRss(request, env, new URL(request.url));
  if (pathname === '/sitemap.xml') return serveSitemap(request, env);
  if (pathname === '/news' || pathname.startsWith('/news/')) return serveNews(request, env, new URL(request.url));
  if (pathname.startsWith('/free-files/')) return serveFreeFile(request, env, new URL(request.url));
  if (pathname.startsWith('/vault/')) return serveVault(request, env, new URL(request.url));
  if (pathname.startsWith('/shop/')) return serveShop(request, env, new URL(request.url));
  if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
  return env.ASSETS.fetch(request);
}
