import test from 'node:test';
import assert from 'node:assert/strict';
import { SINGLE_TOOL_PRODUCT_ID, TOOL_DOWNLOADS_LIMIT, TOOL_PRODUCTS } from '../src/shared/config/toolProducts.js';
import { FULL_ACCESS_PRODUCT_ID, LICENSE_PRODUCT_ID, LICENSE_STORE_ID, isUnlocked } from '../src/shared/config/billing.js';
import {
  activateLicense,
  deactivateToolLicense,
  getToolLicenses,
  hasExhaustedToolLicense,
  hasStoredLicense,
  hasToolLicense,
  revalidateStoredLicense,
  spendToolLicenseDownload,
  toolDownloadsLeft,
} from '../src/services/LicenseService.js';

const TOOL_PRODUCT = 555;

/** Fresh browser storage and a fake Lemon Squeezy for each test. */
function setup(respond) {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  globalThis.navigator ??= { userAgent: 'Chrome/1 Windows' };
  const calls = [];
  globalThis.fetch = async (url, { body }) => {
    const action = url.split('/').pop();
    calls.push(action);
    const data = respond(action, Object.fromEntries(body));
    return { ok: !data.error, json: async () => data };
  };
  return calls;
}

const meta = (productId) => ({ store_id: LICENSE_STORE_ID, product_id: productId });

test.beforeEach(() => { TOOL_PRODUCTS['reduce-polys'].productId = TOOL_PRODUCT; });
test.afterEach(() => { TOOL_PRODUCTS['reduce-polys'].productId = null; });

test('a £5 tool key unlocks only its own tool, not the lifetime license', async () => {
  setup(() => ({ activated: true, instance: { id: 'i1' }, meta: meta(TOOL_PRODUCT) }));
  assert.deepEqual(await activateLicense('TOOL-KEY'), { ok: true, toolId: 'reduce-polys' });
  assert.equal(hasToolLicense('reduce-polys'), true);
  assert.equal(hasToolLicense('optimise-glb'), false);
  assert.equal(hasStoredLicense(), false);
});

test('a variant-based tool key unlocks the matching tool', async () => {
  TOOL_PRODUCTS['compress-textures'].variantId = 777;
  try {
    setup(() => ({ activated: true, instance: { id: 'i1' }, meta: { store_id: LICENSE_STORE_ID, variant_id: 777 } }));
    assert.deepEqual(await activateLicense('VARIANT-KEY'), { ok: true, toolId: 'compress-textures' });
    assert.equal(hasToolLicense('compress-textures'), true);
  } finally {
    TOOL_PRODUCTS['compress-textures'].variantId = null;
  }
});

test('a universal single-tool key binds to the activated tool', async () => {
  setup(() => ({ activated: true, instance: { id: 'i1' }, meta: meta(SINGLE_TOOL_PRODUCT_ID) }));
  assert.deepEqual(await activateLicense('UNIVERSAL-KEY', 'model-to-iso-sprites'), { ok: true, toolId: 'model-to-iso-sprites' });
  assert.equal(hasToolLicense('model-to-iso-sprites'), true);
  assert.equal(hasToolLicense('reduce-polys'), false);
});

test('the lifetime key still unlocks everything', async () => {
  setup(() => ({ activated: true, instance: { id: 'i1' }, meta: meta(LICENSE_PRODUCT_ID) }));
  assert.deepEqual(await activateLicense('LIFETIME'), { ok: true, plan: LICENSE_PRODUCT_ID });
  assert.equal(hasStoredLicense(), true);
  assert.deepEqual(getToolLicenses(), []);
});

test('Full Access monthly key unlocks every tool while active and re-locks when cancelled', async () => {
  let active = true;
  setup((action) => {
    if (action === 'activate') return { activated: true, instance: { id: 'i-fa' }, meta: meta(FULL_ACCESS_PRODUCT_ID) };
    if (action === 'validate') return { valid: active, meta: meta(FULL_ACCESS_PRODUCT_ID) };
    return { deactivated: true };
  });
  assert.deepEqual(await activateLicense('FULL-ACCESS-KEY'), { ok: true, plan: FULL_ACCESS_PRODUCT_ID });
  assert.equal(hasStoredLicense(), true);
  assert.equal(isUnlocked('reduce-polys'), true);
  assert.equal(isUnlocked('optimise-glb'), true);

  active = false;
  await revalidateStoredLicense();
  assert.equal(hasStoredLicense(), false);
  assert.equal(isUnlocked('reduce-polys'), false);
});

test('a key for some other product is rejected and handed back', async () => {
  const calls = setup((action) => action === 'activate'
    ? { activated: true, instance: { id: 'i1' }, meta: meta(999) }
    : { deactivated: true });
  assert.equal((await activateLicense('OTHER')).ok, false);
  assert.deepEqual(calls, ['activate', 'deactivate']);
});

test('a refunded tool key locks on re-check; removing frees the activation', async () => {
  let refunded = false;
  const calls = setup((action) => {
    if (action === 'activate') return { activated: true, instance: { id: 'i1' }, meta: meta(TOOL_PRODUCT) };
    if (action === 'validate') return { valid: !refunded, meta: meta(TOOL_PRODUCT) };
    return { deactivated: true };
  });
  await activateLicense('TOOL-KEY');
  await revalidateStoredLicense();
  assert.equal(hasToolLicense('reduce-polys'), true);
  refunded = true;
  await revalidateStoredLicense();
  assert.equal(hasToolLicense('reduce-polys'), false);

  refunded = false;
  await activateLicense('TOOL-KEY-2');
  assert.deepEqual(await deactivateToolLicense('reduce-polys'), { ok: true });
  assert.equal(hasToolLicense('reduce-polys'), false);
  assert.equal(calls.at(-1), 'deactivate');
});

test('a £3 tool key unlocks its tool unlimited forever and never exhausts', async () => {
  setup((action, params) => {
    const key = params.license_key;
    if (action === 'activate') {
      return { activated: true, instance: { id: `inst-${key}` }, license_key: {}, meta: meta(TOOL_PRODUCT) };
    }
    return { deactivated: true };
  });

  assert.equal(TOOL_DOWNLOADS_LIMIT, null);
  assert.deepEqual(await activateLicense('UNLIMITED-1'), { ok: true, toolId: 'reduce-polys' });
  assert.equal(toolDownloadsLeft('reduce-polys'), Infinity);
  assert.equal(hasToolLicense('reduce-polys'), true);
  assert.equal(isUnlocked('reduce-polys'), true, '£3 single-tool key unlocks that tool unlimited');
  assert.equal(isUnlocked('optimise-glb'), false, 'other tools stay locked');
  assert.equal(hasExhaustedToolLicense('reduce-polys'), false);
  assert.equal(spendToolLicenseDownload('reduce-polys'), false, 'unlimited keys never spend downloads');
  assert.equal(hasToolLicense('reduce-polys'), true);
  assert.equal(isUnlocked('reduce-polys'), true);
});

test('a £5 site-wide pack grants 100 downloads across every tool, stacks on top-up, and deactivates cleanly', async () => {
  const {
    SITE_PACK_DOWNLOADS_LIMIT,
    SITE_PACK_PRODUCT_ID,
    hasAccess,
  } = await import('../src/shared/config/billing.js');
  const {
    deactivateSitePackLicense,
    getSitePackLicenses,
    hasExhaustedSitePackLicense,
    hasSitePackLicense,
    sitePackDownloadsLeft,
    spendSitePackDownload,
  } = await import('../src/services/LicenseService.js');

  const spentOnServer = new Map();
  setup((action, params) => {
    const key = params.license_key;
    if (action === 'activate') {
      const used = spentOnServer.get(key) ?? 0;
      return {
        activated: true,
        instance: { id: `inst-${key}` },
        license_key: { downloads_limit: SITE_PACK_DOWNLOADS_LIMIT, downloads_used: used },
        meta: meta(SITE_PACK_PRODUCT_ID),
      };
    }
    if (action === 'spend') {
      const next = Math.min(SITE_PACK_DOWNLOADS_LIMIT, Math.max(spentOnServer.get(key) ?? 0, Number(params.used) || 0) + (Number(params.count) || 1));
      spentOnServer.set(key, next);
      return {
        ok: true,
        spent: true,
        license_key: { downloads_limit: SITE_PACK_DOWNLOADS_LIMIT, downloads_used: next, downloads_remaining: SITE_PACK_DOWNLOADS_LIMIT - next },
        meta: meta(SITE_PACK_PRODUCT_ID),
      };
    }
    return { deactivated: true };
  });

  assert.equal(SITE_PACK_DOWNLOADS_LIMIT, 100);
  assert.deepEqual(await activateLicense('SITEPACK-1'), { ok: true, sitePack: true, downloadsLimit: 100 });
  assert.equal(sitePackDownloadsLeft(), 100);
  assert.equal(hasSitePackLicense(), true);
  assert.equal(hasStoredLicense(), false, 'site pack is finite, not unlimited All Access');
  assert.equal(hasAccess('reduce-polys'), true);
  assert.equal(hasAccess('compress-textures'), true);
  assert.equal(getSitePackLicenses().length, 1);

  // Stack a second £5 pack for 200 total
  assert.deepEqual(await activateLicense('SITEPACK-2'), { ok: true, sitePack: true, downloadsLimit: 100 });
  assert.equal(sitePackDownloadsLeft(), 200);

  for (let i = 0; i < 200; i++) assert.equal(spendSitePackDownload(), true);
  assert.equal(sitePackDownloadsLeft(), 0);
  assert.equal(hasSitePackLicense(), false);
  assert.equal(hasExhaustedSitePackLicense(), true);
  assert.equal(spendSitePackDownload(), false);

  assert.deepEqual(await deactivateSitePackLicense(), { ok: true });
  assert.equal(getSitePackLicenses().length, 0);
});
