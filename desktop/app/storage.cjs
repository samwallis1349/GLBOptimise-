const fs = require('node:fs');
const path = require('node:path');

/**
 * Local per-tool storage for AssetBench Windows Desktop Editions.
 * Stores everything inside %APPDATA%\AssetBench\<toolId>\ so local projects,
 * settings, and asset libraries survive version updates untouched.
 */

function safeId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function createLocalStorage(rootDir) {
  const settingsFile = path.join(rootDir, 'settings.json');
  const libraryDir = path.join(rootDir, 'library');
  const libraryIndexFile = path.join(libraryDir, 'index.json');
  const stateDir = path.join(rootDir, 'state');
  const projectsDir = path.join(rootDir, 'projects');
  const tempDir = path.join(rootDir, 'temp');

  for (const dir of [rootDir, libraryDir, stateDir, projectsDir, tempDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  function readJson(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return fallback;
    }
  }

  function writeJsonAtomic(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }

  // ── Settings ──
  function getSetting(key) {
    const all = readJson(settingsFile, {});
    if (!Object.prototype.hasOwnProperty.call(all, key)) return { found: false, value: null };
    return { found: true, value: all[key] };
  }

  function setSetting(key, value) {
    const all = readJson(settingsFile, {});
    all[String(key)] = value;
    writeJsonAtomic(settingsFile, all);
    return { ok: true };
  }

  // ── Local Asset Library ──
  function listLibrary() {
    const index = readJson(libraryIndexFile, []);
    const out = [];
    for (const entry of index) {
      const id = safeId(entry?.id);
      if (!id) continue;
      const ext = entry.mime === 'image/webp' ? 'webp' : 'png';
      const assetPath = path.join(libraryDir, `${id}.${ext}`);
      if (!fs.existsSync(assetPath)) continue;
      const base64 = fs.readFileSync(assetPath).toString('base64');
      out.push({ ...entry, base64 });
    }
    return { ok: true, items: out };
  }

  function putLibrary({ meta, base64 }) {
    const id = safeId(meta?.id);
    if (!id || !base64) return { ok: false, error: 'Invalid library asset.' };
    const ext = meta.mime === 'image/webp' ? 'webp' : 'png';
    const assetPath = path.join(libraryDir, `${id}.${ext}`);
    fs.writeFileSync(assetPath, Buffer.from(base64, 'base64'));
    const index = readJson(libraryIndexFile, []).filter((x) => x.id !== id);
    index.unshift({ ...meta, id });
    writeJsonAtomic(libraryIndexFile, index);
    return { ok: true, id };
  }

  function deleteLibrary(id) {
    const clean = safeId(id);
    if (!clean) return { ok: false };
    const index = readJson(libraryIndexFile, []);
    const next = index.filter((x) => x.id !== clean);
    writeJsonAtomic(libraryIndexFile, next);
    for (const ext of ['png', 'webp', 'bin']) {
      fs.rmSync(path.join(libraryDir, `${clean}.${ext}`), { force: true });
    }
    return { ok: true };
  }

  // ── Autosaved Workspace State ──
  function loadState(name = 'current') {
    const clean = safeId(name) || 'current';
    const f = path.join(stateDir, `${clean}.json`);
    if (!fs.existsSync(f)) return { ok: true, state: null };
    return { ok: true, state: readJson(f, null) };
  }

  function saveState(name = 'current', state = {}) {
    const clean = safeId(name) || 'current';
    writeJsonAtomic(path.join(stateDir, `${clean}.json`), state);
    return { ok: true };
  }

  // ── Temp cleanup ──
  function clearTemp() {
    try {
      for (const entry of fs.readdirSync(tempDir)) {
        fs.rmSync(path.join(tempDir, entry), { recursive: true, force: true });
      }
    } catch { /* ignore */ }
  }

  return {
    rootDir,
    projectsDir,
    libraryDir,
    tempDir,
    getSetting,
    setSetting,
    listLibrary,
    putLibrary,
    deleteLibrary,
    loadState,
    saveState,
    clearTemp,
  };
}

module.exports = { createLocalStorage };
