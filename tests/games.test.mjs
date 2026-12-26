import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {
  encryptBuildUrl,
  decryptBuildUrl,
  validateExternalBuildUrl,
  markGameSubmissionPaid,
} from '../worker/games.js';

function memoryKv() {
  const store = new Map();
  return {
    async get(key, type) {
      const val = store.get(key) ?? null;
      if (val && type === 'json') return JSON.parse(val);
      return val;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

test('AES-256-GCM build URL encryption round-trips cleanly and blocks SSRF/shorteners', async () => {
  const env = { BUILD_URL_ENCRYPTION_KEY: 'test-key-32-bytes-seed' };
  const plain = 'https://github.com/example/game/releases/download/v1.0/game.zip';
  const enc = await encryptBuildUrl(env, plain);
  assert.ok(enc.startsWith('v1:'));
  assert.ok(!enc.includes('github.com'));
  assert.equal(await decryptBuildUrl(env, enc), plain);

  assert.equal(validateExternalBuildUrl('http://github.com/a.zip').ok, false);
  assert.equal(validateExternalBuildUrl('https://127.0.0.1/evil.zip').ok, false);
  assert.equal(validateExternalBuildUrl('https://bit.ly/short').ok, false);
  assert.equal(validateExternalBuildUrl(plain).ok, true);
});

test('public games catalog, safe /dl/ redirect gateway, £5 submit, and admin approval flow', async () => {
  const env = { TRIALS: memoryKv(), API_ADMIN_KEY: 'admin-secret', GAME_SUBMISSIONS: 'on' };

  // 1. Seeded catalog lists all 12 real LIVE open-source games and NEVER exposes build URLs
  const catRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/games'), env);
  assert.equal(catRes.status, 200);
  const catText = await catRes.text();
  assert.ok(!catText.includes('urlEncrypted'));
  assert.ok(!catText.includes('play0ad.com/download/'));
  const cat = JSON.parse(catText);
  assert.equal(cat.count, 12);

  // 2. /dl/:slug/:platform decrypts in memory and emits 302 redirect to real official releases
  const zeroAdDl = await worker.fetch(new Request('https://www.assetbench.co.uk/dl/0-ad/windows'), env);
  assert.equal(zeroAdDl.status, 302);
  assert.equal(zeroAdDl.headers.get('Location'), 'https://play0ad.com/download/');
  assert.equal(zeroAdDl.headers.get('Referrer-Policy'), 'no-referrer');

  const minDl = await worker.fetch(new Request('https://www.assetbench.co.uk/dl/mindustry/windows'), env);
  assert.equal(minDl.status, 302);
  assert.equal(minDl.headers.get('Location'), 'https://github.com/Anuken/Mindustry/releases/latest');
  assert.equal(minDl.headers.get('Referrer-Policy'), 'no-referrer');

  // 3. Submit a new game + mark paid via webhook helper + admin approve
  const subRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/games/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'indie@example.com',
      studioName: 'Spark Works',
      gameTitle: 'Orbital Drift',
      pitch: 'Zero-G courier racing around derelict orbital rings.',
      genre: 'Action',
      platforms: ['WINDOWS'],
      buildUrl: 'https://github.com/spark/orbital/releases/download/v1.0/orbital.zip',
      buildPlatform: 'WINDOWS',
    }),
  }), env);
  assert.equal(subRes.status, 200);
  const sub = await subRes.json();
  assert.equal(sub.ok, true);
  assert.ok(sub.gameId);

  const paidOk = await markGameSubmissionPaid(env, sub.gameId, { id: 'cs_test_123' });
  assert.equal(paidOk, true);

  // Admin approves -> game becomes LIVE and appears in public catalog
  const unauthAdmin = await worker.fetch(new Request('https://www.assetbench.co.uk/api/games/admin/queue'), env);
  assert.equal(unauthAdmin.status, 401);

  const approveRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/games/admin/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-secret' },
    body: JSON.stringify({ gameId: sub.gameId, decision: 'APPROVE', note: 'Looks great!' }),
  }), env);
  assert.equal(approveRes.status, 200);
  const approved = await approveRes.json();
  assert.equal(approved.game.status, 'LIVE');

  const catAfter = await (await worker.fetch(new Request('https://www.assetbench.co.uk/api/games'), env)).json();
  assert.equal(catAfter.count, 13);
});

test('paid submissions are paused unless GAME_SUBMISSIONS is on', async () => {
  const env = { TRIALS: memoryKv(), STRIPE_SECRET_KEY: 'sk_test_x', fetch: () => assert.fail('Stripe must not be called') };
  const res = await worker.fetch(new Request('https://www.assetbench.co.uk/api/games/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'dev@example.com', studioName: 'Studio', gameTitle: 'Game' }) }), env, {});
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /paused/);
});
