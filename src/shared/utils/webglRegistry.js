/**
 * Global single-active WebGL viewer registry & GPU memory disposal helper.
 * Ensures at most ONE WebGL viewer is active anywhere on the site at any time:
 * activating a new viewer fully disposes the previous renderer, geometries,
 * materials, and textures.
 */

let currentDispose = null;

export function disposeActiveViewer() {
  if (!currentDispose) return;
  const fn = currentDispose;
  currentDispose = null;
  try {
    fn();
  } catch {
    /* best-effort disposal */
  }
}

export function registerActiveViewer(disposeFn) {
  if (typeof disposeFn !== 'function') return;
  if (currentDispose && currentDispose !== disposeFn) {
    disposeActiveViewer();
  }
  currentDispose = disposeFn;
}

export function unregisterActiveViewer(disposeFn) {
  if (currentDispose === disposeFn) {
    currentDispose = null;
  }
}

const TEXTURE_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
];

export function disposeMaterial(mat) {
  if (!mat) return;
  for (const key of TEXTURE_KEYS) {
    if (mat[key] && typeof mat[key].dispose === 'function') {
      mat[key].dispose();
    }
  }
  if (typeof mat.dispose === 'function') mat.dispose();
}

export function disposeObject3D(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  root.traverse((node) => {
    if (node.geometry) geometries.add(node.geometry);
    if (node.material) {
      if (Array.isArray(node.material)) node.material.forEach((m) => materials.add(m));
      else materials.add(node.material);
    }
  });
  geometries.forEach((g) => g.dispose?.());
  materials.forEach(disposeMaterial);
}
