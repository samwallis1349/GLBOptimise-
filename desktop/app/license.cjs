const fs = require('node:fs');
const path = require('node:path');

/**
 * AssetBench Windows Desktop Licence Manager (runs exclusively in Electron main process).
 *
 * Talks directly to AssetBench's own Stripe-backed licence API:
 *   POST https://www.assetbench.co.uk/api/licenses/{activate|validate|deactivate}
 *
 * Security & UX guarantees:
 *  - Tool-scoped: only unlocks the exact `toolId` this desktop edition was built for
 *    (requires meta.store_id === 'assetbench', meta.product_id === 'desktop', meta.tool_id === toolId).
 *  - Machine-bound: stored licence is tied to the hashed Windows MachineGuid so copying
 *    licence.json to another PC stays locked.
 *  - Offline friendly: requires online activation once, then runs offline indefinitely
 *    while periodically revalidating whenever internet access is available (every launch
 *    or 7-day cadence). Refunds or revoked keys lock cleanly on the next online check.
 *  - Supports reinstallation on the same PC, device limits (2 PCs), deactivation, and
 *    key recovery via https://www.assetbench.co.uk/keys.
 */

const DEFAULT_LICENSE_API = 'https://www.assetbench.co.uk/api/licenses';
const REVALIDATE_INTERVAL_MS = 7 * 24 * 3600 * 1000;

function friendlyError(message) {
  if (/activation limit/i.test(message || '')) {
    return 'This licence key is already active on 2 PCs. Open the app on an existing PC and choose Licence → Remove licence from this PC, then try again.';
  }
  if (/not found/i.test(message || '')) {
    return "That licence key wasn't recognised. Copy it exactly as shown on your receipt or at assetbench.co.uk/keys.";
  }
  if (/no longer active|refund|disput|disabled|expired/i.test(message || '')) {
    return 'This licence key is no longer active.';
  }
  return message || 'That licence key is not valid for this Windows Edition.';
}

function createLicense({
  toolId,
  productName,
  file,
  machineId,
  instanceName,
  apiBase = DEFAULT_LICENSE_API,
  storeId = 'assetbench',
  fetch = globalThis.fetch,
}) {
  function read() {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  function write(data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  }

  function clear() {
    fs.rmSync(file, { force: true });
  }

  async function post(action, body) {
    const response = await fetch(`${apiBase.replace(/\/$/, '')}/${action}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  }

  /** Strict tool-scoped desktop match (never lets one tool key unlock another tool). */
  function isThisDesktopTool(meta) {
    if (!meta || meta.store_id !== storeId) return false;
    if (meta.product_id !== 'desktop') return false;
    return Boolean(toolId && meta.tool_id === toolId);
  }

  function isUnlocked() {
    const stored = read();
    return Boolean(
      stored?.key &&
      stored.valid === true &&
      stored.plan === 'desktop' &&
      stored.toolId === toolId &&
      stored.machineId === machineId
    );
  }

  function getStatus() {
    const stored = read();
    if (!isUnlocked()) {
      return { unlocked: false, toolId, productName };
    }
    return {
      unlocked: true,
      toolId,
      productName,
      maskedKey: `${stored.key.slice(0, 8)}-••••-••••-${stored.key.slice(-4)}`,
      activatedAt: stored.activatedAt || null,
      checkedAt: stored.checkedAt || null,
      activationLimit: stored.activationLimit || 2,
      activationUsage: stored.activationUsage || 1,
      offlineMode: Boolean(stored.lastCheckOffline),
    };
  }

  async function activate(licenseKey) {
    const key = String(licenseKey || '').trim().toUpperCase();
    if (!key) return { ok: false, error: 'Enter your licence key.' };
    if (isUnlocked() && read()?.key === key) return { ok: true, status: getStatus() };

    let result;
    try {
      result = await post('activate', {
        license_key: key,
        instance_name: instanceName,
        tool_id: toolId,
        machine_id: machineId,
      });
    } catch {
      return { ok: false, error: 'Could not reach assetbench.co.uk to activate. Check your internet connection and try again.' };
    }

    if (!result.ok || !result.data?.activated) {
      return { ok: false, error: friendlyError(result.data?.error) };
    }

    const instanceId = result.data.instance?.id ?? null;
    if (!isThisDesktopTool(result.data.meta)) {
      if (instanceId) post('deactivate', { license_key: key, instance_id: instanceId }).catch(() => {});
      const isWebKey = result.data.meta?.product_id && result.data.meta.product_id !== 'desktop';
      return {
        ok: false,
        error: isWebKey
          ? `That key is for a web plan, not ${productName}. Enter your ${productName} Windows Edition key (£9.99 one-time purchase).`
          : `That key is for a different AssetBench Windows Edition. Enter the key from your ${productName} receipt.`,
      };
    }

    const now = Date.now();
    write({
      key,
      instanceId,
      plan: 'desktop',
      toolId,
      machineId,
      valid: true,
      proof: result.data.proof || null,
      activationLimit: result.data.license_key?.activation_limit ?? 2,
      activationUsage: result.data.license_key?.activation_usage ?? 1,
      activatedAt: now,
      checkedAt: now,
      lastCheckOffline: false,
    });
    return { ok: true, status: getStatus() };
  }

  /** Periodic background validation — never locks out legitimate offline users. */
  async function revalidate({ force = false } = {}) {
    const stored = read();
    if (!stored?.key || stored.machineId !== machineId) return isUnlocked();
    const age = Date.now() - (Number(stored.checkedAt) || 0);
    if (!force && age < REVALIDATE_INTERVAL_MS && stored.valid === true) {
      return isUnlocked();
    }
    try {
      const payload = { license_key: stored.key, tool_id: toolId };
      if (stored.instanceId) payload.instance_id = stored.instanceId;
      const result = await post('validate', payload);
      if (typeof result.data?.valid === 'boolean') {
        const stillValid = result.data.valid && isThisDesktopTool(result.data.meta);
        write({
          ...stored,
          valid: stillValid,
          proof: result.data.proof || stored.proof || null,
          activationLimit: result.data.license_key?.activation_limit ?? stored.activationLimit ?? 2,
          activationUsage: result.data.license_key?.activation_usage ?? stored.activationUsage ?? 1,
          checkedAt: Date.now(),
          lastCheckOffline: false,
        });
      }
    } catch {
      // Offline: preserve existing valid local activation so users can work offline.
      write({ ...stored, lastCheckOffline: true });
    }
    return isUnlocked();
  }

  async function deactivate() {
    const stored = read();
    if (!stored?.key) return { ok: true };
    if (!stored.instanceId || stored.machineId !== machineId) {
      clear();
      return { ok: true };
    }
    let result;
    try {
      result = await post('deactivate', { license_key: stored.key, instance_id: stored.instanceId });
    } catch {
      return { ok: false, error: 'Could not reach assetbench.co.uk. Connect to the internet to free this activation slot.' };
    }
    if (!result.data?.deactivated && !/not found/i.test(result.data?.error || '')) {
      return { ok: false, error: result.data?.error || 'Could not remove licence from this PC.' };
    }
    clear();
    return { ok: true };
  }

  return { isUnlocked, getStatus, activate, revalidate, deactivate, REVALIDATE_INTERVAL_MS };
}

module.exports = { createLicense, DEFAULT_LICENSE_API, REVALIDATE_INTERVAL_MS };
