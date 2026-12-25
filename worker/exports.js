/**
 * The free export allowance: FREE_EXPORTS a calendar month (UTC) per account, across every tool.
 *   GET  /api/exports          { on, signedIn, limit, left, resets }: on is false until the new plans are switched on
 *   POST /api/exports/start    { id, tool }: may this export be saved? Counts it. 401 sign in, 402 none left
 *   POST /api/exports/finish   { id, ok }: it was saved, or it failed and the export is given back
 * Files never leave the visitor's device: this only ever hears a tool name and an ID the browser made up.
 */
import { FREE_ALLOWANCES } from '../src/shared/config/pricing.js';
import { TOOLS } from '../src/shared/config/tools.js';
import { allowed, currentSession, fromOurSite, mac, reply, settings, withCookies } from './auth.js';
import { newPlansOn, planOf } from './accountPlans.js';

export const FREE_EXPORTS = FREE_ALLOWANCES.exportsPerMonth;
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const REPEAT_MS = HOUR; // the same ID is the same export for this long
const MAX_FAILED = 20; // failed exports given back in a month
const KEEP_MS = 100 * DAY;
export const monthOf = (now) => new Date(now).toISOString().slice(0, 7);
const nextMonth = (now) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
const carryKey = (cfg, user) => mac(cfg.secret, `exports:${user.email_norm}`);
const USED = `((SELECT COUNT(*) FROM exports WHERE user_id = ?1 AND month = ?2 AND counted = 1 AND state != 'failed')
  + COALESCE((SELECT used FROM export_carryover WHERE email_hash = ?3 AND month = ?2), 0))`;

async function usedBy(env, cfg, user, now) {
  return env.DB.prepare(`SELECT ${USED} AS used`).bind(user.id, monthOf(now), await carryKey(cfg, user)).first('used');
}
export async function allowance(env, cfg, user, now = Date.now()) {
  const used = await usedBy(env, cfg, user, now);
  return { limit: FREE_EXPORTS, left: Math.max(0, FREE_EXPORTS - used), resets: nextMonth(now) };
}

/** One statement checks and counts, so exports asked for at the same moment can't pass the limit together. */
export async function startExport(env, cfg, user, { id, tool }, now = Date.now()) {
  const plan = await planOf(env, user.id, now);
  const counted = plan.unlimited || plan.tools.includes(tool) ? 0 : 1;
  const row = await env.DB.prepare(`INSERT INTO exports (user_id, id, tool, month, counted, state, created_at)
    SELECT ?1, ?4, ?5, ?2, ?6, 'started', ?7 WHERE ?6 = 0 OR ${USED} < ?8
    ON CONFLICT (user_id, id) DO UPDATE SET state = 'started', month = excluded.month, counted = excluded.counted, created_at = excluded.created_at
      WHERE exports.state = 'failed' AND exports.tool = excluded.tool
    RETURNING id`).bind(user.id, monthOf(now), await carryKey(cfg, user), id, tool, counted, now, FREE_EXPORTS).first();
  if (row) return { ok: true, counted: Boolean(counted) };
  const same = await env.DB.prepare('SELECT tool, state, created_at FROM exports WHERE user_id = ?1 AND id = ?2').bind(user.id, id).first();
  if (!same || same.state === 'failed') return { ok: false, status: 402 };
  if (same.tool !== tool || now - same.created_at > REPEAT_MS) return { ok: false, status: 409 };
  return { ok: true, counted: false, repeat: true };
}
export async function finishExport(env, user, { id, ok }, now = Date.now()) {
  if (ok) await env.DB.prepare("UPDATE exports SET state = 'done' WHERE user_id = ?1 AND id = ?2 AND state = 'started'").bind(user.id, id).run();
  else {
    await env.DB.prepare(`UPDATE exports SET state = 'failed' WHERE user_id = ?1 AND id = ?2 AND state = 'started'
      AND (SELECT COUNT(*) FROM exports WHERE user_id = ?1 AND month = ?3 AND state = 'failed') < ?4`).bind(user.id, id, monthOf(now), MAX_FAILED).run();
  }
}

/** Before an account is deleted: remembers this month's count, then forgets its exports. */
export async function forgetExports(env, cfg, user, now = Date.now()) {
  const used = await usedBy(env, cfg, user, now);
  const drop = env.DB.prepare('DELETE FROM exports WHERE user_id = ?1').bind(user.id);
  if (!used) return drop.run();
  return env.DB.batch([
    env.DB.prepare('INSERT INTO export_carryover (email_hash, month, used) VALUES (?1, ?2, ?3) ON CONFLICT (email_hash, month) DO UPDATE SET used = MAX(used, excluded.used)').bind(await carryKey(cfg, user), monthOf(now), used),
    drop,
  ]);
}
export async function cleanUpExports(env, now = Date.now()) {
  if (!env.DB) return;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM exports WHERE created_at < ?1').bind(now - KEEP_MS),
    env.DB.prepare('DELETE FROM export_carryover WHERE month < ?1').bind(monthOf(now)),
  ]);
}

export async function handleExports(request, env) {
  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (!newPlansOn(env)) return route === 'GET /api/exports' ? reply({ ok: true, on: false }) : reply({ ok: false, error: 'Not found' }, 404);
  const cfg = settings(request, env);
  const session = await currentSession(request, env, cfg);
  if (route === 'GET /api/exports') {
    if (!session) return reply({ ok: true, on: true, signedIn: false, limit: FREE_EXPORTS, left: FREE_EXPORTS });
    return withCookies(reply({ ok: true, on: true, signedIn: true, ...await allowance(env, cfg, session.user) }), session.renew);
  }
  if (request.method !== 'POST') return reply({ ok: false, error: 'Not found' }, 404);
  if (!session) return reply({ ok: false, error: 'Please sign in first.' }, 401);
  if (!fromOurSite(request, cfg)) return reply({ ok: false, error: 'Please use the site.' }, 403);
  const { user } = session;
  const body = await request.json().catch(() => null);
  const id = String(body?.id ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return reply({ ok: false, error: 'That export wasn’t understood.' }, 400);
  if (route === 'POST /api/exports/finish') {
    await finishExport(env, user, { id, ok: body.ok === true });
    return reply({ ok: true, ...await allowance(env, cfg, user) });
  }
  if (route !== 'POST /api/exports/start') return reply({ ok: false, error: 'Not found' }, 404);
  const tool = TOOLS.find((t) => t.id === body.tool);
  if (!tool) return reply({ ok: false, error: 'That tool wasn’t found.' }, 400);
  if (tool.free) return reply({ ok: true, counted: false });
  if (!await allowed(env, cfg, 'export', user.id, 1000, HOUR)) return reply({ ok: false, error: 'That’s a lot of exports. Please wait a while and try again.' }, 429);
  const r = await startExport(env, cfg, user, { id, tool: tool.id });
  const left = await allowance(env, cfg, user);
  if (r.ok) return reply({ ...r, ...left });
  return reply({ ok: false, error: r.status === 402 ? 'You’ve used your free exports this month.' : 'Please export that again.', ...left }, r.status);
}
