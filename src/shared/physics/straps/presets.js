/** Strap behaviour types, material presets and solver quality for Secondary Motion. */

/** Fixed simulation rate and constraint passes. Baking and the live view use the same numbers, so they agree. */
export const QUALITY = {
  draft: { label: 'Draft', hz: 60, iterations: 4 },
  standard: { label: 'Standard', hz: 120, iterations: 6 },
  high: { label: 'High', hz: 240, iterations: 8 },
};

export const STRAP_TYPES = {
  fixed: { label: 'Fixed', hint: 'Held at both ends. Bends a little.', bones: 6 },
  hanging: { label: 'Hanging', hint: 'Held at one end. Swings under gravity.', bones: 6 },
  flexible: { label: 'Flexible', hint: 'More bones and freer bending, for harnesses.', bones: 10 },
};

/**
 * gravity ×g · mass kg · stiffness, spring, damping, drag 0–100 · bend degrees per joint.
 * stiffness resists bending; spring pulls the strap back to the shape it was modelled in.
 */
export const STRAP_PRESETS = {
  harness: { label: 'Backpack harness', gravity: 1, mass: 0.3, stiffness: 28, spring: 14, damping: 20, drag: 10, bend: 45 },
  fabric: { label: 'Fabric strap', gravity: 1, mass: 0.12, stiffness: 14, spring: 6, damping: 22, drag: 30, bend: 70 },
  leather: { label: 'Leather strap', gravity: 1, mass: 0.4, stiffness: 45, spring: 16, damping: 35, drag: 8, bend: 35 },
  webbing: { label: 'Loose webbing', gravity: 1, mass: 0.08, stiffness: 5, spring: 0, damping: 12, drag: 22, bend: 95 },
  belt: { label: 'Heavy belt', gravity: 1, mass: 1.4, stiffness: 65, spring: 30, damping: 45, drag: 3, bend: 25 },
};

export const presetParams = (id) => {
  const { label, ...params } = STRAP_PRESETS[id] ?? STRAP_PRESETS.fabric;
  return params;
};

/** What a strap starts as once its ends are known. */
export function defaultsFor(type) {
  return presetParams({ fixed: 'harness', hanging: 'webbing', flexible: 'fabric' }[type]);
}
