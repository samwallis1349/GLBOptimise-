import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import worker from '../worker/index.js';
import {
  __resetLicenseVerificationForTest,
  activateLicense,
  hasStoredLicense,
  hasToolLicense,
  revalidateStoredLicense,
} from '../src/services/LicenseService.js';
import {
  __resetUsesStateForTest,
  freeUsesLeft,
  initUses,
  usesSyncBlocked,
} from '../src/services/UsesService.js';

function memoryKv() {
  const store = new Map();
  return {
    async get(key) { return store.get(key) ?? null; },
    async put(key, value) { store.set(key, value); },
  };
}

test('all gated framed tools include run-beacon.js without data-runs-only', () => {
  const gatedTools = [
    'ai-game-ready-optimiser',
    'alpha-cutout',
    'app-icon-generator',
    'character-workshop',
    'isometric-world-animator',
    'ktx2-texture-encoder',
    'line-studio',
    'mobile-ready-checker',
    'model-splitter',
    'model-to-iso-sprites',
    'motion-forge',
    'palm-bake',
    'rigforge',
    'small-physics-engine',
    'texture-rewrapper',
    'xcassets-generator',
  ];
  for (const slug of gatedTools) {
    const html = fs.readFileSync(path.join('public', 'tools', slug, 'index.html'), 'utf8');
    assert.match(html, /(?:\/tools\/|\.\.\/)run-beacon\.js/, `${slug} must load run-beacon.js`);
    assert.doesNotMatch(html, /run-beacon\.js[^>]*data-runs-only/, `${slug} must not disable gating with data-runs-only`);
  }
  // these two are copied over the ones above at build time
  for (const app of ['palm-bake', 'splitfit']) assert.doesNotMatch(fs.readFileSync(path.join(app, 'index.html'), 'utf8'), /data-runs-only/, app);
  assert.equal(fs.readFileSync('vite.config.js', 'utf8').match(/keepExportCheck\(/g).length, 3, 'defined, and used for both');
  assert.match(fs.readFileSync(path.join('src', 'tools', 'convert-files', 'index.js'), 'utf8'), /run-beacon\.js/);
});

test('App.js enforces DownloadGate and initUses in Desktop Widget mode', () => {
  const appSrc = fs.readFileSync(path.join('src', 'app', 'App.js'), 'utf8');
  const startIdx = appSrc.indexOf('if (widgetWindow)');
  const widgetBlock = appSrc.slice(startIdx, appSrc.indexOf('return;', startIdx) + 10);
  assert.match(widgetBlock, /installDownloadGate\(\)/, 'widgetWindow branch must install DownloadGate');
  assert.match(widgetBlock, /initUses\(\)/, 'widgetWindow branch must sync uses');
  assert.match(widgetBlock, /revalidateStoredLicense\(\)/, 'widgetWindow branch must revalidate stored licenses');
});

test('run-beacon.js redirects direct top-level /tools/<slug>/index.html visits and fails closed when left === null', () => {
  const beaconSrc = fs.readFileSync(path.join('public', 'tools', 'run-beacon.js'), 'utf8');
  assert.match(beaconSrc, /window\.parent === window/, 'checks for top-level escape');
  assert.match(beaconSrc, /window\.location\.replace/, 'redirects top-level visits to gated route');
  assert.match(beaconSrc, /if \(left === null\)[\s\S]*return false;/, 'fails closed until parent replies with uses');
  assert.equal((beaconSrc.match(/!runsOnly && \(ask \|\| left === null\)/g) || []).length, 2, 'both ways of saving are held until the page answers');
});

test('forged localStorage license is rejected on production origin and revoked on 404 validate', async () => {
  const values = new Map();
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevNav = globalThis.navigator;
  const prevLs = globalThis.localStorage;
  const prevFetch = globalThis.fetch;

  try {
    globalThis.window = { dispatchEvent() {} };
    globalThis.location = { hostname: 'www.assetbench.co.uk', pathname: '/reduce-polys' };
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Chrome/130 Windows', onLine: true }, configurable: true });
    globalThis.localStorage = {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    };
    __resetLicenseVerificationForTest();

    // 1. Pasting raw forged JSON without valid server shape is rejected immediately
    values.set('assetbench_license_v1', JSON.stringify({ key: 'FAKE-KEY', valid: true }));
    assert.equal(hasStoredLicense(), false, 'Forged localStorage entry without UUID/checkedAt must be rejected');

    // 2. Even with crafted UUID + checkedAt, HTTP 404 from /api/licenses/validate revokes it
    values.set('assetbench_license_v1', JSON.stringify({
      key: 'FAKE-KEY-2',
      instanceId: '11111111-1111-4111-8111-111111111111',
      valid: true,
      checkedAt: Date.now(),
    }));
    globalThis.fetch = async () => ({
      ok: false,
      status: 404,
      json: async () => ({ valid: false, error: 'license_key not found.' }),
    });
    await revalidateStoredLicense();
    assert.equal(hasStoredLicense(), false, '404 from /api/licenses/validate must revoke forged license');
    assert.equal(JSON.parse(values.get('assetbench_license_v1')).valid, false);

    // 3. Blocking /api/licenses/validate while online disables unverified forged license
    __resetLicenseVerificationForTest();
    values.set('assetbench_tool_licenses_v1', JSON.stringify({
      'reduce-polys': {
        key: 'FAKE-TOOL-KEY',
        instanceId: '22222222-2222-4222-8222-222222222222',
        valid: true,
        checkedAt: Date.now(),
      },
    }));
    globalThis.fetch = async () => { throw new Error('ERR_BLOCKED_BY_CLIENT'); };
    await revalidateStoredLicense();
    assert.equal(hasToolLicense('reduce-polys'), false, 'Blocking /api/licenses/validate while online must lock unverified tool license');
  } finally {
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
    globalThis.localStorage = prevLs;
    globalThis.fetch = prevFetch;
    __resetLicenseVerificationForTest();
  }
});

test('UsesService fails closed on production when /api/uses is blocked, and unlocks once synced', async () => {
  const values = new Map();
  const prevWin = globalThis.window;
  const prevLoc = globalThis.location;
  const prevLs = globalThis.localStorage;
  const prevFetch = globalThis.fetch;

  try {
    globalThis.window = { dispatchEvent() {} };
    globalThis.location = { hostname: 'www.assetbench.co.uk', pathname: '/reduce-polys' };
    globalThis.localStorage = {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    };
    __resetUsesStateForTest();

    // Blocked /api/uses -> 0 free uses (cannot exploit incognito + DevTools block)
    globalThis.fetch = async () => { throw new Error('ERR_BLOCKED_BY_CLIENT'); };
    await initUses(true);
    assert.equal(usesSyncBlocked(), true);
    assert.equal(freeUsesLeft('reduce-polys'), 0);

    // Reachable /api/uses -> normal 3 free uses (minus server count)
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ counts: { 'reduce-polys': 1 } }),
    });
    await initUses(true);
    assert.equal(usesSyncBlocked(), false);
    assert.equal(freeUsesLeft('reduce-polys'), 2);
  } finally {
    globalThis.window = prevWin;
    globalThis.location = prevLoc;
    globalThis.localStorage = prevLs;
    globalThis.fetch = prevFetch;
    __resetUsesStateForTest();
  }
});

test('/api/uses sets HttpOnly cookie backup and preserves counts across cleared localStorage', async () => {
  const env = { TRIALS: memoryKv() };
  const r1 = await worker.fetch(new Request('https://www.assetbench.co.uk/api/uses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
    body: JSON.stringify({ counts: {}, tool: 'reduce-polys' }),
  }), env);
  assert.equal(r1.status, 200);
  const setCookie = r1.headers.get('Set-Cookie') || '';
  assert.match(setCookie, /__ab_uses=/);
  assert.match(setCookie, /HttpOnly/i);
  const cookiePair = setCookie.split(';')[0];

  // Even from a brand new VPN IP + cleared localStorage, the HttpOnly cookie remembers the count
  const r2 = await worker.fetch(new Request('https://www.assetbench.co.uk/api/uses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.99', Cookie: cookiePair },
    body: JSON.stringify({ counts: {} }),
  }), env);
  const data2 = await r2.json();
  assert.equal(data2.counts['reduce-polys'], 1);
});
