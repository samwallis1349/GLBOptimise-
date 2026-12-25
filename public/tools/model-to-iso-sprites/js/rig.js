/**
 * GLB Rig Inspector (18 Dec 2026, user: "Checks skeletons, skin weights, humanoid joint coverage, and animation
 * readiness while preserving the original file"). Read-only: it never changes the model or its file; the original
 * bytes go into the Character Pack untouched. Humanoid detection is the Retarget Baker's (retarget.bundle.js).
 */
import { detectHumanoid, HUMANOID_SLOTS, snapshotTransforms, restoreTransforms } from './retarget.bundle.js';

// The joints a walk, run or attack clip needs to look right on a humanoid.
const CORE_SLOTS = ['hips', 'spine', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'];

/** Humanoid detection on the model as it stands, with every transform put back afterwards. */
export function humanoidOf(root) {
  const snap = snapshotTransforms(root);
  try { return detectHumanoid(root); } finally { restoreTransforms(root, snap); root.updateMatrixWorld(true); }
}

function skinWeightStats(meshes) {
  let vertices = 0, unweighted = 0, notNormalised = 0, badIndex = 0, maxInfluences = 0;
  for (const m of meshes) {
    const idx = m.geometry.getAttribute('skinIndex');
    const wt = m.geometry.getAttribute('skinWeight');
    if (!idx || !wt) continue;
    const bones = m.skeleton?.bones?.length ?? 0;
    for (let i = 0; i < wt.count; i++) {
      vertices++;
      let sum = 0, n = 0;
      for (let k = 0; k < wt.itemSize; k++) {
        const w = wt.getComponent(i, k);
        if (w > 1e-3) { n++; if (idx.getComponent(i, k) >= bones) badIndex++; }
        sum += w;
      }
      if (sum < 1e-4) unweighted++;
      else if (Math.abs(sum - 1) > 0.01) notNormalised++;
      if (n > maxInfluences) maxInfluences = n;
    }
  }
  return { vertices, maxInfluences, unweighted, notNormalised, badBoneIndex: badIndex };
}

/**
 * The full rig report. `source`: { fileName, fileSize, format }; `clips`: the model's own clips.
 * Returns plain JSON (it goes into rig_inspection.json and rig_report.json).
 */
export function inspectRig(root, clips = [], source = {}, detection = null) {
  const skinned = [];
  const boneSet = new Set();
  root.traverse((o) => {
    if (o.isSkinnedMesh) { skinned.push(o); o.skeleton?.bones?.forEach((b) => boneSet.add(b)); }
    if (o.isBone) boneSet.add(o);
  });
  const bones = [...boneSet];
  const names = bones.map((b) => b.name || '(unnamed)');
  const dupes = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
  const roots = bones.filter((b) => !b.parent?.isBone).map((b) => b.name || '(unnamed)');
  const depth = (b) => { let d = 0; for (let p = b.parent; p?.isBone; p = p.parent) d++; return d; };
  const maxDepth = bones.reduce((m, b) => Math.max(m, depth(b)), 0);
  const weights = skinWeightStats(skinned);

  const det = detection ?? (bones.length ? humanoidOf(root) : null);
  const found = Object.entries(det?.slots ?? {}).filter(([, b]) => b).map(([id]) => id);
  const label = (id) => HUMANOID_SLOTS.find((s) => s.id === id)?.label ?? id;
  const coreMissing = CORE_SLOTS.filter((id) => !found.includes(id));

  const warnings = [];
  if (!bones.length) warnings.push('No skeleton: the model can only make still sprites (one pose per direction).');
  if (bones.length && !skinned.length) warnings.push('Bones but no skinned mesh: animations will move nothing.');
  if (dupes.length) warnings.push(`Duplicate bone names (${dupes.slice(0, 4).join(', ')}): retargeting may pick the wrong one.`);
  if (weights.unweighted) warnings.push(`${weights.unweighted} vertices have no skin weight and will stay behind when the model moves.`);
  if (weights.notNormalised) warnings.push(`${weights.notNormalised} vertices have weights that don't add up to 1 (small stretching possible).`);
  if (weights.badBoneIndex) warnings.push(`${weights.badBoneIndex} weights point at bones the skeleton doesn't have.`);
  if (bones.length && det && !det.isHumanoid) warnings.push(`Not recognised as a humanoid (${det.reason || 'unknown layout'}): Mixamo clips can't be retargeted onto it, its own clips still work.`);
  else if (coreMissing.length) warnings.push(`Humanoid joints not found: ${coreMissing.map(label).join(', ')}.`);

  const readiness = !bones.length || !skinned.length ? 'not-ready'
    : det?.isHumanoid && !coreMissing.length && !weights.unweighted ? 'ready' : 'partial';

  return {
    tool: 'AssetBench Model to Iso Sprites · Rig Inspector',
    inspectedAt: new Date().toISOString(),
    file: { name: source.fileName || '', bytes: source.fileSize || 0, format: source.format || (source.fileName || '').split('.').pop()?.toLowerCase() || '', preserved: true, note: 'The original file is kept byte for byte; nothing was changed.' },
    skeleton: { bones: bones.length, skinnedMeshes: skinned.length, rootBones: roots, maxDepth, duplicateNames: dupes },
    skinWeights: weights,
    humanoid: {
      isHumanoid: !!det?.isHumanoid,
      method: det?.method || 'none',
      jointsFound: found.length,
      jointsTotal: HUMANOID_SLOTS.length,
      coreFound: CORE_SLOTS.length - coreMissing.length,
      coreTotal: CORE_SLOTS.length,
      missingCore: coreMissing.map(label),
      mapping: Object.fromEntries(Object.entries(det?.slots ?? {}).filter(([, b]) => b)),
      hipHeight: det?.hipHeight ? +Number(det.hipHeight).toFixed(4) : null,
    },
    animation: {
      readiness,
      clips: clips.map((c) => ({ name: c.name, duration: +c.duration.toFixed(3), tracks: c.tracks.length })),
      canRetargetMixamo: !!det?.isHumanoid,
    },
    warnings,
  };
}

/** One line for the model card, e.g. "Humanoid 15/15 joints · ready". */
export function rigSummary(r) {
  if (!r) return '';
  if (!r.skeleton.bones) return 'No skeleton';
  const word = { ready: 'animation-ready', partial: 'partly ready', 'not-ready': 'not animation-ready' }[r.animation.readiness];
  return r.humanoid.isHumanoid ? `Humanoid ${r.humanoid.coreFound}/${r.humanoid.coreTotal} joints · ${word}` : `${r.skeleton.bones} bones · ${word}`;
}
