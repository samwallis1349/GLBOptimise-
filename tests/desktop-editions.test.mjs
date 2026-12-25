import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { handleCheckout, handleLicenses, licenceForSession } from '../worker/stripe.js';
import { handleDesktopApi } from '../worker/desktop.js';
import { evalItemMotion, ANIM_PRESETS } from '../src/tools/iso-scene-builder/scene.js';
import { DESKTOP_EDITIONS, DESKTOP_PRICE_GBP, DESKTOP_PRICE_PENCE } from '../src/shared/config/desktopCatalog.js';

function makeKv() {
  const map = new Map();
  return {
    async get(k, type) {
      if (!map.has(k)) return null;
      const v = map.get(k);
      return type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) { map.set(k, String(v)); },
    async delete(k) { map.delete(k); },
  };
}

function makeR2() {
  const map = new Map();
  return {
    async put(key, body, opts = {}) {
      const buf = body instanceof Uint8Array ? body : new Uint8Array(await new Response(body).arrayBuffer());
      map.set(key, { body: buf, size: buf.byteLength, meta: opts });
      return { size: buf.byteLength };
    },
    async get(key) {
      return map.get(key) || null;
    },
  };
}

test('desktop catalog pricing & conservative availability', () => {
  assert.equal(DESKTOP_PRICE_GBP, 9.99);
  assert.equal(DESKTOP_PRICE_PENCE, 999);
  const iso = DESKTOP_EDITIONS.find((e) => e.toolId === 'iso-scene-builder');
  assert.ok(iso);
  assert.equal(iso.status, 'available');
  assert.equal(iso.desktopName, 'Isometric World Animator');
  // Unbuilt tools stay coming-soon until actually built
  const unbuilt = DESKTOP_EDITIONS.filter((e) => e.toolId !== 'iso-scene-builder');
  assert.ok(unbuilt.every((e) => e.status === 'coming-soon'));
});

test('desktop Stripe checkout (£9.99 one-time), tool-scoped licence, reinstallation, release upload & verified download', async () => {
  const kv = makeKv();
  const r2 = makeR2();
  const stripeCalls = [];

  const env = {
    TRIALS: kv,
    PACKS: r2,
    STRIPE_SECRET_KEY: 'sk_test_123456',
    LICENSE_SECRET: 'test-secret',
    API_ADMIN_KEY: 'admin-key-xyz',
    SITE_URL: 'https://www.assetbench.co.uk',
    fetch: async (url, init) => {
      stripeCalls.push({ url, body: init?.body || '' });
      if (url.endsWith('/customers')) {
        return new Response(JSON.stringify({ id: 'cus_desk_1' }), { status: 200 });
      }
      if (url.endsWith('/checkout/sessions')) {
        return new Response(JSON.stringify({ id: 'cs_test_desktop_123456', url: 'https://checkout.stripe.com/c/pay/cs_test_desktop_123456' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    },
  };

  // 1. Checkout creates £9.99 (999 pence GBP) one-time payment for Isometric World Animator
  const checkoutRes = await handleCheckout(
    new Request('https://www.assetbench.co.uk/checkout?plan=desktop&tool=iso-scene-builder'),
    env,
    new Set(['iso-scene-builder', 'optimise-glb']),
  );
  assert.equal(checkoutRes.status, 303);
  const sessCall = stripeCalls.find((c) => c.url.endsWith('/checkout/sessions'));
  assert.ok(sessCall.body.includes('unit_amount%5D=999') || sessCall.body.includes('unit_amount]=999'));
  assert.ok(sessCall.body.includes('mode=payment'));

  // 2. Mint tool-scoped desktop licence
  const { key, record } = await licenceForSession(env, {
    id: 'cs_test_desktop_123456',
    payment_status: 'paid',
    amount_total: 999,
    currency: 'gbp',
    livemode: false,
    metadata: { plan: 'desktop', tool: 'iso-scene-builder', licence_ref: 'ref-iso-desktop-1' },
  });
  assert.equal(record.plan, 'desktop');
  assert.equal(record.tool, 'iso-scene-builder');
  assert.equal(record.limit, 2);

  // 3. Tool-scoped activation rejects wrong tool, activates right tool, and reuses slot on reinstall
  const wrongToolRes = await handleLicenses(new Request('https://www.assetbench.co.uk/api/licenses/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ license_key: key, tool_id: 'optimise-glb', instance_name: 'PC-1', machine_id: 'pc-1' }),
  }), env, 'activate');
  assert.equal(wrongToolRes.status, 400);

  const act1 = await (await handleLicenses(new Request('https://www.assetbench.co.uk/api/licenses/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ license_key: key, tool_id: 'iso-scene-builder', instance_name: 'PC-1', machine_id: 'pc-1' }),
  }), env, 'activate')).json();
  assert.equal(act1.activated, true);
  assert.equal(act1.license_key.activation_usage, 1);

  // Reinstall on same PC reuses slot (still usage 1)
  const reinstall = await (await handleLicenses(new Request('https://www.assetbench.co.uk/api/licenses/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ license_key: key, tool_id: 'iso-scene-builder', instance_name: 'PC-1 Reinstall', machine_id: 'pc-1' }),
  }), env, 'activate')).json();
  assert.equal(reinstall.activated, true);
  assert.equal(reinstall.reinstalled, true);
  assert.equal(reinstall.license_key.activation_usage, 1);

  // 4. Upload installer release via admin API & verify update server + authenticated download
  const fakeExe = new TextEncoder().encode('MZ-ASSETBENCH-WINDOWS-INSTALLER-V1.1.0');
  const sha = crypto.createHash('sha256').update(fakeExe).digest('hex');
  const putUrl = new URL(`https://www.assetbench.co.uk/api/desktop/release?tool=iso-scene-builder&version=1.1.0&sha256=${sha}&filename=AssetBench-Isometric-World-Animator-Setup-1.1.0.exe&notes=Batch+folder+import`);
  const putRes = await handleDesktopApi(new Request(putUrl, {
    method: 'PUT',
    headers: { Authorization: 'Bearer admin-key-xyz' },
    body: fakeExe,
  }), env, putUrl);
  assert.equal(putRes.status, 200);

  const updUrl = new URL('https://www.assetbench.co.uk/api/desktop/updates?tool=iso-scene-builder&version=1.0.0');
  const upd = await (await handleDesktopApi(new Request(updUrl), env, updUrl)).json();
  assert.equal(upd.ok, true);
  assert.equal(upd.available, true);
  assert.equal(upd.latestVersion, '1.1.0');
  assert.equal(upd.sha256, sha);

  // Unauthenticated download is rejected (403)
  const dlUrl = new URL('https://www.assetbench.co.uk/api/desktop/download');
  const denied = await handleDesktopApi(new Request(dlUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tool: 'iso-scene-builder', license_key: 'FAKE-KEY' }),
  }), env, dlUrl);
  assert.equal(denied.status, 403);

  // Valid key holder downloads verified binary with matching SHA-256 header
  const allowed = await handleDesktopApi(new Request(dlUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tool: 'iso-scene-builder', license_key: key }),
  }), env, dlUrl);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('X-Content-SHA256'), sha);
  const bytes = new Uint8Array(await allowed.arrayBuffer());
  assert.deepEqual(bytes, fakeExe);
});

test('isometric world animator motion engine: evaluates all presets cleanly', () => {
  assert.deepEqual(ANIM_PRESETS, ['none', 'float', 'bob', 'sway', 'pulse']);
  assert.deepEqual(evalItemMotion({ anim: 'none' }, 1.2), { dx: 0, dy: 0, scaleMul: 1, rot: 0 });
  const f = evalItemMotion({ anim: 'float', animSpeed: 1, animAmp: 1 }, 0.5);
  assert.ok(Math.abs(f.dy) > 0);
  const s = evalItemMotion({ anim: 'sway', animSpeed: 1, animAmp: 1 }, 0.5);
  assert.ok(Math.abs(s.rot) > 0);
  const p = evalItemMotion({ anim: 'pulse', animSpeed: 1, animAmp: 1 }, 0.25);
  assert.ok(p.scaleMul > 1);
});
