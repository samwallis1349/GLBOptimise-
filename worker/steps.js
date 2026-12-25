/** Daily totals for each step from opening a tool to paying (src/shared/config/steps.js). Lives in the UsageCounter. */
import { STEPS } from '../src/shared/config/steps.js';

const NAMES = new Set(STEPS.map(([id]) => id));
const ALREADY = { open: 'tool_opened', run: 'file_loaded' }; // the counter's own daily totals for these two
const stub = (env) => env.USAGE.get(env.USAGE.idFromName('site'));

/** Adds one. Counting must never stop a payment or a request, so it never throws. */
export async function countStep(env, step, visitor = null) {
  if (!env.USAGE) return;
  try {
    await stub(env).fetch('https://usage/step', { method: 'POST', body: JSON.stringify({ step, visitor }) });
  } catch (e) { console.error('step not counted:', e.message); }
}
/** { since, days, steps: { tool_opened: n, … } }, or null when there's no counter. */
export async function readSteps(env, days = 30) {
  if (!env.USAGE) return null;
  try { return await (await stub(env).fetch(`https://usage/steps?days=${days}`)).json(); } catch { return null; }
}

// ── Inside the counter ──
export async function addStep(storage, step, now = Date.now()) {
  if (!NAMES.has(step)) return false;
  const date = new Date(now).toISOString().slice(0, 10);
  if (!await storage.get('steps_since')) await storage.put('steps_since', date);
  const key = `step:${date}:${step}`;
  await storage.put(key, ((await storage.get(key)) ?? 0) + 1);
  return true;
}
/** Every step over the same days, starting no earlier than the day the new steps were first counted. */
export async function sumSteps(storage, days, now = Date.now()) {
  const since = await storage.get('steps_since') ?? null;
  const steps = Object.fromEntries(STEPS.map(([id]) => [id, 0]));
  if (!since) return { since, days, steps };
  const from = [since, new Date(now - (days - 1) * 86_400_000).toISOString().slice(0, 10)].sort().at(-1);
  for (const prefix of ['step:', 'day:']) {
    for (const [key, n] of await storage.list({ prefix })) {
      const [kind, date, name] = key.split(':');
      const step = kind === 'step' ? name : kind === 'day' ? ALREADY[name] : null;
      if (step in steps && date >= from) steps[step] += Number(n) || 0;
    }
  }
  return { since, days, steps };
}
