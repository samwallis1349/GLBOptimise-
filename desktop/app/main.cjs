const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, shell } = require('electron');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createLicense } = require('./license.cjs');
const { createLocalStorage } = require('./storage.cjs');
const { createUpdater } = require('./updater.cjs');

/**
 * Reusable AssetBench Windows Desktop Shell.
 *
 * Hosts ANY AssetBench tool built via `desktop/build.mjs` without duplicating
 * the application framework. Provides:
 *  - Tool-scoped offline-capable licence gate (backed by assetbench.co.uk/api/licenses)
 *  - Native Windows file open/save, batch folder import, and local project save/open
 *  - Per-tool local filesystem library & settings under %APPDATA%\AssetBench\<toolId>\
 *  - Central SHA-256 verified update checker & installer launcher
 *  - Native black/carbon/gold Windows desktop chrome & menus
 */

const tool = require('./tool.json');
const TOOL_URL = 'app://tool/index.html';
const GATE_URL = 'app://gate/activate.html';
const roots = { tool: path.join(__dirname, 'tool'), gate: path.join(__dirname, 'gate') };

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.obj': 'text/plain',
  '.json': 'application/json',
  '.zip': 'application/zip',
};

function machineId() {
  let raw = os.hostname();
  try {
    const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true });
    raw = out.match(/MachineGuid\s+REG_SZ\s+(\S+)/)?.[1] ?? raw;
  } catch {
    /* fallback to hostname */
  }
  return crypto.createHash('sha256').update(`assetbench-desktop:${raw}`).digest('hex');
}

function readLocalFilePayload(filePath) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  return {
    name: path.basename(filePath),
    path: filePath,
    size: stat.size,
    mtime: stat.mtimeMs,
    mime: MIME_BY_EXT[ext] || 'application/octet-stream',
    base64: fs.readFileSync(filePath).toString('base64'),
  };
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

let license;
let storage;
let updater;
let win;

function sendMenuCommand(cmd) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('desktop:menu-command', cmd);
  }
}

function serve(request) {
  const { host, pathname } = new URL(request.url);
  const base = roots[host];
  if (!base || (host === 'tool' && !license.isUnlocked())) return new Response('Locked', { status: 403 });
  const file = path.normalize(path.join(base, decodeURIComponent(pathname)));
  if (!file.startsWith(base + path.sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
}

async function runUpdateCheck({ silent = false } = {}) {
  const info = await updater.checkForUpdates();
  if (!info.ok) {
    if (!silent) {
      dialog.showMessageBox(win, {
        type: 'info',
        title: 'AssetBench Updates',
        message: 'Could not check for updates',
        detail: info.error || 'Connect to the internet and try again.',
      });
    }
    return info;
  }
  if (!info.available) {
    if (!silent) {
      dialog.showMessageBox(win, {
        type: 'info',
        title: 'AssetBench Updates',
        message: `${tool.desktopName || tool.name} is up to date`,
        detail: `Installed version: v${info.currentVersion}\nYour local projects, library and settings are preserved automatically on every update.`,
      });
    }
    return info;
  }

  const { response } = await dialog.showMessageBox(win, {
    type: 'info',
    title: `Update Available — v${info.latestVersion}`,
    buttons: ['Download & Install Update', 'View on AssetBench', 'Later'],
    defaultId: 0,
    message: `${tool.desktopName || tool.name} v${info.latestVersion} is available`,
    detail: `Current version: v${info.currentVersion}\n\nWhat's new:\n${info.releaseNotes || 'Bug fixes and performance improvements.'}\n\nThe update installer is SHA-256 verified before running. Your local projects, asset library, and settings stay intact.`,
  });

  if (response === 1) {
    shell.openExternal('https://www.assetbench.co.uk/desktop');
  } else if (response === 0 && info.downloadUrl) {
    const dl = await updater.downloadVerifiedUpdate({
      downloadUrl: info.downloadUrl,
      sha256: info.sha256,
      fileName: info.fileName,
    });
    if (!dl.ok) {
      dialog.showErrorBox('Update verification failed', dl.error);
      return { ...info, installError: dl.error };
    }
    await shell.openPath(dl.filePath);
    app.quit();
  }
  return info;
}

async function showLicenceStatus() {
  const st = license.getStatus();
  if (!st.unlocked) {
    dialog.showMessageBox(win, {
      type: 'info',
      title: 'Licence Status',
      message: `${tool.desktopName || tool.name} is not activated`,
      detail: 'Enter your £9.99 Windows Edition licence key on the activation screen.',
    });
    return;
  }
  dialog.showMessageBox(win, {
    type: 'info',
    title: 'Licence Status',
    message: `${tool.desktopName || tool.name} — Windows Edition`,
    detail: [
      `Status: Active (${st.offlineMode ? 'Offline mode' : 'Verified online'})`,
      `Key: ${st.maskedKey}`,
      `PC slots used: ${st.activationUsage} of ${st.activationLimit}`,
      `Version: v${tool.version}`,
      `Local data folder: ${storage.rootDir}`,
    ].join('\n'),
  });
}

async function removeLicence() {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Remove licence', 'Cancel'],
    defaultId: 1,
    message: 'Remove this Windows Edition licence from this PC?',
    detail: 'This frees your activation slot so you can reinstall or move the app to another Windows PC. Your local projects and asset library remain safely on disk.',
  });
  if (response !== 0) return;
  const result = await license.deactivate();
  if (!result.ok) {
    dialog.showErrorBox('Could not remove licence', result.error);
    return;
  }
  buildMenu();
  win.loadURL(GATE_URL);
}

function buildMenu() {
  const unlocked = license.isUnlocked();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', enabled: unlocked, click: () => sendMenuCommand('open-project') },
        { label: 'Save Project…', accelerator: 'CmdOrCtrl+S', enabled: unlocked, click: () => sendMenuCommand('save-project') },
        { type: 'separator' },
        { label: 'Import Assets…', accelerator: 'CmdOrCtrl+I', enabled: unlocked, click: () => sendMenuCommand('import-assets') },
        { label: 'Import Folder (Batch)…', enabled: unlocked, click: () => sendMenuCommand('import-folder') },
        { label: 'Export PNG As…', accelerator: 'CmdOrCtrl+E', enabled: unlocked, click: () => sendMenuCommand('export-png') },
        { type: 'separator' },
        { label: 'Open Local Library Folder', click: () => shell.openPath(storage.rootDir) },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Licence',
      submenu: [
        { label: 'Licence Status…', click: showLicenceStatus },
        { label: `Buy ${tool.desktopName || tool.name} (£9.99)…`, click: () => shell.openExternal(tool.buyUrl) },
        { label: 'Recover Lost Licence Key…', click: () => shell.openExternal(tool.recoveryUrl || 'https://www.assetbench.co.uk/keys') },
        { type: 'separator' },
        { label: 'Remove Licence from This PC…', enabled: unlocked, click: removeLicence },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Check for Updates…', click: () => runUpdateCheck({ silent: false }) },
        { label: 'AssetBench Desktop Editions…', click: () => shell.openExternal('https://www.assetbench.co.uk/desktop') },
        { type: 'separator' },
        {
          label: `About ${tool.desktopName || tool.name}`,
          click: () => dialog.showMessageBox(win, {
            type: 'info',
            title: `About ${tool.desktopName || tool.name}`,
            message: `${tool.desktopName || tool.name} — Windows Edition`,
            detail: `Version ${tool.version}\nAssetBench Local Desktop Engine\nWindows 10 & Windows 11 (64-bit)\n\nhttps://www.assetbench.co.uk/desktop`,
          }),
        },
      ],
    },
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0d0d0b',
    title: `${tool.desktopName || tool.name} — Windows Edition · AssetBench`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://')) {
      event.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  win.loadURL(license.isUnlocked() ? TOOL_URL : GATE_URL);
}

app.whenReady().then(() => {
  const dataRoot = path.join(app.getPath('appData'), 'AssetBench', tool.id);
  storage = createLocalStorage(dataRoot);
  license = createLicense({
    toolId: tool.id,
    productName: `${tool.desktopName || tool.name} — Windows Edition`,
    file: path.join(dataRoot, 'licence.json'),
    machineId: machineId(),
    instanceName: `${tool.desktopName || tool.name} on ${os.hostname()}`,
    apiBase: tool.licenseApiBase || 'https://www.assetbench.co.uk/api/licenses',
  });
  updater = createUpdater({
    toolId: tool.id,
    currentVersion: tool.version || '1.0.0',
    tempDir: storage.tempDir,
    updateApi: tool.updateApi || 'https://www.assetbench.co.uk/api/desktop/updates',
  });

  protocol.handle('app', serve);

  // ── Activation Gate IPC ──
  ipcMain.handle('licence:info', () => ({
    id: tool.id,
    name: tool.desktopName || tool.name,
    version: tool.version || '1.0.0',
    buyUrl: tool.buyUrl,
    recoveryUrl: tool.recoveryUrl || 'https://www.assetbench.co.uk/keys',
    priceLabel: '£9.99',
  }));
  ipcMain.handle('licence:buy', () => shell.openExternal(tool.buyUrl));
  ipcMain.handle('licence:recover', () => shell.openExternal(tool.recoveryUrl || 'https://www.assetbench.co.uk/keys'));
  ipcMain.handle('licence:status', () => license.getStatus());
  ipcMain.handle('licence:deactivate', async () => {
    const res = await license.deactivate();
    if (res.ok) {
      buildMenu();
      win.loadURL(GATE_URL);
    }
    return res;
  });
  ipcMain.handle('licence:activate', async (_event, key) => {
    const result = await license.activate(key);
    if (result.ok) {
      buildMenu();
      win.loadURL(TOOL_URL);
    }
    return result;
  });

  // ── Native Desktop Platform IPC (consumed by src/shared/platform/toolHost.js) ──
  ipcMain.handle('desktop:info', () => ({
    id: tool.id,
    name: tool.desktopName || tool.name,
    version: tool.version || '1.0.0',
    platform: 'windows-desktop',
    offlineReady: true,
    dataDir: storage.rootDir,
  }));

  ipcMain.handle('desktop:open-files', async (_e, { title, multiple = true, filters = [] } = {}) => {
    if (!license.isUnlocked()) return { ok: false, error: 'Locked' };
    const res = await dialog.showOpenDialog(win, {
      title: title || 'Select Files',
      properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: filters.length ? [...filters, { name: 'All Files', extensions: ['*'] }] : undefined,
    });
    if (res.canceled || !res.filePaths.length) return { ok: true, canceled: true, files: [] };
    return { ok: true, canceled: false, files: res.filePaths.map(readLocalFilePayload) };
  });

  ipcMain.handle('desktop:import-folder', async (_e, { title, extensions = ['png', 'webp'] } = {}) => {
    if (!license.isUnlocked()) return { ok: false, error: 'Locked' };
    const res = await dialog.showOpenDialog(win, {
      title: title || 'Select Asset Folder',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths.length) return { ok: true, canceled: true, files: [] };
    const allowed = new Set(extensions.map((ext) => `.${String(ext).replace(/^\./, '').toLowerCase()}`));
    const folder = res.filePaths[0];
    const files = [];
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if (allowed.size && !allowed.has(path.extname(entry.name).toLowerCase())) continue;
      files.push(readLocalFilePayload(path.join(folder, entry.name)));
      if (files.length >= 250) break;
    }
    return { ok: true, canceled: false, folder, files };
  });

  ipcMain.handle('desktop:save-file', async (_e, { title, suggestedName, filters = [], base64 } = {}) => {
    if (!license.isUnlocked()) return { ok: false, error: 'Locked' };
    const res = await dialog.showSaveDialog(win, {
      title: title || 'Save File',
      defaultPath: path.join(app.getPath('documents'), suggestedName || 'export.bin'),
      filters: filters.length ? filters : undefined,
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, Buffer.from(base64 || '', 'base64'));
    return { ok: true, canceled: false, path: res.filePath };
  });

  ipcMain.handle('desktop:save-project', async (_e, { suggestedName, extension = 'abproj', label = 'AssetBench Project', currentPath, jsonText } = {}) => {
    if (!license.isUnlocked()) return { ok: false, error: 'Locked' };
    let target = currentPath;
    if (!target) {
      const res = await dialog.showSaveDialog(win, {
        title: `Save ${label}`,
        defaultPath: path.join(storage.projectsDir, suggestedName || `project.${extension}`),
        filters: [{ name: label, extensions: [extension, 'json'] }],
      });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      target = res.filePath;
    }
    fs.writeFileSync(target, String(jsonText || '{}'), 'utf8');
    return { ok: true, canceled: false, path: target };
  });

  ipcMain.handle('desktop:open-project', async (_e, { extension = 'abproj', label = 'AssetBench Project' } = {}) => {
    if (!license.isUnlocked()) return { ok: false, error: 'Locked' };
    const res = await dialog.showOpenDialog(win, {
      title: `Open ${label}`,
      defaultPath: storage.projectsDir,
      properties: ['openFile'],
      filters: [{ name: label, extensions: [extension, 'json'] }],
    });
    if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
    try {
      const filePath = res.filePaths[0];
      const project = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return { ok: true, canceled: false, path: filePath, project };
    } catch (e) {
      return { ok: false, canceled: false, error: `Could not open project: ${e.message}` };
    }
  });

  ipcMain.handle('desktop:settings-get', (_e, key) => storage.getSetting(key));
  ipcMain.handle('desktop:settings-set', (_e, { key, value }) => storage.setSetting(key, value));
  ipcMain.handle('desktop:library-list', () => (license.isUnlocked() ? storage.listLibrary() : { ok: false, items: [] }));
  ipcMain.handle('desktop:library-put', (_e, payload) => (license.isUnlocked() ? storage.putLibrary(payload) : { ok: false }));
  ipcMain.handle('desktop:library-delete', (_e, id) => (license.isUnlocked() ? storage.deleteLibrary(id) : { ok: false }));
  ipcMain.handle('desktop:library-load-state', (_e, name) => (license.isUnlocked() ? storage.loadState(name) : { ok: false, state: null }));
  ipcMain.handle('desktop:library-save-state', (_e, { name, state }) => (license.isUnlocked() ? storage.saveState(name, state) : { ok: false }));
  ipcMain.handle('desktop:open-data-dir', () => shell.openPath(storage.rootDir));
  ipcMain.handle('desktop:open-external', (_e, url) => (/^https?:\/\//i.test(String(url)) ? shell.openExternal(url) : null));
  ipcMain.handle('desktop:update-check', () => runUpdateCheck({ silent: false }));
  ipcMain.handle('desktop:update-install', (_e, info) => updater.downloadVerifiedUpdate(info));

  buildMenu();
  createWindow();

  // Periodic background licence verification + silent update check (never disrupts offline users).
  license.revalidate().then((unlocked) => {
    buildMenu();
    if (!unlocked && win && !win.webContents.getURL().startsWith(GATE_URL)) {
      win.loadURL(GATE_URL);
    }
  });
  setTimeout(() => { if (license.isUnlocked()) runUpdateCheck({ silent: true }).catch(() => {}); }, 8000);
});

app.on('before-quit', () => {
  storage?.clearTemp();
});

app.on('window-all-closed', () => app.quit());
