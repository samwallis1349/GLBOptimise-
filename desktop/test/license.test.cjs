const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createLicense } = require('../app/license.cjs');
const { createLocalStorage } = require('../app/storage.cjs');
const { createUpdater } = require('../app/updater.cjs');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ab-desktop-test-'));
}

test('desktop licence: tool-scoped activation, machine binding, offline survival & revocation', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'licence.json');
  let serverStatus = 'active';
  let serverTool = 'iso-scene-builder';
  let serverProduct = 'desktop';
  let online = true;
  let lastDeactivated = null;

  const mockFetch = async (url, init) => {
    if (!online) throw new Error('network down');
    const body = JSON.parse(init.body);
    if (url.endsWith('/activate')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          activated: true,
          proof: 'proof.abc',
          instance: { id: 'inst-1', name: body.instance_name },
          license_key: { status: serverStatus, activation_limit: 2, activation_usage: 1 },
          meta: { store_id: 'assetbench', product_id: serverProduct, tool_id: serverTool },
        }),
      };
    }
    if (url.endsWith('/validate')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          valid: serverStatus === 'active',
          license_key: { status: serverStatus, activation_limit: 2, activation_usage: 1 },
          meta: { store_id: 'assetbench', product_id: serverProduct, tool_id: serverTool },
        }),
      };
    }
    if (url.endsWith('/deactivate')) {
      lastDeactivated = body.instance_id;
      return { ok: true, status: 200, json: async () => ({ deactivated: true }) };
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  // Reject wrong tool key and hand back activation slot
  serverTool = 'optimise-glb';
  const lic = createLicense({
    toolId: 'iso-scene-builder',
    productName: 'Isometric World Animator — Windows Edition',
    file,
    machineId: 'machine-a',
    instanceName: 'PC-A',
    fetch: mockFetch,
  });
  const wrongTool = await lic.activate('AAAA-BBBB-CCCC-DDDD');
  assert.equal(wrongTool.ok, false);
  assert.match(wrongTool.error, /different AssetBench Windows Edition/i);
  assert.equal(lastDeactivated, 'inst-1');
  assert.equal(lic.isUnlocked(), false);

  // Reject web plan key (must be desktop edition)
  serverTool = 'iso-scene-builder';
  serverProduct = 'tool';
  const wrongPlan = await lic.activate('AAAA-BBBB-CCCC-DDDD');
  assert.equal(wrongPlan.ok, false);
  assert.match(wrongPlan.error, /web plan/i);
  assert.equal(lic.isUnlocked(), false);

  // Valid desktop tool key activates cleanly
  serverProduct = 'desktop';
  const ok = await lic.activate('AAAA-BBBB-CCCC-DDDD');
  assert.equal(ok.ok, true);
  assert.equal(lic.isUnlocked(), true);
  assert.equal(lic.getStatus().maskedKey, 'AAAA-BBB-••••-••••-DDDD');

  // Copying licence.json to another PC stays locked
  const otherPc = createLicense({
    toolId: 'iso-scene-builder',
    productName: 'Isometric World Animator — Windows Edition',
    file,
    machineId: 'machine-b',
    instanceName: 'PC-B',
    fetch: mockFetch,
  });
  assert.equal(otherPc.isUnlocked(), false);

  // Offline use remains unlocked
  online = false;
  assert.equal(await lic.revalidate({ force: true }), true);
  assert.equal(lic.getStatus().offlineMode, true);

  // Refunded key locks on next online check
  online = true;
  serverStatus = 'refunded';
  assert.equal(await lic.revalidate({ force: true }), false);
  assert.equal(lic.isUnlocked(), false);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('desktop local storage: persists settings, binary asset library, state & cleans temp', () => {
  const dir = tmpDir();
  const store = createLocalStorage(dir);

  assert.equal(store.getSetting('grid').found, false);
  store.setSetting('grid', { tile: 64, snap: 'centre' });
  assert.deepEqual(store.getSetting('grid'), { found: true, value: { tile: 64, snap: 'centre' } });

  const sampleB64 = Buffer.from('fake-png-bytes').toString('base64');
  const put = store.putLibrary({ meta: { id: 'tree_01', name: 'Oak Tree', width: 64, height: 96, mime: 'image/png' }, base64: sampleB64 });
  assert.equal(put.ok, true);
  const listed = store.listLibrary();
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].name, 'Oak Tree');
  assert.equal(listed.items[0].base64, sampleB64);

  store.saveState('current', { tile: 128, items: [{ uid: '1' }] });
  assert.equal(store.loadState('current').state.tile, 128);

  store.deleteLibrary('tree_01');
  assert.equal(store.listLibrary().items.length, 0);

  const tmpFile = path.join(store.tempDir, 'scratch.tmp');
  fs.writeFileSync(tmpFile, 'temp');
  store.clearTemp();
  assert.equal(fs.existsSync(tmpFile), false);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('desktop updater: detects newer semver and enforces SHA-256 package verification', async () => {
  const dir = tmpDir();
  const payload = Buffer.from('verified-windows-installer-binary');
  const goodHash = crypto.createHash('sha256').update(payload).digest('hex');
  const badHash = '0'.repeat(64);

  const mockFetch = async (url) => {
    if (url.includes('/api/desktop/updates')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          latestVersion: '1.1.0',
          releaseNotes: 'Added batch folder import.',
          sha256: goodHash,
          fileName: 'AssetBench-Isometric-World-Animator-Setup-1.1.0.exe',
          downloadUrl: 'https://www.assetbench.co.uk/api/desktop/download?tool=iso-scene-builder',
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength),
    };
  };

  const updater = createUpdater({ toolId: 'iso-scene-builder', currentVersion: '1.0.0', tempDir: dir, fetch: mockFetch });
  const check = await updater.checkForUpdates();
  assert.equal(check.ok, true);
  assert.equal(check.available, true);
  assert.equal(check.latestVersion, '1.1.0');

  // Matching SHA-256 succeeds
  const okDl = await updater.downloadVerifiedUpdate({ downloadUrl: check.downloadUrl, sha256: goodHash, fileName: check.fileName });
  assert.equal(okDl.ok, true);
  assert.equal(fs.existsSync(okDl.filePath), true);

  // Tampered SHA-256 is refused and discarded
  const badDl = await updater.downloadVerifiedUpdate({ downloadUrl: check.downloadUrl, sha256: badHash, fileName: 'tampered.exe' });
  assert.equal(badDl.ok, false);
  assert.match(badDl.error, /SHA-256 mismatch/i);
  assert.equal(fs.existsSync(path.join(dir, 'tampered.exe')), false);

  fs.rmSync(dir, { recursive: true, force: true });
});
