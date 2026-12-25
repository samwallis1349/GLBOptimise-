/**
 * GLB Builder, Merger & Animator (Asset Arranger) — limits and presets.
 */
export const ARRANGER_CONFIG = {
  maxAssets: 50,
  // Files the library accepts. Model files become assets; the rest (textures,
  // .bin, .mtl) travel alongside a .gltf/.fbx/.obj so relative paths still resolve.
  accept: '.glb,.gltf,.fbx,.obj,.mtl,.bin,.png,.jpg,.jpeg,.webp,.tga',
  modelExtensions: ['glb', 'gltf', 'fbx', 'obj'],
  textureAccept: 'image/png,image/jpeg,image/webp',
  thumbnailSize: 192,
  // 14 Dec 2026: added 5 more larger floor sizes (75–300m) + +5 floor tiles stepper.
  planeSizes: [6, 10, 16, 25, 50, 75, 100, 150, 200, 300],
  defaultPlaneSize: 10,
  minPlaneSize: 6,
  maxPlaneSize: 300,
  floorTileStep: 5,
  // One ground texture tile covers this many metres, at every plane size.
  groundTileMetres: 1.5,
  defaultGap: 0.5,
  historyLimit: 100,
  maxExportTextureSize: 4096,
};

export const GROUND_TEXTURES = [
  { id: 'none', label: 'None / Grid Only' },
  { id: 'dust', label: 'Dust' },
  { id: 'sand', label: 'Sand' },
  { id: 'cracked', label: 'Cracked Earth' },
  { id: 'grass', label: 'Dry Grass' },
  { id: 'dirt', label: 'Dirt' },
  { id: 'gravel', label: 'Gravel' },
  { id: 'concrete', label: 'Concrete' },
  { id: 'asphalt', label: 'Asphalt' },
  { id: 'custom', label: 'Custom Uploaded Texture' },
];

export const EXPORT_FORMATS = [
  { id: 'glb', label: 'GLB', enabled: true },
  { id: 'gltf', label: 'glTF', enabled: true, note: 'Zipped .gltf with embedded data' },
  { id: 'obj', label: 'OBJ', enabled: true, note: 'Static mesh + MTL, no animation' },
  { id: 'fbx', label: 'FBX', enabled: true, note: 'Binary FBX 7.4: meshes, materials, embedded textures, rigs and animation' },
];

export const SNAP_OPTIONS = {
  move: [0, 0.1, 0.25, 0.5, 1],
  rotate: [0, 5, 15, 45, 90],
};

// The scene the tool opens with (25 Dec 2026, user: "the initial glb i want the builder to show"; it was a dancing
// BenchBot). Made from desert-outpost.glb by scripts/game-ready-scene.mjs. A new file needs a new version.
export const STARTER_VERSION = '20261225';
export const STARTER_SCENE = {
  url: `/tools/glb-builder/desert-outpost.glb?v=${STARTER_VERSION}`,
  filename: 'desert-outpost.glb',
  name: 'Desert Outpost',
  planeSize: 50, // the outpost is 44 m across
  openSpot: { x: 4, z: 7 }, // clear, flat yard at height 0: where + Add puts the first model
};
