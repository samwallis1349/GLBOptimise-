import type {
  MaterialRecipe,
  SavedProject,
  SavedVariationCollection,
  UserPreferences,
} from '../types.ts';

const DB_NAME = 'AssetBenchMaterialDesignerDB';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_PRESETS = 'presets';
const STORE_COLLECTIONS = 'collections';
const PREFS_KEY = 'assetbench_md_prefs_v1';

const DEFAULT_PREFS: UserPreferences = {
  previewResolution: 512,
  autoRotateSpeed: 0.7,
  defaultShowGrid: true,
  defaultShowGround: true,
  aiModePreference: 'auto',
};

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      previewResolution: parsed.previewResolution === 256 ? 256 : 512,
      autoRotateSpeed:
        typeof parsed.autoRotateSpeed === 'number' && Number.isFinite(parsed.autoRotateSpeed)
          ? Math.min(3, Math.max(0.1, parsed.autoRotateSpeed))
          : DEFAULT_PREFS.autoRotateSpeed,
      defaultShowGrid: parsed.defaultShowGrid !== false,
      defaultShowGround: parsed.defaultShowGround !== false,
      aiModePreference: parsed.aiModePreference === 'local' ? 'local' : 'auto',
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors on lightweight preferences
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PRESETS)) {
        db.createObjectStore(STORE_PRESETS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
        db.createObjectStore(STORE_COLLECTIONS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => {
      db.close();
      resolve((req.result as T[]) || []);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

async function idbDelete(storeName: string, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export const projectManager = {
  async saveProject(project: SavedProject): Promise<void> {
    await idbPut(STORE_PROJECTS, project);
  },

  async listProjects(): Promise<SavedProject[]> {
    const list = await idbGetAll<SavedProject>(STORE_PROJECTS);
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async deleteProject(id: string): Promise<void> {
    await idbDelete(STORE_PROJECTS, id);
  },

  async saveCustomPreset(recipe: MaterialRecipe): Promise<void> {
    await idbPut(STORE_PRESETS, recipe);
  },

  async listCustomPresets(): Promise<MaterialRecipe[]> {
    return idbGetAll<MaterialRecipe>(STORE_PRESETS);
  },

  async deleteCustomPreset(id: string): Promise<void> {
    await idbDelete(STORE_PRESETS, id);
  },

  async saveVariationCollection(collection: SavedVariationCollection): Promise<void> {
    await idbPut(STORE_COLLECTIONS, collection);
  },

  async listVariationCollections(): Promise<SavedVariationCollection[]> {
    const list = await idbGetAll<SavedVariationCollection>(STORE_COLLECTIONS);
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },

  async deleteVariationCollection(id: string): Promise<void> {
    await idbDelete(STORE_COLLECTIONS, id);
  },
};
