// 🎞 The retarget engine for Model → Isometric Sprites (18 Dec 2026, user: "add these features to the model to iso
// sprite tool": 25-slot animation library + Mixamo FBX retargeting, GLB rig inspector). That tool is a static page in
// public/ with three.js from an import map, so this entry is bundled to
// public/tools/model-to-iso-sprites/js/retarget.bundle.js with 'three' left external:
//   npm run build:iso-retarget
export { retargetClip, cleanClipName } from './retarget.js';
export { detectHumanoid, HUMANOID_SLOTS, snapshotTransforms, restoreTransforms } from './skeleton.js';
