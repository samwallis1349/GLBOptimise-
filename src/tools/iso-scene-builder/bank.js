import { getToolHost } from '../../shared/platform/toolHost.js';

/**
 * Dual-platform object bank & scene persistence.
 * - Windows Desktop Edition: stores assets & scene state directly inside the
 *   local user data folder (%APPDATA%/AssetBench/iso-scene-builder/library/)
 *   via the sandboxed Electron bridge. Zero browser quota limits, zero uploads.
 * - Browser Edition: stores assets & scene state in IndexedDB on this device.
 */

const DB_NAME = 'assetbench-iso-scene';
const DB_VERSION = 1;
const OBJECTS = 'objects';
const SCENES = 'scenes';

let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(OBJECTS)) db.createObjectStore(OBJECTS, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(SCENES)) db.createObjectStore(SCENES);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => { dbPromise = null; throw error; });
  }
  return dbPromise;
}

async function run(store, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function desktopLib() {
  return getToolHost('iso-scene-builder').library;
}

/** { id, name, blob, width, height, anchorX, anchorY, added } */
export const listObjects = () => {
  const lib = desktopLib();
  return lib ? lib.list() : run(OBJECTS, 'readonly', (s) => s.getAll());
};

export const putObject = (record) => {
  const lib = desktopLib();
  return lib ? lib.put(record) : run(OBJECTS, 'readwrite', (s) => s.put(record));
};

export const deleteObject = (id) => {
  const lib = desktopLib();
  return lib ? lib.remove(id) : run(OBJECTS, 'readwrite', (s) => s.delete(id));
};

export const loadScene = () => {
  const lib = desktopLib();
  return lib ? lib.loadState('current') : run(SCENES, 'readonly', (s) => s.get('current'));
};

export const saveScene = (scene) => {
  const lib = desktopLib();
  return lib ? lib.saveState('current', scene) : run(SCENES, 'readwrite', (s) => s.put(scene, 'current'));
};
