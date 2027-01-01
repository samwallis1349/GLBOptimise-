import { getToolById } from './tools.js';

/**
 * Central catalogue for AssetBench Windows Desktop Editions.
 *
 * Pricing: £9.99 one-time payment per individual Windows tool (no subscription).
 * Checkout runs through the existing Stripe Worker route:
 *   /checkout?plan=desktop&tool=<toolId>
 *
 * IMPORTANT DELIVERY RULE:
 * Never mark an edition `status: 'available'` until its Windows NSIS installer
 * has been genuinely built, verified, and uploaded/made available for download.
 * Queued tools stay `status: 'coming-soon'` so buyers are never shown broken
 * download buttons.
 */

export const DESKTOP_PRICE_GBP = 9.99;
export const DESKTOP_PRICE_PENCE = 999;
export const DESKTOP_PRICE_LABEL = '£9.99';
export const DESKTOP_COMPAT = 'Windows 10 & Windows 11 (64-bit)';
export const DESKTOP_DEVICE_LIMIT = 2;

export const DESKTOP_CATEGORIES = [
  { id: 'all', label: 'All Applications' },
  { id: '3d', label: '3D Tools' },
  { id: 'animation', label: 'Animation' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'physics', label: 'Physics' },
  { id: 'utilities', label: 'Utilities' },
];

export const DESKTOP_EDITIONS = [
  {
    toolId: 'iso-scene-builder',
    desktopName: 'Isometric World Animator',
    editionTitle: 'Isometric World Animator — Windows Edition',
    category: 'animation',
    status: 'withdrawn', // 1 Jan 2027 (user): off sale; licence holders can still download and activate
    version: '1.0.0',
    downloadSize: '90.6 MB',
    fileName: 'AssetBench-Isometric-World-Animator-Setup-1.0.0.exe',
    sha256: '75304b1cdc64570e337932e2b10c1f37c4717fc569dbadc7d3d27eaa47b87c89',
    icon: 'layers',
    preview: '/thumbnails/iso-scene-builder.webp',
    shortDesc: 'Build and animate 2:1 isometric worlds offline with a local asset library, auto depth sorting, ambient world motion, native project saving, and PNG/JSON/ZIP exports.',
    highlights: [
      '100% local offline processing — zero file uploads',
      'Native Windows project files (.isoworld.json) & local asset library',
      'Live world motion presets (float, sway, bob, pulse) + frame export',
      'Native drag-and-drop & folder batch import from Windows Explorer',
    ],
    cloudNote: 'No cloud or AI account required — runs completely offline after one-time activation.',
    releaseNotes: 'Initial Windows Edition release: reusable AssetBench Desktop Shell, local asset library, native .isoworld.json projects, world motion playback, and verified offline activation.',
  },
  {
    toolId: 'optimise-glb',
    desktopName: 'GLB Optimiser',
    editionTitle: 'GLB Optimiser — Windows Edition',
    category: '3d',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 95 MB',
    fileName: 'AssetBench-GLB-Optimiser-Setup-1.0.0.exe',
    icon: 'package-open',
    preview: '/thumbnails/optimise-glb.webp',
    shortDesc: 'Compress GLB, glTF, FBX & OBJ assets locally with Draco/Meshopt compression, texture downscaling, and batch folder queues.',
    highlights: [
      'Local Draco & Meshopt compression with no upload limits',
      'Native Windows Explorer drag-and-drop & batch folder processing',
      'Side-by-side before/after 3D viewport & material inspector',
    ],
    cloudNote: 'Runs 100% locally on your PC — no cloud processing needed.',
  },
  {
    toolId: 'glb-builder',
    desktopName: 'GLB Builder & Merger',
    editionTitle: 'GLB Builder & Merger — Windows Edition',
    category: '3d',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 98 MB',
    fileName: 'AssetBench-GLB-Builder-Merger-Setup-1.0.0.exe',
    icon: 'layers',
    preview: '/thumbnails/glb-builder.webp',
    shortDesc: 'Assemble, merge, arrange, and animate multi-part 3D scenes locally on Windows with native project saving and GLB/FBX export.',
    highlights: [
      'Combine multiple GLB/FBX/OBJ files locally with full transform gizmos',
      'Save & reopen local scene projects on disk',
      'Export merged, game-ready GLBs without browser memory caps',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'character-equipment-animator',
    desktopName: 'Character Equipment Animator',
    editionTitle: 'Character Equipment Animator — Windows Edition',
    category: 'animation',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 102 MB',
    fileName: 'AssetBench-Character-Equipment-Animator-Setup-1.0.0.exe',
    icon: 'bone',
    preview: '/thumbnails/character-equipment-animator.webp?v=2',
    shortDesc: 'Attach weapons, backpacks, shields & straps to rigged characters with live spring-bone secondary physics and keyframe baking.',
    highlights: [
      'Rigid & secondary-bone spring physics with body collision proxies',
      'Bake simulated secondary motion straight into GLB animation tracks',
      'Local equipment preset library saved on your PC',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'small-physics-engine',
    desktopName: 'Physics Workshop',
    editionTitle: 'Physics Workshop — Windows Edition',
    category: 'physics',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 105 MB',
    fileName: 'AssetBench-Physics-Workshop-Setup-1.0.0.exe',
    icon: 'activity',
    preview: '/thumbnails/small-physics-engine.webp',
    shortDesc: 'Auto-map 6-DOF ragdoll colliders, hitboxes, spring bones, and equipment physics onto rigged GLB characters locally on Windows.',
    highlights: [
      'Local Rapier3D physics simulation & collider auto-mapping',
      'Export self-contained GLBs + JSON collider metadata',
      'Batch-process character rigs from local folders',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'animation-optimiser',
    desktopName: 'Animation Optimiser',
    editionTitle: 'Animation Optimiser — Windows Edition',
    category: 'animation',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 94 MB',
    fileName: 'AssetBench-Animation-Optimiser-Setup-1.0.0.exe',
    icon: 'zap',
    preview: '/thumbnails/animation-optimiser.webp',
    shortDesc: 'Cut redundant keyframes by up to 80%, resample FPS, and clean skeletal animation tracks across local character libraries.',
    highlights: [
      'Lossless & tolerance-controlled keyframe decimation',
      'Batch-optimise folders of animated GLBs locally',
      'Preserves full skeleton hierarchy and skin weights',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'asset-pipeline',
    desktopName: 'Asset Arranger & Pipeline',
    editionTitle: 'Asset Arranger & Pipeline — Windows Edition',
    category: 'utilities',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 98 MB',
    fileName: 'AssetBench-Asset-Arranger-Setup-1.0.0.exe',
    icon: 'layers',
    preview: '/thumbnails/asset-pipeline.webp',
    shortDesc: 'Batch-process entire folders of 3D models with polygon reduction, KTX2/WebP texture compression, LOD chains, and validation reports.',
    highlights: [
      'Direct local folder input & output — no ZIP round-trips required',
      'Unity, Unreal, Godot & mobile budget presets',
      'Generates full JSON validation manifests locally',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'texture-rewrapper',
    desktopName: 'Material Designer',
    editionTitle: 'Material Designer — Windows Edition',
    category: 'graphics',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 96 MB',
    fileName: 'AssetBench-Material-Designer-Setup-1.0.0.exe',
    icon: 'sparkles',
    preview: '/thumbnails/texture-rewrapper.webp',
    shortDesc: 'Wrap seamless PBR materials, ORM maps, and material ZIPs per mesh part with live UV/Triplanar projection and local preset banks.',
    highlights: [
      'Local PBR material library folder on Windows',
      'Per-part UV, Triplanar & Cylindrical projection controls',
      'Export wrapped GLBs & unpacked PBR texture sets locally',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'model-to-iso-sprites',
    desktopName: 'Model to Isometric Sprites',
    editionTitle: 'Model to Isometric Sprites — Windows Edition',
    category: 'graphics',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 100 MB',
    fileName: 'AssetBench-Model-To-Iso-Sprites-Setup-1.0.0.exe',
    icon: 'grid',
    preview: '/thumbnails/model-to-iso-sprites.webp',
    shortDesc: 'Render rigged 3D characters into 8-direction isometric sprite sheets, Chibi RPG sprites, GIFs, and engine atlases locally on Windows.',
    highlights: [
      '25 animation slots + Mixamo FBX/GLB retargeting locally',
      'Chibi Isometric 5-animation RPG sprite pack exporter',
      'Unity, Godot, Phaser & Unreal Paper2D export bundles',
    ],
    cloudNote: 'Core sprite & Chibi rendering runs 100% locally. Optional AI promo art requires internet/API.',
  },
  {
    toolId: 'reduce-polys',
    desktopName: 'Reduce Polys',
    editionTitle: 'Reduce Polys — Windows Edition',
    category: '3d',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 94 MB',
    fileName: 'AssetBench-Reduce-Polys-Setup-1.0.0.exe',
    icon: 'shrink',
    preview: '/thumbnails/reduce-polys.webp',
    shortDesc: 'Decimate high-poly GLB, FBX & OBJ meshes locally while preserving UVs, normals, rigs, and material boundaries.',
    highlights: [
      'Fast local meshoptimizer simplification with wireframe diff',
      'Mobile, VR & Web target triangle budgets',
      'Native GLB/FBX/OBJ import & export on Windows',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'alpha-cutout',
    desktopName: 'SpriteSheet Forge',
    editionTitle: 'SpriteSheet Forge — Windows Edition',
    category: 'graphics',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 92 MB',
    fileName: 'AssetBench-SpriteSheet-Forge-Setup-1.0.0.exe',
    icon: 'image-down',
    preview: '/thumbnails/alpha-cutout.webp',
    shortDesc: 'Slice sprite sheets, strip backgrounds, clean alpha fringes, and batch-export transparent PNG frames & JSON atlases locally.',
    highlights: [
      'Auto-slice or custom grid slicing with instant preview',
      'Clean edge de-fringing & transparent PNG output',
      'Batch folder export directly to your game project directory',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
  {
    toolId: 'convert-files',
    desktopName: '3D File Converter',
    editionTitle: '3D File Converter — Windows Edition',
    category: 'utilities',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 96 MB',
    fileName: 'AssetBench-3D-File-Converter-Setup-1.0.0.exe',
    icon: 'package-open',
    preview: '/thumbnails/convert-files.webp',
    shortDesc: 'Convert between GLB, glTF, FBX, OBJ & STL offline with material preservation, scale normalisation, and batch folder queues.',
    highlights: [
      'Fast local conversion with zero file size upload limits',
      'Batch convert entire Windows folders in one click',
      'Preserves PBR textures, normals, and rigs',
    ],
    cloudNote: 'Runs 100% locally on your PC.',
  },
];

export function desktopCheckoutUrl(toolId, fromPath = '/desktop') {
  const qs = new URLSearchParams({ plan: 'desktop', tool: toolId });
  if (fromPath) qs.set('from', fromPath);
  return `/checkout?${qs.toString()}`;
}

export function getDesktopEdition(toolId) {
  const entry = DESKTOP_EDITIONS.find((e) => e.toolId === toolId);
  if (entry) return entry;
  const tool = getToolById(toolId);
  if (!tool || tool.status === 'paused') return null;
  const catMap = { optimise: '3d', animation: 'animation', build: 'graphics', inspect: 'utilities' };
  return {
    toolId: tool.id,
    desktopName: tool.name,
    editionTitle: `${tool.name} — Windows Edition`,
    category: catMap[tool.category] || 'utilities',
    status: 'coming-soon',
    version: '1.0.0',
    downloadSize: 'Est. 95 MB',
    fileName: `AssetBench-${tool.name.replace(/[^A-Za-z0-9]+/g, '-')}-Setup-1.0.0.exe`,
    icon: tool.icon || 'package-open',
    preview: tool.thumbnail || '/branding/assetbench-og-1200x630.png',
    shortDesc: tool.description,
    highlights: [
      '100% local offline processing on Windows 10 & 11',
      'Native file open, save & drag-and-drop workflows',
      'One-time £9.99 purchase — no monthly subscription',
    ],
    cloudNote: 'Ordinary file processing runs locally on your PC.',
  };
}

export function isAvailableDesktopEdition(ed) {
  return Boolean(ed && ed.status === 'available');
}

export function listDesktopEditions(category = 'all') {
  if (!category || category === 'all') return DESKTOP_EDITIONS;
  return DESKTOP_EDITIONS.filter((e) => e.category === category);
}
