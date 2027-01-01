/**
 * Meshy game-ready pipeline for the AI Game-Ready Optimiser.
 * (23 Dec 2026, user: "yes private host, use APIs first, if there", then "add a pipeline just to do all that in
 * meshy via API and how much each".)
 *
 * One job, run step by step on Meshy with the key kept here as a Worker secret (npx wrangler secret put MESHY_API_KEY;
 * locally, MESHY_API_KEY in .dev.vars). The page never sees the key.
 *
 *   1. remake  (optional) Meshy multi-image-to-3D from 3 views the page renders, made in a T-pose: for characters
 *              whose arms are down or folded, which auto-riggers can't separate from the body
 *   2. remesh  (optional; forced over RIG_TRI_LIMIT triangles) quad remesh to a target polycount
 *   3. rig     auto-rig (skeleton + skin weights); comes with a walk and a run
 *   4. anims   (optional) clips from Meshy's animation library on that rig: idle, attack, jump, death, hit…
 *
 * Paid per run (23 Dec 2026, user: "i want this as a paid for addition to cost £2 each to use the premium pipeline"):
 * £2 (PIPELINE_RUN_PENCE in src/shared/config/pricing.js) buys one pass, good for one run with any steps ticked
 * (animations capped at MAX_ANIMS so a run's Meshy cost stays well under the price). The page opens Stripe Checkout in
 * a new tab, so the visitor's model stays loaded, and waits for the pass to be paid. A run that fails before the rig
 * is made gives the pass back for another go. The owner's admin key runs free. Licences include some runs each month
 * (PIPELINE_RUNS_INCLUDED: Full Access 3, Lifetime 2, Team 10); past those, licence holders pay per run like anyone. The job reads Meshy's balance when it
 * starts and ends, so the real Meshy spend is in its status (other jobs at the same time would show in it too).
 *
 *   GET  /api/ai/autorig                 -> { configured, price, costs, labels, slots, maxAnims, owner, balance? (owner),
 *                                            included?: { plan, perMonth, left } (with a licence key) }
 *   POST /api/ai/autorig/checkout        -> { ok, pass, url }      a £2 Stripe Checkout and the pass it pays for
 *   GET  /api/ai/autorig/pass/<pass>     -> { ok, status: 'pending' | 'paid' | 'used' }
 *   GET  /api/ai/autorig/paid            -> the page Stripe returns to ("go back to the optimiser tab")
 *   POST /api/ai/autorig?height=1.8&tris=N&remesh=30000&anims=idle,attack
 *        body: the model as GLB bytes, or JSON { images: [front, side, back data URLs] } to remake it first
 *        Authorization: Bearer <pass>, a licence key with included runs left, or the owner's admin key -> { ok, id, steps }
 *   GET  /api/ai/autorig/<id>            -> { ok, status, steps: [{ id, label, status, progress, cost }], files, spent }
 *   GET  /api/ai/autorig/<id>/file/<name> -> a finished GLB (rigged, walking, running, or an animation slot), proxied
 *
 * Meshy calls as proven in Habitat (server/characterFactory.js): image-to-3D with pose_mode, /v1/remesh,
 * /v1/rigging (input_task_id or model_url, height_meters), /v1/animations (rig_task_id, action_id), the animation
 * library at whichever route answers, and its slot-picking rules (plain, forward walk/run clips only).
 */
import { verifyProLicense } from './ai.js';
import { stripe, shopOrigin } from '../stripe.js';
import { consentMeta, NEEDS_TICK } from '../consent.js';
import { sendOrderEmail } from '../orderMail.js';
import { PIPELINE_RUN_PENCE, PIPELINE_RUNS_INCLUDED } from '../../src/shared/config/pricing.js';

const MESHY = 'https://api.meshy.ai/openapi';
const RIG_TRI_LIMIT = 300000; // Meshy rigs up to 380,000; 300,000 or less is what it asks for
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024; // sent on to Meshy as a base64 data URL inside JSON: several copies at once in a Worker's 128 MB
const SITE_DAILY_CAP = 200; // paid runs per day across the whole site (a ceiling in case something goes wrong)
const MAX_ANIMS = 5; // per run: keeps the most a £2 run can cost on Meshy at 30 + 5 + 5 + 5×3 = 55 credits
const MIN_BALANCE = 60; // don't take a payment the Meshy account can't cover
const PASS = /^pp_[0-9a-f]{32}$/;
const PASS_TTL = 30 * 86400;
const TASK_TTL = 3 * 86400;

/**
 * Meshy credits per step, from Meshy's API pricing as last known (Dec 2026, not read live: change these if Meshy's
 * pricing page says otherwise). Shown to the owner only; visitors pay the flat £2 a run.
 */
export const MESHY_COST = { remake: 30, remesh: 5, rig: 5, anim: 3 };
export const STEP_LABELS = { remake: 'Remake in T-pose', remesh: 'Clean topology (remesh)', rig: 'Auto-rig + walk & run', anim: 'Animation' };

// Animation slots (Habitat's ACTION_SLOTS / PREFER / suits). Walk and run come with the rig, so they aren't offered.
export const SLOTS = {
  idle: { label: 'Idle', re: /^idle\b|idle_?0?1|standing idle|breathing idle|\bidle\b/i, prefer: [/^idle$/i, /^idle \d+$/i] },
  attack: { label: 'Attack', re: /attack|punch|slash|sword|strike|combo/i },
  jump: { label: 'Jump', re: /jump/i },
  death: { label: 'Death', re: /death|dying|die\b|fall(ing)? dead|dead/i },
  hit: { label: 'Hit reaction', re: /hit|react|impact|damage|hurt/i },
  victory: { label: 'Victory', re: /victory|cheer|celebrat|win\b|triumph|fist pump/i },
  special: { label: 'Special ability', re: /spell|cast|magic|power|special|skill|spin|flip|kick|charge/i },
  talking: { label: 'Talking', re: /talk|speak|conversation|explain|chat|gestur/i },
};
const NOT_FORWARD = /back|left|right|turn|strafe|transition|stop|fight|injured|limp|crouch|reload|shoot|gun|bow|sword|leap|roll|wall|jump|clap|hello|touch|pick|phone|texting|carry|umbrella|walker|stumble|unsteady|shaky|tightrope|penguin|frankenstein|orc|sit|-/i;

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const sha = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
const bearer = (request) => (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
const ownerOf = async (key) => (await sha(key.toUpperCase())).slice(0, 24);
const FAILED = ['FAILED', 'CANCELED', 'EXPIRED'];

function base64(bytes) {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(out);
}

export async function meshy(env, method, route, body) {
  let r;
  try {
    r = await (env.fetch ?? fetch)(`${MESHY}${route}`, {
      method,
      headers: { Authorization: `Bearer ${env.MESHY_API_KEY}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Meshy: could not be reached'), { status: 503 });
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(`Meshy: ${j.message ?? j.error ?? `HTTP ${r.status}`}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

/** Worth asking again: Meshy is down, slow or rate-limiting, not saying no. */
export const isTemporary = (e) => e.status >= 500 || e.status === 429 || e.status === 408;

/** Meshy's credit balance, or null if it can't be read. */
export async function balance(env) {
  try {
    const j = await meshy(env, 'GET', '/v1/balance');
    const n = Number(j.balance ?? j.result?.balance ?? j.credits);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** The animation library (cached a day), at whichever route answers; [] if none does. */
export async function library(env) {
  const cached = env.TRIALS ? await env.TRIALS.get('autorig:library', 'json') : null;
  if (Array.isArray(cached) && cached.length) return cached;
  for (const route of ['/v1/animations/library', '/v1/animation-library', '/v1/animations/actions']) {
    try {
      const j = await meshy(env, 'GET', route);
      const list = Array.isArray(j) ? j : j.result ?? j.actions ?? j.data ?? [];
      const acts = list
        .map((a) => ({ id: a.action_id ?? a.id, name: String(a.name ?? a.action_name ?? a.title ?? '') }))
        .filter((a) => a.id != null && a.name);
      if (acts.length) {
        await env.TRIALS?.put('autorig:library', JSON.stringify(acts), { expirationTtl: 86400 });
        return acts;
      }
    } catch {
      /* try the next route */
    }
  }
  return [];
}

function pickAction(offer, slot, taken) {
  const s = SLOTS[slot];
  const free = offer.filter((a) => !taken.has(a.id));
  for (const want of s.prefer ?? []) {
    const hit = free.find((a) => want.test(a.name));
    if (hit) return hit;
  }
  const loco = slot === 'idle';
  return free.find((a) => s.re.test(a.name) && (!loco || !NOT_FORWARD.test(a.name))) ?? null;
}

async function siteCount(env, add = 0) {
  if (!env.TRIALS) return 0;
  const key = `autorig:site:${new Date().toISOString().slice(0, 10)}`;
  const n = Number(await env.TRIALS.get(key)) || 0;
  if (add) await env.TRIALS.put(key, String(n + add), { expirationTtl: 2 * 86400 });
  return n;
}

const getJob = (env, id) => (env.TRIALS ? env.TRIALS.get(`autorig:task:${id}`, 'json') : null);
const putJob = (env, id, t) => env.TRIALS?.put(`autorig:task:${id}`, JSON.stringify(t), { expirationTtl: TASK_TTL });

const getPass = (env, pass) => (env.TRIALS ? env.TRIALS.get(`autorig:pass:${pass}`, 'json') : null);
const putPass = (env, pass, rec) => env.TRIALS?.put(`autorig:pass:${pass}`, JSON.stringify(rec), { expirationTtl: PASS_TTL });

// A run in progress or done is its own record, so a late Stripe webhook that still sees "pending" can't reopen a used pass.
const usedKey = (pass) => `autorig:used:${pass}`;
const STUCK_MS = 10 * 60000;
const markUsed = (env, pass, job) => env.TRIALS.put(usedKey(pass), JSON.stringify({ job, at: Date.now() }), { expirationTtl: PASS_TTL });
const giveBack = (env, pass) => env.TRIALS.delete(usedKey(pass));
/** After a run that failed: the buyer may use the pass again or have the £2 back (refundPass). */
async function giveBackFailed(env, pass) {
  const rec = await getPass(env, pass);
  if (rec) await putPass(env, pass, { ...rec, failedAt: Date.now() });
  await giveBack(env, pass);
}

/** A pass's state, asking Stripe if it is still pending (the webhook usually gets there first). */
async function passState(env, pass) {
  const rec = await getPass(env, pass);
  if (!rec) return null;
  if (rec.status === 'pending' && rec.session) {
    try {
      const s = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(rec.session)}`);
      if (s.payment_status === 'paid' && s.metadata?.pass === pass && Number(s.amount_subtotal ?? s.amount_total) >= PIPELINE_RUN_PENCE) {
        await markPaid(env, pass, rec, s);
      }
    } catch {
      /* Stripe unreachable: stays pending, asked again next time */
    }
  }
  if (rec.status === 'paid') {
    const used = await env.TRIALS.get(usedKey(pass), 'json');
    // the run never got going (the server stopped between taking the pass and saving the job): it's still theirs
    if (used && Date.now() - used.at > STUCK_MS && !(await getJob(env, used.job)) && Date.now() - used.at < TASK_TTL * 1000) await giveBack(env, pass);
    else if (used) return { ...rec, status: 'used', job: used.job };
  }
  return rec;
}

async function markPaid(env, pass, rec, session) {
  if (rec.status !== 'pending') return;
  rec.status = 'paid';
  rec.paidAt = Date.now();
  await putPass(env, pass, rec);
  if (session.livemode && env.TRIALS) {
    const sale = { productId: 'pipeline:run', source: 'stripe', cents: Number(session.amount_total) || PIPELINE_RUN_PENCE, currency: String(session.currency || 'gbp').toUpperCase(), createdAt: new Date().toISOString() };
    await env.TRIALS.put(`site-sale:${session.id}`, JSON.stringify(sale), { metadata: sale });
  }
}

/** Stripe webhook (checkout.session.completed with metadata.kind = 'pipeline_pass'), wired in worker/index.js. */
export async function onPipelinePassPaid(env, session) {
  const pass = String(session?.metadata?.pass || '');
  if (!PASS.test(pass)) return;
  const rec = await getPass(env, pass);
  if (!rec) throw new Error('Paid pipeline pass was not found'); // Stripe retries
  if (rec.session === session.id && Number(session.amount_subtotal ?? session.amount_total) >= PIPELINE_RUN_PENCE) await markPaid(env, pass, rec, session);
  const mailed = `autorig:mailed:${pass}`;
  const to = session.customer_details?.email;
  if (!to || await env.TRIALS.get(mailed)) return;
  if (!await sendOrderEmail(env, { session, to, names: ['One premium pipeline run'], path: '/glb-builder', note: 'If a run fails, you can use it again or have your £2 back: choose either in the tool, or reply to this email.' })) console.error('pipeline run email refused:', session.id);
  await env.TRIALS.put(mailed, '1', { expirationTtl: PASS_TTL });
}

/**
 * A licence's plan, if the key is active (the same checks as verifyProLicense, without its AI-credit limit: runs
 * included with a licence are counted on their own), else null.
 */
async function licencePlan(env, key) {
  if (!env.TRIALS || !key) return null;
  const hash = await sha(key.toUpperCase());
  const record = await env.TRIALS.get(`lic:${hash}`, 'json');
  if (!record || record.status !== 'active') return null;
  if (record.subscription) {
    const sub = await env.TRIALS.get(`licsub:${record.subscription}`);
    if (sub && sub !== 'active') return null;
  }
  return { plan: String(record.plan || ''), hash };
}

/** This month's included runs for a licence: { plan, perMonth, used, left, counter }. */
async function includedRuns(env, lic) {
  const perMonth = Number(PIPELINE_RUNS_INCLUDED[lic.plan]) || 0;
  const counter = `autorig:included:${new Date().toISOString().slice(0, 7)}:${lic.hash.slice(0, 24)}`;
  const used = perMonth ? Number(await env.TRIALS.get(counter)) || 0 : 0;
  return { plan: lic.plan, perMonth, used, left: Math.max(0, perMonth - used), counter };
}

async function bumpIncluded(env, counter, by) {
  const n = Math.max(0, (Number(await env.TRIALS.get(counter)) || 0) + by);
  await env.TRIALS.put(counter, String(n), { expirationTtl: 40 * 86400 });
}

/** Who is asking: a paid pass, the owner (admin key), a licence (with its included runs), or nobody. */
async function caller(request, env) {
  const token = bearer(request);
  if (PASS.test(token)) return { kind: 'pass', token };
  if (token) {
    const pro = await verifyProLicense(request, env, token);
    if (pro.allowed && pro.admin) return { kind: 'owner', token };
    const lic = await licencePlan(env, token);
    if (lic) return { kind: 'licence', token, included: await includedRuns(env, lic) };
  }
  return { kind: 'none', token };
}

async function startRig(env, job) {
  const body = (src) => ({ ...src, height_meters: job.height });
  if (job.remake?.id && !job.remesh) return (await meshy(env, 'POST', '/v1/rigging', body({ input_task_id: job.remake.id }))).result;
  if (job.remesh?.id) {
    try {
      return (await meshy(env, 'POST', '/v1/rigging', body({ input_task_id: job.remesh.id }))).result;
    } catch (e) {
      if (e.status !== 400 || !job.remesh.url) throw e;
      return (await meshy(env, 'POST', '/v1/rigging', body({ model_url: job.remesh.url }))).result; // task id not taken: its file
    }
  }
  return (await meshy(env, 'POST', '/v1/rigging', body({ model_url: job.dataUrl }))).result;
}

async function startRemesh(env, job, src) {
  const r = await meshy(env, 'POST', '/v1/remesh', { ...src, target_formats: ['glb'], topology: 'quad', target_polycount: job.remesh.target });
  return r.result;
}

export function rigFiles(res) {
  const files = [];
  if (res.rigged_character_glb_url) files.push({ name: 'rigged', label: 'Rigged character', url: res.rigged_character_glb_url });
  for (const [k, url] of Object.entries(res.basic_animations ?? {})) {
    const m = /^(\w+?)_glb_url$/.exec(k);
    if (m && url && !/armature/.test(k)) files.push({ name: m[1], label: { walking: 'Walk', running: 'Run' }[m[1]] ?? m[1].replace(/_/g, ' '), url });
  }
  return files;
}

function stepsView(job) {
  const out = [];
  if (job.remake) out.push({ id: 'remake', label: STEP_LABELS.remake, status: job.remake.status, progress: job.remake.progress ?? 0, cost: job.remake.cost, note: job.remake.note });
  if (job.remesh) out.push({ id: 'remesh', label: `${STEP_LABELS.remesh} to ${job.remesh.target.toLocaleString('en-GB')} quads`, status: job.remesh.status, progress: job.remesh.progress ?? 0, cost: job.remesh.cost });
  out.push({ id: 'rig', label: STEP_LABELS.rig, status: job.rig.status, progress: job.rig.progress ?? 0, cost: job.rig.cost });
  for (const a of job.anims) out.push({ id: `anim:${a.slot}`, label: a.action ? `${SLOTS[a.slot].label} (${a.action})` : SLOTS[a.slot].label, status: a.status, progress: a.progress ?? 0, cost: a.cost, note: a.note });
  return out;
}

/** GET /api/ai/autorig */
export async function autorigInfo(request, env) {
  const info = {
    ok: true,
    configured: Boolean(env.MESHY_API_KEY) && Boolean(env.STRIPE_SECRET_KEY),
    price: PIPELINE_RUN_PENCE,
    maxAnims: MAX_ANIMS,
    owner: false,
    costs: MESHY_COST,
    labels: STEP_LABELS,
    slots: Object.fromEntries(Object.entries(SLOTS).map(([k, v]) => [k, v.label])),
    triLimit: RIG_TRI_LIMIT,
    maxBytes: MAX_UPLOAD_BYTES,
  };
  // the owner (admin key) runs free and sees what's left on the Meshy account; a licence sees its included runs
  const who = env.MESHY_API_KEY ? await caller(request, env) : { kind: 'none' };
  if (who.kind === 'owner') {
    info.owner = true;
    info.configured = true;
    info.balance = await balance(env);
  } else if (who.kind === 'licence') {
    const { plan, perMonth, left } = who.included;
    info.included = { plan, perMonth, left };
  }
  return json(info);
}

/** POST /api/ai/autorig/checkout - a £2 Stripe Checkout for one run; the page opens it in a new tab */
export async function pipelineCheckout(request, env) {
  if ((await request.json().catch(() => ({})))?.consent !== true) return json({ ok: false, error: 'tick_needed', message: NEEDS_TICK }, 400);
  if (!env.MESHY_API_KEY || !env.STRIPE_SECRET_KEY || !env.TRIALS) return json({ ok: false, error: 'not_configured' }, 503);
  if ((await siteCount(env)) >= SITE_DAILY_CAP) return json({ ok: false, error: 'busy' }, 429);
  const left = await balance(env);
  if (left != null && left < MIN_BALANCE) return json({ ok: false, error: 'busy' }, 503);
  const pass = `pp_${crypto.randomUUID().replace(/-/g, '')}`;
  const origin = shopOrigin(request, env);
  let session;
  try {
    session = await stripe(env, 'POST', '/checkout/sessions', {
      mode: 'payment',
      line_items: {
        0: {
          quantity: 1,
          price_data: {
            currency: 'gbp',
            unit_amount: PIPELINE_RUN_PENCE,
            product_data: {
              name: 'Asset Bench Premium Pipeline (one run)',
              description: 'Meshy remake in T-pose, remesh, auto-rig and animations for one model, in the AI Game-Ready Optimiser.',
            },
          },
        },
      },
      success_url: `${origin}/api/ai/autorig/paid?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/api/ai/autorig/paid?cancelled=1`,
      metadata: { kind: 'pipeline_pass', pass, ...consentMeta('run') },
      payment_intent_data: { metadata: { kind: 'pipeline_pass', pass } },
    });
  } catch (e) {
    return json({ ok: false, error: 'stripe', message: e.message }, 502);
  }
  await putPass(env, pass, { status: 'pending', session: session.id, created: Date.now() });
  return json({ ok: true, pass, url: session.url });
}

/** GET /api/ai/autorig/pass/<pass> */
export async function pipelinePass(request, env, pass) {
  if (!PASS.test(pass)) return json({ ok: false, error: 'not_found' }, 404);
  const rec = await passState(env, pass);
  if (!rec) return json({ ok: false, error: 'not_found' }, 404);
  return json({ ok: true, status: rec.status, ...(rec.job ? { job: rec.job } : {}), ...(rec.status === 'paid' && rec.failedAt ? { refundable: true } : {}) });
}

/** POST /api/ai/autorig/pass/<pass>/refund: the £2 back after a failed run, instead of another go. Safe to repeat. */
export async function refundPass(request, env, pass) {
  if (!PASS.test(pass)) return json({ ok: false, error: 'not_found' }, 404);
  const rec = await passState(env, pass);
  if (!rec) return json({ ok: false, error: 'not_found' }, 404);
  if (rec.status === 'refunded') return json({ ok: true });
  if (rec.status !== 'paid' && rec.status !== 'refunding') return json({ ok: false, error: 'pass_used' }, 409);
  if (!rec.failedAt) return json({ ok: false, error: 'not_failed' }, 409);
  await putPass(env, pass, { ...rec, status: 'refunding' }); // can't be run any more
  try {
    const s = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(rec.session)}`);
    await stripe(env, 'POST', '/refunds', { payment_intent: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id, reason: 'requested_by_customer' }, { once: `run-refund-${pass}` });
  } catch (e) {
    console.error('pipeline refund failed:', e.message);
    return json({ ok: false, error: 'stripe', message: 'The refund didn’t go through. Please try again, or contact us.' }, 502);
  }
  await putPass(env, pass, { ...rec, status: 'refunded' });
  return json({ ok: true });
}

/** GET /api/ai/autorig/paid - where Stripe sends the buyer back to (the tab they paid in) */
export async function pipelinePaidPage(request) {
  const cancelled = new URL(request.url).searchParams.has('cancelled');
  const title = cancelled ? 'Payment cancelled' : 'Paid: thank you';
  const text = cancelled
    ? 'Nothing was charged. You can close this tab and go back to the optimiser.'
    : 'Go back to the AI Game-Ready Optimiser tab: your premium pipeline run starts by itself. You can close this tab.';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Asset Bench</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#FAF8F5;color:#231F2B;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:460px;background:#fff;border:1px solid #E6E0D6;border-radius:16px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 10px}p{color:#5C5668;line-height:1.5}button{margin-top:12px;padding:10px 18px;border-radius:10px;border:1px solid #E6E0D6;background:#231F2B;color:#fff;font-weight:600;cursor:pointer}</style></head>
<body><main><h1>${title}</h1><p>${text}</p><button onclick="window.close()">Close this tab</button></main></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

/** POST /api/ai/autorig */
export async function autorigStart(request, env) {
  if (!env.MESHY_API_KEY) return json({ ok: false, error: 'not_configured' }, 503);
  const who = await caller(request, env);
  let passRec = null;
  if (who.kind === 'pass') {
    passRec = await passState(env, who.token);
    if (!passRec) return json({ ok: false, error: 'payment_needed' }, 402);
    if (passRec.status === 'pending') return json({ ok: false, error: 'not_paid' }, 402);
    if (passRec.status !== 'paid') return json({ ok: false, error: 'pass_used' }, 409);
  } else if (who.kind === 'licence') {
    if (who.included.left < 1) {
      return json({ ok: false, error: who.included.perMonth ? 'included_used' : 'payment_needed', included: { perMonth: who.included.perMonth, left: 0 } }, 402);
    }
  } else if (who.kind !== 'owner') {
    return json({ ok: false, error: 'payment_needed' }, 402);
  }

  const url = new URL(request.url);
  const tris = Math.max(0, Number(url.searchParams.get('tris')) || 0);
  const height = Math.min(3, Math.max(0.3, Number(url.searchParams.get('height')) || 1.8));
  let remeshTarget = Number(url.searchParams.get('remesh')) || 0;
  const anims = [...new Set(String(url.searchParams.get('anims') || '').split(',').map((s) => s.trim()).filter((s) => SLOTS[s]))].slice(0, MAX_ANIMS);

  const len = Number(request.headers.get('Content-Length')) || 0;
  if (len > MAX_UPLOAD_BYTES) return json({ ok: false, error: 'too_big', maxBytes: MAX_UPLOAD_BYTES }, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) return json({ ok: false, error: 'too_big', maxBytes: MAX_UPLOAD_BYTES }, 413);

  let images = null;
  let dataUrl = null;
  if (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) {
    dataUrl = `data:model/gltf-binary;base64,${base64(bytes)}`;
  } else {
    try {
      const body = JSON.parse(new TextDecoder().decode(bytes));
      images = (Array.isArray(body.images) ? body.images : []).filter((s) => typeof s === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(s)).slice(0, 4);
    } catch {
      images = null;
    }
    if (!images?.length) return json({ ok: false, error: 'not_glb' }, 400);
  }
  // a remade model comes back at Meshy's own polycount; a too-dense upload is always remeshed
  if (!images && tris > RIG_TRI_LIMIT && !remeshTarget) remeshTarget = 50000;
  if (remeshTarget) remeshTarget = Math.min(100000, Math.max(3000, Math.round(remeshTarget)));

  const job = {
    id: crypto.randomUUID(),
    owner: await ownerOf(who.token),
    pass: who.kind === 'pass' ? who.token : null,
    included: who.kind === 'licence' ? who.included.counter : null,
    height,
    created: Date.now(),
    stage: images ? 'remake' : remeshTarget ? 'remesh' : 'rig',
    remake: images ? { status: 'running', cost: MESHY_COST.remake } : null,
    remesh: remeshTarget ? { status: 'waiting', target: remeshTarget, cost: MESHY_COST.remesh } : null,
    rig: { status: 'waiting', cost: MESHY_COST.rig },
    anims: anims.map((slot) => ({ slot, status: 'waiting', cost: MESHY_COST.anim })),
  };

  // Take the run before asking Meshy for anything, so a second click or request can't start another on the same payment.
  if (job.pass) await markUsed(env, job.pass, job.id);
  if (job.included) await bumpIncluded(env, job.included, 1);
  const refuse = async (e) => {
    if (job.pass) await giveBackFailed(env, job.pass);
    if (job.included) await bumpIncluded(env, job.included, -1);
    return json({ ok: false, error: 'meshy', message: e.message }, e.status === 400 ? 400 : 502);
  };
  job.balanceStart = await balance(env);
  try {
    if (images) {
      const base = { ai_model: 'latest', should_texture: true, enable_pbr: true, topology: 'triangle', target_polycount: 30000, should_remesh: true, symmetry_mode: 'auto' };
      const route = images.length > 1 ? '/v1/multi-image-to-3d' : '/v1/image-to-3d';
      const input = images.length > 1 ? { image_urls: images } : { image_url: images[0] };
      job.remake.route = route;
      try {
        job.remake.id = (await meshy(env, 'POST', route, { ...input, ...base, pose_mode: 't-pose' })).result;
      } catch (e) {
        if (e.status !== 400) throw e;
        job.remake.note = "Meshy wouldn't take the T-pose setting, so it was made in the pose of the pictures";
        job.remake.id = (await meshy(env, 'POST', route, { ...input, ...base })).result;
      }
    } else if (job.remesh) {
      job.remesh.status = 'running';
      job.remesh.id = await startRemesh(env, job, { model_url: dataUrl });
    } else {
      job.rig.status = 'running';
      job.rig.id = await startRig(env, { ...job, dataUrl });
    }
  } catch (e) {
    // Meshy says too many triangles after all: remesh first, as Habitat does
    if (!images && !job.remesh && /triangle/i.test(e.message)) {
      try {
        job.remesh = { status: 'running', target: 50000, cost: MESHY_COST.remesh };
        job.rig.status = 'waiting';
        job.stage = 'remesh';
        job.remesh.id = await startRemesh(env, job, { model_url: dataUrl });
      } catch (e2) {
        return refuse(e2);
      }
    } else {
      return refuse(e);
    }
  }
  await siteCount(env, 1);
  await putJob(env, job.id, job);
  return json({ ok: true, id: job.id, steps: stepsView(job) });
}

async function ownedJob(request, env, id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: json({ ok: false, error: 'not_found' }, 404) };
  const key = bearer(request);
  if (!key) return { error: json({ ok: false, error: 'licence_needed' }, 403) };
  const job = await getJob(env, id);
  if (!job || job.owner !== (await ownerOf(key))) return { error: json({ ok: false, error: 'not_found' }, 404) };
  return { job };
}

/** Fails the job from this step on; with no rig made, the pass is given back for another go. */
async function failFrom(env, job, message) {
  job.failed = String(message || 'failed').replace(/^Meshy:\s*/, '').slice(0, 300);
  for (const s of [job.remake, job.remesh, job.rig, ...job.anims]) if (s && s.status !== 'done') s.status = 'failed';
  if (job.included && job.rig.status !== 'done' && !job.passReturned) {
    await bumpIncluded(env, job.included, -1); // an included run that made no rig isn't counted
    job.passReturned = true;
  }
  if (job.pass && job.rig.status !== 'done' && !job.passReturned) {
    const used = await env.TRIALS.get(usedKey(job.pass), 'json');
    if (used?.job === job.id) {
      await giveBackFailed(env, job.pass);
      job.passReturned = true;
    }
  }
}

/** One step forward per call: the page calls every few seconds. */
async function advance(env, job) {
  if (job.stage === 'remake') {
    const t = await meshy(env, 'GET', `${job.remake.route}/${job.remake.id}`);
    job.remake.progress = t.progress ?? job.remake.progress;
    if (FAILED.includes(t.status)) throw new Error(`remake: ${t.task_error?.message || t.status.toLowerCase()}`);
    if (t.status !== 'SUCCEEDED') return;
    job.remake.status = 'done';
    if (job.remesh) {
      job.remesh.status = 'running';
      job.remesh.id = await startRemesh(env, job, { input_task_id: job.remake.id });
      job.stage = 'remesh';
    } else {
      job.rig.status = 'running';
      job.rig.id = await startRig(env, job);
      job.stage = 'rig';
    }
    return;
  }
  if (job.stage === 'remesh') {
    const t = await meshy(env, 'GET', `/v1/remesh/${job.remesh.id}`);
    job.remesh.progress = t.progress ?? job.remesh.progress;
    if (FAILED.includes(t.status)) throw new Error(`remesh: ${t.task_error?.message || t.status.toLowerCase()}`);
    if (t.status !== 'SUCCEEDED') return;
    job.remesh.status = 'done';
    job.remesh.url = t.model_urls?.glb || null;
    job.rig.status = 'running';
    job.rig.id = await startRig(env, job);
    job.stage = 'rig';
    return;
  }
  if (job.stage === 'rig') {
    const t = await meshy(env, 'GET', `/v1/rigging/${job.rig.id}`);
    job.rig.progress = t.progress ?? job.rig.progress;
    if (FAILED.includes(t.status)) throw new Error(`rig: ${t.task_error?.message || t.status.toLowerCase()}`);
    if (t.status !== 'SUCCEEDED') return;
    if (!rigFiles(t.result ?? t).some((f) => f.name === 'rigged')) throw new Error('Meshy rigged it but sent no GLB');
    job.rig.status = 'done';
    job.stage = job.anims.length ? 'anims' : 'done';
    if (job.anims.length) {
      const offer = await library(env);
      const taken = new Set();
      for (const a of job.anims) {
        const hit = pickAction(offer, a.slot, taken);
        if (!hit) {
          a.status = 'skipped';
          a.note = offer.length ? 'no matching clip in Meshy’s library' : 'Meshy’s animation library could not be read';
          continue;
        }
        taken.add(hit.id);
        a.action = hit.name;
        try {
          a.id = (await meshy(env, 'POST', '/v1/animations', { rig_task_id: job.rig.id, action_id: hit.id })).result;
          a.status = 'running';
        } catch (e) {
          a.status = 'failed';
          a.note = String(e.message).replace(/^Meshy:\s*/, '');
        }
      }
    }
    return;
  }
  if (job.stage === 'anims') {
    for (const a of job.anims.filter((x) => x.status === 'running')) {
      let t;
      try {
        t = await meshy(env, 'GET', `/v1/animations/${a.id}`);
      } catch (e) {
        if (isTemporary(e)) throw e;
        a.status = 'failed'; // one lost animation must not lose the finished rig
        a.note = String(e.message).replace(/^Meshy:\s*/, '');
        continue;
      }
      a.progress = t.progress ?? a.progress;
      if (t.status === 'SUCCEEDED') a.status = (t.result ?? t).animation_glb_url ? 'done' : 'failed';
      else if (FAILED.includes(t.status)) {
        a.status = 'failed';
        a.note = t.task_error?.message || t.status.toLowerCase();
      }
    }
    if (!job.anims.some((x) => x.status === 'running')) job.stage = 'done';
  }
}

/** GET /api/ai/autorig/<id> */
export async function autorigStatus(request, env, id) {
  if (!env.MESHY_API_KEY) return json({ ok: false, error: 'not_configured' }, 503);
  const { job, error } = await ownedJob(request, env, id);
  if (error) return error;
  if (!job.failed && job.stage !== 'done') {
    try {
      await advance(env, job);
    } catch (e) {
      if (isTemporary(e)) return json({ ok: true, status: job.stage, steps: stepsView(job), retrying: true });
      await failFrom(env, job, e.message);
    }
    if (job.stage === 'done' && job.balanceEnd == null) job.balanceEnd = await balance(env);
    await putJob(env, id, job);
  }
  const spent =
    job.balanceStart != null && job.balanceEnd != null ? Math.round((job.balanceStart - job.balanceEnd) * 100) / 100 : null;
  if (job.failed) return json({ ok: true, status: 'failed', error: job.failed, steps: stepsView(job), passReturned: Boolean(job.passReturned) });
  if (job.stage !== 'done') return json({ ok: true, status: job.stage, steps: stepsView(job) });
  const files = [{ name: 'rigged', label: 'Rigged character' }, { name: 'walking', label: 'Walk' }, { name: 'running', label: 'Run' }];
  for (const a of job.anims) if (a.status === 'done') files.push({ name: a.slot, label: SLOTS[a.slot].label });
  return json({ ok: true, status: 'done', steps: stepsView(job), files, spent, remade: Boolean(job.remake), remeshed: Boolean(job.remesh) });
}

/** GET /api/ai/autorig/<id>/file/<name> - Meshy's file, passed through so the page never needs Meshy's links */
export async function autorigFile(request, env, id, name) {
  if (!env.MESHY_API_KEY) return json({ ok: false, error: 'not_configured' }, 503);
  if (!/^[a-z_]{1,32}$/.test(name)) return json({ ok: false, error: 'not_found' }, 404);
  const { job, error } = await ownedJob(request, env, id);
  if (error) return error;
  if (job.rig.status !== 'done') return json({ ok: false, error: 'not_ready' }, 409);
  let url = null;
  const anim = job.anims.find((a) => a.slot === name && a.status === 'done');
  if (anim) {
    const t = await meshy(env, 'GET', `/v1/animations/${anim.id}`);
    url = (t.result ?? t).animation_glb_url ?? null;
  } else {
    const t = await meshy(env, 'GET', `/v1/rigging/${job.rig.id}`);
    url = rigFiles(t.result ?? t).find((f) => f.name === name)?.url ?? null;
  }
  if (!url) return json({ ok: false, error: 'not_found' }, 404);
  // the link comes from Meshy's own answer, never from the visitor; still, only plain https
  if (!/^https:\/\//i.test(url)) return json({ ok: false, error: 'bad_source' }, 502);
  const r = await (env.fetch ?? fetch)(url);
  if (!r.ok || !r.body) return json({ ok: false, error: 'download_failed' }, 502);
  return new Response(r.body, {
    headers: {
      'Content-Type': 'model/gltf-binary',
      'Content-Disposition': `attachment; filename="${name}.glb"`,
      'Cache-Control': 'private, no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
