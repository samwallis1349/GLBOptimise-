/**
 * 5-second promo clips, one per tool: public/media/clips/<tool id>.mp4
 * (1920 × 1080, silent) with a <tool id>.webp poster frame. Add a tool's id
 * here once its clip is in that folder; tools without one show no video.
 */
const CLIP_IDS = new Set([
  'retarget-baker',
  'merch-studio',
  'image-to-vector',
  'alpha-cutout', 'animation-inspector', 'animation-optimiser', 'app-icon-generator',
  'app-store-screenshot-generator', 'asset-compare', 'asset-pipeline', 'asset-report',
  'character-workshop', 'compress-textures', 'convert-files', 'generate-lods', 'glb-builder',
  'inspect-glb', 'iso-scene-builder', 'ktx2-texture-encoder', 'line-studio', 'model-to-iso-sprites',
  'mobile-ready-checker', 'model-splitter', 'model-to-isometric', 'motion-forge', 'optimise-glb', 'pack-pbr', 'palm-bake',
  'reduce-polys', 'rig-inspector', 'strip-animations', 'texture-resizer', 'thumbnail-maker',
  'xcassets-generator',
]);

const CUSTOM_POSTERS = new Set([
  'retarget-baker',
  'merch-studio',
  'image-to-vector',
  'palm-bake',
  'motion-forge',
  'model-splitter',
  'glb-builder',
  'line-studio',
  'convert-files',
  'model-to-isometric',
  'alpha-cutout',
  'model-to-iso-sprites',
  'iso-scene-builder',
  'character-workshop',
  'app-icon-generator',
  'app-store-screenshot-generator',
  'xcassets-generator',
  'reduce-polys',
  'optimise-glb',
  'asset-pipeline',
  'compress-textures',
  'ktx2-texture-encoder',
  'generate-lods',
  'strip-animations',
  'texture-resizer',
  'mobile-ready-checker',
  'thumbnail-maker',
  'animation-optimiser',
  'pack-pbr',
  'inspect-glb',
  'asset-compare',
  'asset-report',
  'rig-inspector',
  'animation-inspector',
]);

/** @returns {{ src: string, poster: string } | null} */
export function toolClip(toolId) {
  if (!CLIP_IDS.has(toolId)) return null;
  const base = `/media/clips/${toolId}`;
  const poster = CUSTOM_POSTERS.has(toolId) ? `/thumbnails/${toolId}.webp` : `${base}.webp`;
  return { src: `${base}.mp4`, poster };
}
