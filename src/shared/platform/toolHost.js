/**
 * Shared Platform Abstraction Layer (Browser + AssetBench Windows Desktop Shell).
 *
 * Processing engines and tool UIs import `getToolHost(toolId)` instead of calling
 * browser-only download anchors or Electron IPC directly. When running inside
 * the Windows Desktop Shell (`window.assetbenchDesktop`), every file open, save,
 * project save, local asset library read/write, and settings store executes
 * natively on the user's PC with zero cloud uploads. In the browser it falls
 * back cleanly to standard File inputs, Blob downloads, and localStorage.
 */

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function toUint8Array(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return new Uint8Array(await data.arrayBuffer());
  }
  if (typeof data === 'string') return new TextEncoder().encode(data);
  return new TextEncoder().encode(JSON.stringify(data, null, 2));
}

export function isDesktopRuntime() {
  return typeof window !== 'undefined' && Boolean(window.assetbenchDesktop?.isDesktop);
}

export function getToolHost(toolId) {
  const bridge = typeof window !== 'undefined' ? window.assetbenchDesktop : null;
  const desktop = Boolean(bridge?.isDesktop);

  return {
    toolId,
    isDesktop: desktop,
    platform: desktop ? 'windows-desktop' : 'browser',

    async getAppInfo() {
      if (desktop && bridge.getInfo) return bridge.getInfo();
      return { id: toolId, version: 'web', platform: 'browser', offlineReady: false };
    },

    /**
     * Native file open dialog on Windows Desktop; falls back to an <input type="file">
     * on the browser. Returns an array of standard `File` objects so shared tool code
     * consumes the exact same type on both platforms.
     */
    async openFiles({ accept = '*/*', multiple = true, title = 'Open files', filters = [] } = {}) {
      if (desktop && bridge.openFiles) {
        const picked = await bridge.openFiles({ title, multiple, filters });
        if (!picked?.ok || !Array.isArray(picked.files)) return [];
        return picked.files.map((f) => {
          const bytes = base64ToUint8(f.base64);
          const file = new File([bytes], f.name, { type: f.mime || 'application/octet-stream', lastModified: f.mtime || Date.now() });
          try { Object.defineProperty(file, 'desktopPath', { value: f.path, enumerable: false }); } catch { /* ignore */ }
          return file;
        });
      }
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.multiple = multiple;
        input.style.display = 'none';
        input.addEventListener('change', () => {
          const files = [...(input.files || [])];
          input.remove();
          resolve(files);
        }, { once: true });
        input.addEventListener('cancel', () => { input.remove(); resolve([]); }, { once: true });
        document.body.appendChild(input);
        input.click();
      });
    },

    /** Desktop-only folder batch import; falls back to multi-file picker in browser. */
    async openFolder({ title = 'Import folder of assets', extensions = ['png', 'webp'] } = {}) {
      if (desktop && bridge.importFolder) {
        const picked = await bridge.importFolder({ title, extensions });
        if (!picked?.ok || !Array.isArray(picked.files)) return [];
        return picked.files.map((f) => new File([base64ToUint8(f.base64)], f.name, { type: f.mime || 'application/octet-stream' }));
      }
      return this.openFiles({ accept: extensions.map((e) => `.${e}`).join(','), multiple: true, title });
    },

    /** Native Save As dialog on Windows Desktop; Blob download in browser. */
    async saveFile({ data, suggestedName = 'export.bin', mime = 'application/octet-stream', title = 'Save file', filters = [] } = {}) {
      if (desktop && bridge.saveFile) {
        const bytes = await toUint8Array(data);
        const res = await bridge.saveFile({
          title,
          suggestedName,
          filters,
          base64: bytesToBase64(bytes),
        });
        return { saved: Boolean(res?.ok), canceled: Boolean(res?.canceled), path: res?.path || null, error: res?.error || null };
      }
      const blob = data instanceof Blob ? data : new Blob([await toUint8Array(data)], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = suggestedName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return { saved: true, canceled: false, path: null, error: null };
    },

    /** Save a structured local project file (.isoworld.json / .abproj). */
    async saveProject({ project, suggestedName = `${toolId}.abproj`, extension = 'abproj', label = 'AssetBench Project', currentPath = null } = {}) {
      const jsonText = JSON.stringify(project, null, 2);
      if (desktop && bridge.saveProject) {
        return bridge.saveProject({ suggestedName, extension, label, currentPath, jsonText });
      }
      return this.saveFile({
        data: new Blob([jsonText], { type: 'application/json' }),
        suggestedName,
        mime: 'application/json',
      });
    },

    /** Open a structured local project file (.isoworld.json / .abproj). */
    async openProject({ extension = 'abproj', label = 'AssetBench Project' } = {}) {
      if (desktop && bridge.openProject) {
        return bridge.openProject({ extension, label });
      }
      const files = await this.openFiles({ accept: `.${extension},.json,application/json`, multiple: false, title: `Open ${label}` });
      if (!files.length) return { ok: false, canceled: true };
      try {
        const text = await files[0].text();
        return { ok: true, canceled: false, path: files[0].name, project: JSON.parse(text) };
      } catch (e) {
        return { ok: false, canceled: false, error: `Could not read project file: ${e.message}` };
      }
    },

    /** Local settings store (native JSON file in %APPDATA% on Desktop, localStorage in Browser). */
    settings: {
      async get(key, fallback = null) {
        if (desktop && bridge.settingsGet) {
          const res = await bridge.settingsGet(key);
          return res?.found ? res.value : fallback;
        }
        try {
          const raw = localStorage.getItem(`ab:tool:${toolId}:${key}`);
          return raw == null ? fallback : JSON.parse(raw);
        } catch {
          return fallback;
        }
      },
      async set(key, value) {
        if (desktop && bridge.settingsSet) {
          return bridge.settingsSet(key, value);
        }
        try {
          localStorage.setItem(`ab:tool:${toolId}:${key}`, JSON.stringify(value));
          return { ok: true };
        } catch {
          return { ok: false };
        }
      },
    },

    /** Local persistent asset library (local filesystem folder on Desktop; null in browser so IndexedDB is used). */
    library: desktop && bridge.libraryList ? {
      async list() {
        const res = await bridge.libraryList();
        if (!res?.ok || !Array.isArray(res.items)) return [];
        return res.items.map((item) => ({
          ...item,
          blob: new Blob([base64ToUint8(item.base64)], { type: item.mime || 'image/png' }),
        }));
      },
      async put(record) {
        const bytes = await toUint8Array(record.blob);
        const { blob, bitmap, alpha, url, ...meta } = record;
        return bridge.libraryPut({
          meta: { ...meta, mime: blob?.type || 'image/png' },
          base64: bytesToBase64(bytes),
        });
      },
      async remove(id) {
        return bridge.libraryDelete(id);
      },
      async loadState(name = 'current') {
        const res = await bridge.libraryLoadState(name);
        return res?.ok ? res.state : null;
      },
      async saveState(name, state) {
        return bridge.librarySaveState(name, state);
      },
      async openFolder() {
        return bridge.openDataDir?.();
      },
    } : null,

    /** Central desktop update checker (Desktop only). */
    updates: desktop && bridge.checkUpdates ? {
      check: () => bridge.checkUpdates(),
      downloadAndInstall: (info) => bridge.installUpdate(info),
    } : null,

    /** Licence info & actions (Desktop only). */
    licence: desktop && bridge.licenceStatus ? {
      status: () => bridge.licenceStatus(),
      deactivate: () => bridge.licenceDeactivate(),
      openRecovery: () => bridge.openExternal('https://www.assetbench.co.uk/keys'),
    } : null,
  };
}
