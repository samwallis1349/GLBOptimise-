// Minimal observable store. No framework — just a plain object with
// change notification, since the whole app is a handful of panels
// reacting to a single source of truth.

import { DEFAULT_PRESET_ID, ADVANCED_DEFAULTS } from '../config/presets.js';

function createInitialState() {
  return {
    models: [],
    selectedModelId: null,
    globalPreset: DEFAULT_PRESET_ID,
    advanced: { ...ADVANCED_DEFAULTS, ...defaultAdvancedOptions(), dirty: false },
    advancedOpen: false,
    processing: {
      active: false,
      cancelled: false,
      currentIndex: -1,
      total: 0,
      stage: '',
    },
    theme: 'dark',
  };
}

function defaultAdvancedOptions() {
  return {
    textures: {
      maxResolution: '1024', // 'original' | 4096 | 2048 | 1024 | 512
      quality: 0.82,
      compress: true,
      format: 'preset', // 'preset' | 'ktx2' | 'webp' | 'keep'
      repack: true,
      preserveTransparency: true,
    },
    geometry: {
      optimise: true,
      simplify: true,
      generateLods: true,
      targetPercent: 65,
    },
    materials: {
      shareMaterials: true,
      atlas: true,
      mergeDrawCalls: true,
    },
    data: {
      removeUnused: true,
      deduplicate: true,
    },
    preserve: {
      animations: true,
      skins: true,
      morphTargets: true,
      materials: true,
      uvs: true,
      vertexColours: true,
    },
    compression: {
      enabled: true,
      method: 'meshopt', // 'meshopt' | 'draco'
    },
    colliders: {
      enabled: false,
      shape: 'convex', // 'convex' | 'box' | 'sphere' | 'capsule' | 'auto'
      scope: 'per-mesh', // 'per-mesh' | 'merged'
      naming: 'unreal', // 'unreal' | 'generic' | 'godot'
    },
  };
}

class Store {
  constructor() {
    this.state = createInitialState();
    this.listeners = new Set();
  }

  get() {
    return this.state;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  set(patch) {
    this.state = { ...this.state, ...patch };
    this._emit();
  }

  update(fn) {
    fn(this.state);
    this._emit();
  }

  _emit() {
    for (const fn of this.listeners) fn(this.state);
  }

  getSelectedModel() {
    return this.state.models.find((m) => m.id === this.state.selectedModelId) ?? null;
  }

  getModel(id) {
    return this.state.models.find((m) => m.id === id) ?? null;
  }

  patchModel(id, patch) {
    const models = this.state.models.map((m) => (m.id === id ? { ...m, ...patch } : m));
    this.set({ models });
  }
}

export const store = new Store();

let idCounter = 0;
export function nextModelId() {
  idCounter += 1;
  return `model-${Date.now()}-${idCounter}`;
}
