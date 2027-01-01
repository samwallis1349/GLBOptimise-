/**
 * One real Character Factory run on Meshy, with the factory's own steps and no Stripe: SPENDS MESHY CREDITS.
 *   node scripts/factory-real-run.mjs <path to .dev.vars> <output folder>
 * Progress is saved in the folder, so running it again carries on and never starts a step twice.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { advance, stepsFor } from '../worker/api/factory.js';
import { balance } from '../worker/api/autorig.js';

const [vars, out] = process.argv.slice(2);
const key = readFileSync(vars, 'utf8').match(/^MESHY_API_KEY\s*=\s*"?([^"\r\n]+)/m)?.[1];
if (!key) throw new Error('No MESHY_API_KEY in that file');
mkdirSync(out, { recursive: true });
const env = { MESHY_API_KEY: key, PACKS: { put: async (k, v) => writeFileSync(`${out}/${k.split('/').pop()}`, Buffer.from(v)), get: async () => null } };
const state = `${out}/job.json`;
let job;
if (existsSync(state)) job = JSON.parse(readFileSync(state, 'utf8'));
else {
  job = { id: 'sample', kind: 'character', name: 'Adventurer', style: 'Stylised 3D', hasImage: false, orders: [], steps: [], files: {},
    prompt: 'Cheerful young adventurer hero with spiky brown hair, a short red neck scarf, brown leather tunic, dark trousers and sturdy boots' };
  job.steps = stepsFor(job, 'game_ready');
  job.startBalance = await balance(env);
}
const save = () => writeFileSync(state, JSON.stringify(job, null, 2));
save();
console.log('balance at start:', job.startBalance);
let seen = '';
const until = Date.now() + 45 * 60000;
while (job.steps.some((s) => s.status === 'waiting' || s.status === 'running') && Date.now() < until) {
  await advance(env, job);
  save();
  const now = job.steps.map((s) => `${s.id}:${s.status}`).join(' ');
  if (now !== seen) console.log(new Date().toISOString().slice(11, 19), now);
  seen = now;
  await new Promise((r) => setTimeout(r, 8000));
}
const end = await balance(env);
console.log('balance at end:', end, 'spent:', job.startBalance - end);
for (const s of job.steps) console.log(s.id, s.status, s.action ?? '', s.note ?? '');
