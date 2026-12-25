const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/**
 * Central Desktop Update Checker & SHA-256 Package Verifier.
 *
 * Queries https://www.assetbench.co.uk/api/desktop/updates?tool=<id>&version=<v>.
 * Before launching any downloaded Windows installer, verifies its SHA-256 hash
 * against the signed manifest returned by AssetBench. Local projects, settings,
 * library, and licence in %APPDATA% are never wiped by an update.
 */

const DEFAULT_UPDATE_API = 'https://www.assetbench.co.uk/api/desktop/updates';

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

function createUpdater({
  toolId,
  currentVersion,
  tempDir,
  updateApi = DEFAULT_UPDATE_API,
  fetch = globalThis.fetch,
}) {
  async function checkForUpdates() {
    const url = `${updateApi}?tool=${encodeURIComponent(toolId)}&version=${encodeURIComponent(currentVersion)}`;
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        return { ok: false, available: false, currentVersion, error: data?.error || `Update server returned ${res.status}` };
      }
      const available = Boolean(data.latestVersion && compareSemver(data.latestVersion, currentVersion) > 0);
      return {
        ok: true,
        available,
        currentVersion,
        latestVersion: data.latestVersion || currentVersion,
        releaseNotes: data.releaseNotes || '',
        downloadUrl: data.downloadUrl || null,
        sha256: data.sha256 || null,
        fileName: data.fileName || null,
        bytes: data.bytes || null,
        publishedAt: data.publishedAt || null,
      };
    } catch (e) {
      return { ok: false, available: false, currentVersion, offline: true, error: 'Unable to reach assetbench.co.uk (offline).' };
    }
  }

  /**
   * Downloads an update installer into `tempDir` and verifies its SHA-256 digest.
   * Refuses to return an installer path if the hash does not match.
   */
  async function downloadVerifiedUpdate({ downloadUrl, sha256, fileName, licenseKey }) {
    if (!downloadUrl) return { ok: false, error: 'No update download URL provided.' };
    if (!sha256 || !/^[a-f0-9]{64}$/i.test(sha256)) {
      return { ok: false, error: 'Update refused: missing valid SHA-256 verification digest.' };
    }
    const safeName = String(fileName || `AssetBench-${toolId}-Update.exe`).replace(/[^a-zA-Z0-9._-]/g, '-');
    fs.mkdirSync(tempDir, { recursive: true });
    const destPath = path.join(tempDir, safeName);

    const headers = licenseKey ? { 'X-AssetBench-License': licenseKey } : {};
    const res = await fetch(downloadUrl, { headers });
    if (!res.ok) return { ok: false, error: `Update download failed (HTTP ${res.status}).` };
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(destPath, buf);

    const actual = await sha256File(destPath);
    if (actual !== sha256.toLowerCase()) {
      fs.rmSync(destPath, { force: true });
      return { ok: false, error: `Update package verification failed (SHA-256 mismatch). Download discarded for safety.` };
    }
    return { ok: true, filePath: destPath, sha256: actual, bytes: buf.length };
  }

  return { checkForUpdates, downloadVerifiedUpdate, compareSemver };
}

module.exports = { createUpdater, compareSemver, sha256File };
