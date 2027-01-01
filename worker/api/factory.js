/**
 * Character Factory: paid AI characters and models. Meshy is only ever called for a job whose payment Stripe confirms.
 * Signed-in accounts only; everyone sees their own jobs and nobody else's.
 *
 *   GET    /api/factory                     -> { signedIn, ready, jobs }
 *   POST   /api/factory/checkout            a new job and the Stripe Checkout that pays for it -> { id, url }
 *   POST   /api/factory/<id>/upgrade        Starter -> Game Ready -> { url }
 *   GET    /api/factory/<id>                moves the job on one step (the page asks every few seconds) -> { job }
 *   POST   /api/factory/<id>/retry          runs the failed steps again, at no charge
 *   POST   /api/factory/<id>/refund         money back for a payment whose steps failed
 *   DELETE /api/factory/<id>                deletes the job and its files
 *   GET    /api/factory/<id>/file/<name>    one of the job's files
 *   GET    /api/factory/paid                where Stripe sends the buyer back to
 */
import { meshy, balance, library, isTemporary, rigFiles, SLOTS } from './autorig.js';
import { allowed, currentSession, fromOurSite, reply, settings, withCookies } from '../auth.js';
import { stripe, shopOrigin } from '../stripe.js';
import { consentMeta, NEEDS_TICK } from '../consent.js';
import { sendOrderEmail } from '../orderMail.js';
import { FACTORY_PACKS, FACTORY_MODEL, FACTORY_STYLES, FACTORY_CATEGORIES } from '../../src/shared/config/factory.js';

const HOUR = 3600000;
const LOCK_MS = 60000;
const SITE_DAILY_CAP = 100;
const MIN_BALANCE = 80; // the most one job costs is under this: don't take money Meshy can't cover
const MAX_IMAGE = 4 * 1024 * 1024;
const FAILED = ['FAILED', 'CANCELED', 'EXPIRED'];
const ID = /^[0-9a-f-]{36}$/;
const EXTRA_CLIPS = ['attack', 'hit', 'jump', 'victory', 'dodge'];
const CLIP = { ...SLOTS, attack: { ...SLOTS.attack, prefer: [/punch/i, /kick/i] }, dodge: { label: 'Dodge', re: /dodge|evade|roll/i } };
// PG (30 Dec 2026, user): no weapon moves
const ARMED = /gun|sword|shoot|blade|slash|rifle|pistol|weapon|knife|axe|spear|archer|\bbow(?!ing)/i;

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const fileKey = (id, name) => `factory/${id}/${name}`;
const step = (id, label, tier) => ({ id, label, tier, status: 'waiting', progress: 0 });

/** The Meshy steps a payment buys. */
export function stepsFor(job, tier) {
  const extras = tier === 'game_ready' ? EXTRA_CLIPS.map((slot) => step(`anim:${slot}`, CLIP[slot].label, tier)) : [];
  if (job.steps?.some((s) => s.id === 'rig')) return extras; // an upgrade: the character is already made
  {
    const out = [step('model', 'Make the model', tier)];
    if (!job.hasImage) out.push(step('texture', 'Colour it', tier));
    if (job.kind === 'character') out.push(step('rig', 'Rig, walk and run', tier), step('anim:idle', 'Idle', tier));
    return [...out, ...extras];
  }
}

const paidTiers = (job) => job.orders.filter((o) => o.status === 'paid').map((o) => o.tier);
const tierOf = (job) => (paidTiers(job).includes('game_ready') ? 'game_ready' : paidTiers(job).includes('starter') ? 'starter' : 'none');
const isOpen = (job) => job.steps.some((s) => s.status === 'waiting' || s.status === 'running');

export function view(job) {
  return {
    id: job.id, kind: job.kind, name: job.name, prompt: job.prompt, style: job.style, category: job.category,
    created: job.created, tier: tierOf(job),
    steps: job.steps.map(({ id, label, status, progress, note }) => ({ id, label, status, progress, note })),
    files: Object.keys(job.files),
    failed: job.steps.some((s) => s.status === 'failed'),
  };
}

// ── Storage ──
const parse = (row) => (row ? JSON.parse(row.data) : null);
const load = async (env, id, user) => parse(await env.DB.prepare('SELECT data FROM factory_jobs WHERE id = ?1 AND (?2 IS NULL OR user_id = ?2)').bind(id, user).first());
const save = (env, job) => env.DB.prepare('UPDATE factory_jobs SET data = ?2, paid = ?3, open = ?4 WHERE id = ?1')
  .bind(job.id, JSON.stringify(job), tierOf(job) === 'none' ? 0 : 1, isOpen(job) ? 1 : 0).run();

/** Runs `work` on the newest copy of the job, one caller at a time. null if someone else has it. */
async function withJob(env, id, work) {
  const now = Date.now();
  const claim = await env.DB.prepare('UPDATE factory_jobs SET locked_until = ?2 WHERE id = ?1 AND locked_until < ?3').bind(id, now + LOCK_MS, now).run();
  if (!claim.meta.changes) return null;
  try {
    const job = await load(env, id, null);
    await work(job);
    await save(env, job);
    return job;
  } finally {
    await env.DB.prepare('UPDATE factory_jobs SET locked_until = 0 WHERE id = ?1').bind(id).run();
  }
}

export async function deleteJobFiles(env, id) {
  const { objects } = await env.PACKS.list({ prefix: `factory/${id}/` });
  if (objects.length) await env.PACKS.delete(objects.map((o) => o.key));
}

export async function deleteFactoryJobs(env, userId) {
  const rows = (await env.DB.prepare('SELECT id FROM factory_jobs WHERE user_id = ?1').bind(userId).all()).results;
  for (const { id } of rows) await deleteJobFiles(env, id);
  await env.DB.prepare('DELETE FROM factory_jobs WHERE user_id = ?1').bind(userId).run();
}

// ── Payment ──
function markPaid(job, order, session) {
  if (order.status !== 'pending') return;
  order.status = 'paid';
  order.paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
  job.steps.push(...stepsFor(job, order.tier));
}

async function checkPayments(env, job) {
  for (const order of job.orders.filter((o) => o.status === 'pending' && o.session)) {
    const s = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(order.session)}`).catch(() => null);
    if (s?.payment_status === 'paid' && s.metadata?.factory === job.id && Number(s.amount_subtotal ?? s.amount_total) >= order.pence) markPaid(job, order, s);
  }
}

/** Stripe webhook (metadata.kind = 'factory'), wired in worker/index.js. Throwing makes Stripe ask again. */
export async function onFactoryPaid(env, session) {
  const id = String(session?.metadata?.factory || '');
  if (!ID.test(id)) return;
  let found = false;
  const job = await withJob(env, id, async (j) => {
    const order = j.orders.find((o) => o.session === session.id);
    if (!order) return;
    found = true;
    if (Number(session.amount_subtotal ?? session.amount_total) >= order.pence) markPaid(j, order, session);
  });
  if (!job) throw new Error('AI 3D Character Generator job is busy or gone'); // Stripe retries
  if (!found) return;
  if (session.livemode && env.TRIALS) {
    const sale = { productId: 'factory', source: 'stripe', cents: Number(session.amount_total), currency: String(session.currency || 'gbp').toUpperCase(), createdAt: new Date().toISOString() };
    await env.TRIALS.put(`site-sale:${session.id}`, JSON.stringify(sale), { metadata: sale });
  }
  const to = session.customer_details?.email;
  const mailed = `factory:mailed:${session.id}`;
  if (!to || !env.TRIALS || (await env.TRIALS.get(mailed))) return;
  if (!await sendOrderEmail(env, { session, to, names: [`AI 3D Character Generator: ${job.name}`], path: '/character-factory', note: 'Sign in to open it. If a step fails you can run it again or have your money back from the tool, or reply to this email.' })) console.error('factory email refused:', session.id);
  await env.TRIALS.put(mailed, '1', { expirationTtl: 30 * 86400 });
}

async function newCheckout(request, env, job, tier, pence, label, user) {
  const origin = shopOrigin(request, env);
  const session = await stripe(env, 'POST', '/checkout/sessions', {
    mode: 'payment',
    customer_email: user.email,
    line_items: { 0: { quantity: 1, price_data: { currency: 'gbp', unit_amount: pence, product_data: { name: label } } } },
    success_url: `${origin}/api/factory/paid`,
    cancel_url: `${origin}/api/factory/paid?cancelled=1`,
    metadata: { kind: 'factory', factory: job.id, ...consentMeta('factory') },
    payment_intent_data: { metadata: { kind: 'factory', factory: job.id } },
  });
  job.orders.push({ tier, pence, session: session.id, status: 'pending' });
  return session.url;
}

// ── Meshy ──
async function keep(env, job, name, url) {
  if (!url || !/^https:\/\//i.test(url)) return;
  const r = await (env.fetch ?? fetch)(url);
  if (!r.ok) throw Object.assign(new Error('Meshy: a finished file could not be fetched'), { status: 503 });
  await env.PACKS.put(fileKey(job.id, name), await r.arrayBuffer());
  job.files[name] = true;
}

const modelRoute = (job) => (job.hasImage ? '/v1/image-to-3d' : '/v2/text-to-3d');
const taskOf = (job, id) => job.steps.find((s) => s.id === id)?.task;

async function startStep(env, job, s) {
  if (s.id === 'model') {
    const base = { ai_model: 'latest', topology: 'triangle', target_polycount: job.kind === 'character' ? 30000 : 15000, should_remesh: true, ...(job.kind === 'character' ? { pose_mode: 't-pose' } : {}) };
    if (job.hasImage) {
      const image = await env.PACKS.get(fileKey(job.id, 'input'));
      if (!image) throw new Error('The picture for this job is missing');
      return (await meshy(env, 'POST', '/v1/image-to-3d', { ...base, image_url: await image.text(), should_texture: true, enable_pbr: true })).result;
    }
    const about = job.kind === 'character'
      ? `${job.prompt}. ${job.style} game character, full body, standing, symmetrical, family friendly, fully clothed, empty hands, no weapons, bags, backpacks, long capes or gowns.`
      : `${job.prompt}. ${job.style} ${job.category.toLowerCase()} game asset, family friendly.`;
    return (await meshy(env, 'POST', '/v2/text-to-3d', { ...base, mode: 'preview', prompt: about.slice(0, 600) })).result;
  }
  if (s.id === 'texture') return (await meshy(env, 'POST', '/v2/text-to-3d', { mode: 'refine', preview_task_id: taskOf(job, 'model'), enable_pbr: true })).result;
  if (s.id === 'rig') return (await meshy(env, 'POST', '/v1/rigging', { input_task_id: taskOf(job, 'texture') ?? taskOf(job, 'model'), height_meters: 1.7 })).result;
  const slot = s.id.slice(5);
  const offer = (await library(env)).filter((a) => !ARMED.test(a.name));
  const spec = CLIP[slot];
  const action = (spec.prefer ?? []).map((re) => offer.find((a) => re.test(a.name))).find(Boolean) ?? offer.find((a) => spec.re.test(a.name));
  if (!action) throw new Error(`No ${spec.label.toLowerCase()} clip could be found`);
  s.action = action.name;
  return (await meshy(env, 'POST', '/v1/animations', { rig_task_id: taskOf(job, 'rig'), action_id: action.id })).result;
}

async function finishStep(env, job, s, t) {
  if (s.id === 'model' || s.id === 'texture') {
    await keep(env, job, 'model.glb', t.model_urls?.glb);
    await keep(env, job, 'thumb.png', t.thumbnail_url);
    return;
  }
  const res = t.result ?? t;
  if (s.id === 'rig') {
    if (!res.rigged_character_glb_url) throw new Error('Meshy rigged it but sent no GLB');
    for (const f of rigFiles(res)) await keep(env, job, `${f.name}.glb`, f.url);
    await keep(env, job, 'rigged.fbx', res.rigged_character_fbx_url);
    await keep(env, job, 'walking.fbx', res.basic_animations?.walking_fbx_url);
    await keep(env, job, 'running.fbx', res.basic_animations?.running_fbx_url);
    return;
  }
  const slot = s.id.slice(5);
  if (!res.animation_glb_url) throw new Error('Meshy sent no animation');
  await keep(env, job, `${slot}.glb`, res.animation_glb_url);
  await keep(env, job, `${slot}.fbx`, res.animation_fbx_url);
}

const stepRoute = (job, s) => (s.id === 'model' ? modelRoute(job) : s.id === 'texture' ? '/v2/text-to-3d' : s.id === 'rig' ? '/v1/rigging' : '/v1/animations');

/** One step forward: the model, its colour and the rig go one after another; animations all together. */
export async function advance(env, job) {
  for (const s of job.steps) {
    if (s.status === 'done' || s.status === 'failed') continue;
    try {
      if (s.status === 'waiting') {
        s.task = await startStep(env, job, s);
        s.status = 'running';
      } else {
        const t = await meshy(env, 'GET', `${stepRoute(job, s)}/${s.task}`);
        s.progress = t.progress ?? s.progress;
        if (FAILED.includes(t.status)) throw new Error(t.task_error?.message || t.status.toLowerCase());
        if (t.status === 'SUCCEEDED') {
          await finishStep(env, job, s, t);
          s.status = 'done';
          s.progress = 100;
        }
      }
    } catch (e) {
      if (isTemporary(e)) return; // ask again next time
      console.error('factory step failed:', job.id, s.id, e.message);
      s.status = 'failed';
      s.note = String(e.message).replace(/^Meshy:\s*/, '').slice(0, 200);
    }
    if (s.id.startsWith('anim:')) continue;
    if (s.status === 'failed') for (const later of job.steps) if (later.status === 'waiting') { later.status = 'failed'; later.note = 'An earlier step failed'; }
    return;
  }
}

/** Daily: forgets baskets that were never paid for, and their pictures. */
export async function cleanUpFactory(env, now = Date.now()) {
  if (!env.DB || !env.PACKS) return;
  const rows = (await env.DB.prepare('SELECT id FROM factory_jobs WHERE paid = 0 AND created_at < ?1 LIMIT 100').bind(now - 48 * HOUR).all()).results;
  for (const { id } of rows) {
    await deleteJobFiles(env, id);
    await env.DB.prepare('DELETE FROM factory_jobs WHERE id = ?1 AND paid = 0').bind(id).run();
  }
}

/** Every few minutes: moves on paid jobs whose buyer has closed the page. */
export async function advanceFactoryJobs(env) {
  if (!env.DB || !env.MESHY_API_KEY || !env.PACKS) return;
  const rows = (await env.DB.prepare('SELECT id FROM factory_jobs WHERE open = 1 AND paid = 1 LIMIT 20').all()).results;
  for (const { id } of rows) await withJob(env, id, (job) => advance(env, job)).catch((e) => console.error('factory cron:', id, e.message));
}

// ── Routes ──
function paidPage(request) {
  const cancelled = new URL(request.url).searchParams.has('cancelled');
  const title = cancelled ? 'Payment cancelled' : 'Paid: thank you';
  const text = cancelled ? 'Nothing was charged. You can close this tab.' : 'Go back to the AI 3D Character Generator tab: it starts by itself. You can close this tab.';
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Asset Bench</title><style>body{font-family:system-ui,sans-serif;background:#0b0b09;color:#f5f2eb;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px}a{color:#ffc53d}</style></head><body><main><h1>${title}</h1><p>${text}</p><p><a href="/character-factory">Open the AI 3D Character Generator</a></p></main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

const ready = (env) => Boolean(env.DB && env.PACKS && env.MESHY_API_KEY && env.STRIPE_SECRET_KEY);

async function canSell(env, cfg, user) {
  if (!await allowed(env, cfg, 'factory-buy', user.id, 10, HOUR)) return 'Too many tries. Please wait a while and try again.';
  if (!await allowed(env, cfg, 'factory-day', 'site', SITE_DAILY_CAP, 24 * HOUR)) return 'The factory is full for today. Please try again tomorrow.';
  const left = await balance(env);
  if (left != null && left < MIN_BALANCE) return 'The factory is closed for a short while. You haven’t been charged.';
  return null;
}

export async function handleFactory(request, env) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/factory/paid') return paidPage(request);
  const cfg = settings(request, env);
  const session = ready(env) ? await currentSession(request, env, cfg) : null;
  if (pathname === '/api/factory' && request.method === 'GET') {
    if (!session) return reply({ ok: true, signedIn: false, ready: ready(env), jobs: [] });
    const rows = (await env.DB.prepare('SELECT data FROM factory_jobs WHERE user_id = ?1 AND (paid = 1 OR created_at > ?2) ORDER BY created_at DESC LIMIT 40').bind(session.user.id, Date.now() - 24 * HOUR).all()).results;
    return withCookies(reply({ ok: true, signedIn: true, ready: true, jobs: rows.map((r) => view(parse(r))) }), session.renew);
  }
  if (!ready(env)) return reply({ ok: false, message: 'The factory isn’t open yet.' }, 503);
  if (!session) return reply({ ok: false, message: 'Please sign in first.' }, 401);
  if (request.method !== 'GET' && !fromOurSite(request, cfg)) return reply({ ok: false, message: 'Not allowed.' }, 403);
  const { user } = session;

  if (pathname === '/api/factory/checkout' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    if (body.consent !== true) return reply({ ok: false, message: NEEDS_TICK }, 400);
    const kind = body.kind === 'model' ? 'model' : 'character';
    const tier = kind === 'model' ? 'starter' : body.tier === 'game_ready' ? 'game_ready' : 'starter';
    const image = typeof body.image === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(body.image) && body.image.length < MAX_IMAGE * 1.4 ? body.image : null;
    const prompt = clean(body.prompt, 500);
    if (body.image && !image) return reply({ ok: false, message: 'Use a PNG or JPG picture under 4 MB.' }, 400);
    if (!image && prompt.length < 3) return reply({ ok: false, message: 'Describe what you want, or add a picture.' }, 400);
    const busy = await canSell(env, cfg, user);
    if (busy) return reply({ ok: false, message: busy }, 429);
    const job = {
      id: crypto.randomUUID(), kind, prompt: image ? '' : prompt, hasImage: Boolean(image), created: Date.now(),
      name: clean(body.name, 40) || prompt.split(/\s+/).slice(0, 4).join(' ') || (kind === 'model' ? 'My model' : 'My character'),
      style: FACTORY_STYLES.includes(body.style) ? body.style : FACTORY_STYLES[0],
      category: FACTORY_CATEGORIES.includes(body.category) ? body.category : FACTORY_CATEGORIES[0],
      orders: [], steps: [], files: {},
    };
    let url;
    try {
      if (image) await env.PACKS.put(fileKey(job.id, 'input'), image);
      const pack = kind === 'model' ? FACTORY_MODEL : FACTORY_PACKS[tier];
      url = await newCheckout(request, env, job, tier, pack.pence, `Asset Bench AI 3D Character Generator: ${pack.name}`, user);
    } catch (e) {
      console.error('factory checkout failed:', e.message);
      return reply({ ok: false, message: 'The payment page didn’t open. You haven’t been charged.' }, 502);
    }
    // bought Game Ready outright: it includes the Starter steps
    await env.DB.prepare('INSERT INTO factory_jobs (id, user_id, data, created_at) VALUES (?1, ?2, ?3, ?4)').bind(job.id, user.id, JSON.stringify(job), job.created).run();
    return reply({ ok: true, id: job.id, url });
  }

  const m = pathname.match(/^\/api\/factory\/([0-9a-f-]{36})(?:\/(upgrade|retry|refund)|\/file\/([a-z]+\.(?:glb|fbx|png)))?$/);
  if (!m) return reply({ ok: false, message: 'Not found.' }, 404);
  const [, id, action, file] = m;
  const own = await load(env, id, user.id);
  if (!own) return reply({ ok: false, message: 'Not found.' }, 404);

  if (file) {
    const object = own.files[file] && tierOf(own) !== 'none' && (!file.endsWith('.fbx') || tierOf(own) === 'game_ready') ? await env.PACKS.get(fileKey(id, file)) : null;
    if (!object) return reply({ ok: false, message: 'Not found.' }, 404);
    const type = file.endsWith('.png') ? 'image/png' : file.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream';
    return new Response(object.body, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': `attachment; filename="${file}"` } });
  }

  if (request.method === 'DELETE') {
    if (isOpen(own) && tierOf(own) !== 'none') return reply({ ok: false, message: 'It’s still being made. Delete it when it has finished.' }, 409);
    await deleteJobFiles(env, id);
    await env.DB.prepare('DELETE FROM factory_jobs WHERE id = ?1').bind(id).run();
    return reply({ ok: true });
  }

  if (action === 'upgrade' && request.method === 'POST') {
    if ((await request.json().catch(() => ({}))).consent !== true) return reply({ ok: false, message: NEEDS_TICK }, 400);
    if (own.kind !== 'character' || tierOf(own) !== 'starter' || own.steps.find((s) => s.id === 'rig')?.status !== 'done') return reply({ ok: false, message: 'This one can’t be upgraded yet.' }, 409);
    // Meshy only animates a rig it still holds
    if (Date.now() - own.created > 3 * 24 * HOUR) return reply({ ok: false, message: 'Upgrades are open for 3 days after making a character. You haven’t been charged.' }, 409);
    const busy = await canSell(env, cfg, user);
    if (busy) return reply({ ok: false, message: busy }, 429);
    let url;
    const done = await withJob(env, id, async (job) => {
      url = await newCheckout(request, env, job, 'game_ready', FACTORY_PACKS.game_ready.upgradePence, 'Asset Bench AI 3D Character Generator: upgrade to Game Ready', user);
    }).catch((e) => { console.error('factory upgrade failed:', e.message); return null; });
    return done ? reply({ ok: true, url }) : reply({ ok: false, message: 'The payment page didn’t open. You haven’t been charged.' }, 502);
  }

  if (action === 'retry' && request.method === 'POST') {
    if (!await allowed(env, cfg, 'factory-retry', id, 2, 24 * HOUR)) return reply({ ok: false, message: 'That has been tried twice today. Ask for a refund, or try tomorrow.' }, 429);
    const job = await withJob(env, id, async (j) => {
      for (const s of j.steps) if (s.status === 'failed') Object.assign(s, { status: 'waiting', progress: 0, note: undefined, task: undefined });
    });
    return reply(job ? { ok: true, job: view(job) } : { ok: false, message: 'Busy. Try again in a moment.' }, job ? 200 : 409);
  }

  if (action === 'refund' && request.method === 'POST') {
    let problem = null;
    const job = await withJob(env, id, async (j) => {
      const failed = new Set(j.steps.filter((s) => s.status === 'failed').map((s) => s.tier));
      const orders = j.orders.filter((o) => o.status === 'paid' && failed.has(o.tier));
      if (!orders.length) { problem = 'Nothing here has failed.'; return; }
      for (const o of orders) {
        try {
          await stripe(env, 'POST', '/refunds', { payment_intent: o.paymentIntent, reason: 'requested_by_customer' }, { once: `factory-refund-${o.session}` });
          o.status = 'refunded';
          j.steps = j.steps.filter((s) => s.tier !== o.tier);
        } catch (e) {
          console.error('factory refund failed:', e.message);
          problem = 'The refund didn’t go through. Please try again, or contact us.';
        }
      }
    });
    if (!job) return reply({ ok: false, message: 'Busy. Try again in a moment.' }, 409);
    return problem ? reply({ ok: false, message: problem }, 409) : reply({ ok: true, job: view(job) });
  }

  if (!action && request.method === 'GET') {
    const job = await withJob(env, id, async (j) => {
      await checkPayments(env, j);
      await advance(env, j);
    });
    return withCookies(reply({ ok: true, job: view(job ?? own) }), session.renew);
  }
  return reply({ ok: false, message: 'Not found.' }, 404);
}
