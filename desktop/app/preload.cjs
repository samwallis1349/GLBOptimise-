const { contextBridge, ipcRenderer } = require('electron');

// Activation gate bridge
contextBridge.exposeInMainWorld('licence', {
  info: () => ipcRenderer.invoke('licence:info'),
  buy: () => ipcRenderer.invoke('licence:buy'),
  recover: () => ipcRenderer.invoke('licence:recover'),
  activate: (key) => ipcRenderer.invoke('licence:activate', key),
  status: () => ipcRenderer.invoke('licence:status'),
  deactivate: () => ipcRenderer.invoke('licence:deactivate'),
});

// Reusable AssetBench Desktop Shell bridge (consumed by src/shared/platform/toolHost.js)
contextBridge.exposeInMainWorld('assetbenchDesktop', {
  isDesktop: true,
  getInfo: () => ipcRenderer.invoke('desktop:info'),
  openFiles: (opts) => ipcRenderer.invoke('desktop:open-files', opts),
  importFolder: (opts) => ipcRenderer.invoke('desktop:import-folder', opts),
  saveFile: (opts) => ipcRenderer.invoke('desktop:save-file', opts),
  saveProject: (opts) => ipcRenderer.invoke('desktop:save-project', opts),
  openProject: (opts) => ipcRenderer.invoke('desktop:open-project', opts),
  settingsGet: (key) => ipcRenderer.invoke('desktop:settings-get', key),
  settingsSet: (key, value) => ipcRenderer.invoke('desktop:settings-set', { key, value }),
  libraryList: () => ipcRenderer.invoke('desktop:library-list'),
  libraryPut: (payload) => ipcRenderer.invoke('desktop:library-put', payload),
  libraryDelete: (id) => ipcRenderer.invoke('desktop:library-delete', id),
  libraryLoadState: (name) => ipcRenderer.invoke('desktop:library-load-state', name),
  librarySaveState: (name, state) => ipcRenderer.invoke('desktop:library-save-state', { name, state }),
  openDataDir: () => ipcRenderer.invoke('desktop:open-data-dir'),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  checkUpdates: () => ipcRenderer.invoke('desktop:update-check'),
  installUpdate: (info) => ipcRenderer.invoke('desktop:update-install', info),
  licenceStatus: () => ipcRenderer.invoke('licence:status'),
  licenceDeactivate: () => ipcRenderer.invoke('licence:deactivate'),
  onMenuCommand: (handler) => {
    const listener = (_event, cmd) => handler(cmd);
    ipcRenderer.on('desktop:menu-command', listener);
    return () => ipcRenderer.removeListener('desktop:menu-command', listener);
  },
});
