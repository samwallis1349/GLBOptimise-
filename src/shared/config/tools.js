/**
 * Central Asset Bench tool registry — the single source of truth for
 * every tool in the suite. Homepage cards, the /tools page, in-tool
 * navigation, and any future tool switcher must all read from this list
 * rather than hardcoding tool metadata themselves.
 *
 * status: 'available' | 'beta' | 'foundation-ready' | 'coming-soon' | 'paused'
 *   - 'available' tools render their real, working page module.
 *   - 'beta' tools are real and working but not yet fully hardened.
 *   - 'foundation-ready' tools have a page shell built but no processing
 *     engine wired up yet (e.g. Optimise GLB).
 *   - 'coming-soon' tools render only the shared placeholder shell.
 *   - 'paused' tools are taken down for now: left out of every list, search, sitemap and llms.txt, and their page
 *     says "temporarily unavailable" (noindex). Set the status back to bring the tool back.
 *
 * category: one of CATEGORIES[number].id below — groups tools on the
 * homepage into scannable families instead of one flat grid.
 *
 * bento: the tool's place on the /tools bento grid (pages/tools/ToolsPage.js),
 *   which has one section per category. `order` is its position within its
 *   category: 1 takes the big featured panel, 2 and 3 sit beside it, and the
 *   rest follow in even rows.
 *
 *
 * To add a new tool:
 *   1. Create src/tools/<id>/ with an index.js exporting a `mount(container)`
 *      function (see src/tools/optimise-glb/index.js for the pattern).
 *   2. Add an entry below, with a `category` matching one of CATEGORIES.
 *   3. It will automatically appear in the homepage, the tools page, and
 *      the router — no other file needs to change.
 */

/**
 * Tool categories, in homepage display order. `accent` names a CSS custom
 * property (defined in src/styles/variables.css) used only for small
 * category icons/headings — the app stays fundamentally black/amber, so
 * these are deliberately restrained accents, not a full re-theme per tool.
 */
export const CATEGORIES = [
  // Build & Convert leads so the featured Asset Arranger is the homepage's first card.
  { id: 'build', label: 'Build & Convert', icon: 'tools', accent: '--cat-blue', blurb: 'Convert, split, merge and make sprites, icons and app assets.' },
  { id: 'animation', label: 'Animation & Rigging', icon: 'bone', accent: '--cat-purple', blurb: 'Retarget, bake, optimise, strip and inspect character animations and rigs.' },
  { id: 'optimise', label: 'Optimise', icon: 'gauge', accent: '--cat-amber', blurb: 'Smaller, faster models and textures, ready for games and the web.' },
  { id: 'inspect', label: 'Inspect & Preview', icon: 'search', accent: '--cat-pink', blurb: 'Check what is inside a model before you ship it.' },
];

export function getCategoryById(id) {
  return CATEGORIES.find((c) => c.id === id) ?? null;
}

export const TOOLS = [
  {
    id: 'character-factory',
    name: 'AI 3D Character Generator',
    searchTerm: 'ai 3d character generator',
    route: '/character-factory',
    description: 'Turn a picture or a description into a rigged, animated 3D game character. Starter £2 for a GLB, Game Ready £3 with eight animations, FBX, sprites and GIFs.',
    keywords: ['character', 'character maker', 'character creator', 'rig', 'rigged', 'animate', 'sprites', 'sprite sheet', 'pixel art', 'isometric', 'gif', 'glb', 'npc', 'hero', 'ai', 'image to 3d', 'text to 3d'],
    icon: 'bone',
    thumbnail: '/thumbnails/character-factory.webp?v=4',
    banner: '/thumbnails/character-factory-wide.webp?v=4',
    seo: {
      title: 'AI 3D Character Generator, Rigged GLB | Asset Bench',
      description:
        'Make a rigged, animated 3D game character from a picture or a description. From £2: idle, walk and run as GLB. £3 adds eight animations, FBX and sprites.',
    },
    features: [
      { icon: 'bone', label: 'Rigged' },
      { icon: 'play-circle', label: 'Up to 8 animations' },
      { icon: 'package-open', label: 'GLB, FBX & sprites' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 1 },
  },
  {
    id: 'app-icon-generator',
    name: 'App Icon Generator',
    searchTerm: 'app icon generator',
    route: '/app-icon-generator',
    description: 'Craft optimized AI prompts or upload artwork → remove backgrounds live with Alpha Cutout and export PNG, WebP, ICO, Xcode, Android & Game UI packs.',
    keywords: ['ios', 'app icon', 'icon generator', 'ai prompt', 'prompt crafter', 'midjourney', 'dalle', 'xcode', 'appiconset', 'contents.json', 'android', 'mipmap', 'play store', 'game ui', 'sprite sheet', 'unity', 'godot', 'squircle', 'remove bg', 'alpha cutout'],
    icon: 'smartphone',
    thumbnail: '/thumbnails/app-icon-generator.webp',
    seo: {
      title: 'App Icon Generator for iOS & Android | Asset Bench',
      description:
        'Make app and game icons from your artwork, remove backgrounds, and export PNG, WebP, ICO, Xcode AppIcon, Android mipmaps and sprite sheets.',
    },
    cardTheme: 'blue',
    features: [
      { icon: 'wand-2', label: 'AI Prompt Crafter' },
      { icon: 'smartphone', label: 'Xcode & Android' },
      { icon: 'grid', label: 'Game UI & Sprites' },
    ],
    status: 'available',
    category: 'build',
    bento: { order: 12 },
    api: { endpoint: 'POST /api/v1/app-assets', vsCommand: 'Send to AssetBench generate app icons' },
  },
  {
    id: 'xcassets-generator',
    name: 'XCAssets Generator',
    searchTerm: 'xcode asset catalog generator',
    route: '/xcassets-generator',
    description: 'Convert SVGs and PNGs into Xcode Assets.xcassets catalogs with @1x, @2x, @3x retina slicing, Dark Mode pairs, and Contents.json.',
    keywords: ['ios', 'xcassets', 'xcode', 'asset catalog', 'contents.json', 'retina', '1x 2x 3x', 'dark mode', 'swiftui', 'uikit'],
    icon: 'package-open',
    thumbnail: '/thumbnails/xcassets-generator.webp',
    seo: {
      title: 'Xcode XCAssets Generator (@1x @2x @3x) | Asset Bench',
      description:
        'Turn SVGs and PNGs into an Xcode Assets.xcassets catalog with @1x, @2x, @3x and Dark Mode pairs. ZIP download with SwiftUI and UIKit snippets.',
    },
    cardTheme: 'blue',
    features: [
      { icon: 'package-open', label: 'Xcode Catalog' },
      { icon: 'layers', label: 'Retina 1x · 2x · 3x' },
      { icon: 'file-text', label: 'Contents.json' },
    ],
    status: 'available',
    category: 'build',
    bento: { order: 14 },
    api: { endpoint: 'POST /api/v1/app-assets/xcassets', vsCommand: 'Send to AssetBench build Xcode xcassets' },
  },
  {
    id: 'alpha-cutout',
    name: 'Sprite Sheet Splitter',
    searchTerm: 'sprite sheet cutter',
    route: '/alpha-cutout',
    description: 'Split sprite sheets, remove backgrounds, clean alpha edges and export transparent PNG frames.',
    keywords: [
      'sprite sheet splitter',
      'sprite sheet cutter',
      'sprite sheet background remover',
      'sprite sheet slicer',
      'spritesheet forge',
      'sprites',
      'alpha',
      'cutout',
      'background remover',
      'transparent png',
      'json atlas',
      'trim',
    ],
    icon: 'image-down',
    thumbnail: '/thumbnails/alpha-cutout.webp',
    seo: {
      title: 'Sprite Sheet Splitter & Background Remover | Asset Bench',
      description:
        'Remove sprite sheet backgrounds, clean alpha edges, slice frames and export transparent PNGs, ZIPs and JSON atlases, all in your browser.',
    },
    features: [
      { icon: 'scan', label: 'Auto slice' },
      { icon: 'grid', label: 'BG remover' },
      { icon: 'image-down', label: 'PNG + JSON' },
    ],
    status: 'available',
    category: 'build',
    // Sticker on the image corner of its homepage / tools card (BentoCard).
    sticker: 'Sprite sheets',
    bento: { order: 8 },
  },
  {
    id: 'line-studio',
    name: 'Colouring Page Maker',
    searchTerm: 'turn photo into colouring page',
    route: '/colouring-studio', // 4 Dec 2026 (user): was /line-studio, which 301s here (public/_redirects)
    description: 'Turn your artwork into beautiful, print-ready colouring pages.',
    keywords: ['colouring', 'colouringstudio', 'colouring studio', 'line art', 'smooth lines', 'colouring pages', 'rough to smooth', 'line weight', 'join breaks', 'remove white', 'svg', 'trace', 'vectorise', 'colouring book'],
    icon: 'image-down',
    thumbnail: '/thumbnails/line-studio.webp',
    banner: '/thumbnails/line-studio-wide.webp',
    seo: {
      title: 'Colouring Page Maker from Any Picture | Asset Bench',
      description:
        'Turn your artwork into beautiful, print-ready colouring pages. Upload any character, 3D render, or illustration and download clean black-and-white PNGs or SVGs.',
    },
    features: [
      { icon: 'wand-2', label: 'Smooth lines' },
      { icon: 'activity', label: 'Line weight' },
      { icon: 'image-down', label: 'PNG + SVG' },
    ],
    // 23 Nov 2026: reinstated and placed in the top row.
    status: 'available',
    category: 'build',
    bento: { order: 3 },
  },
  {
    id: 'model-to-iso-sprites',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'DAE'],
    fbxInput: true,
    // 23 Nov 2026: Model to Isometric merged in (its /model-to-isometric address redirects here, public/_redirects).
    name: '3D to Isometric Sprites',
    searchTerm: '3d to sprite converter',
    route: '/model-to-iso-sprites',
    description: 'Turn a rigged character into game-ready sprites: rig inspector, 25 animation slots with Mixamo FBX/GLB retargeting, isometric or front/side/4/8-direction orthographic views, and a one-click Character Pack (sheets, atlas, GIFs, Unity/Godot/Phaser/Unreal files).',
    keywords: ['character pack', 'mixamo', 'retarget', 'rig inspector', 'godot spriteframes', 'unity sprites', 'phaser atlas', 'paper2d', 'gif preview', 'isometric', 'iso sprites', 'sprite sheet', '2:1', 'eight directions', 'animation frames', 'pixel art', 'base point', 'pivot', 'atlas json', 'glb to sprites', 'fbx to sprites', 'model to isometric', 'isometric render', 'orthographic', 'single image', 'obj', 'obj to sprites'],
    icon: 'grid',
    thumbnail: '/thumbnails/model-to-iso-sprites.webp',
    seo: {
      title: '3D Model to Isometric Sprite Converter | Asset Bench',
      description:
        'Render GLB, glTF, FBX, OBJ or DAE models as isometric sprites: 8, 4 or 1 directions, animation frames, sprite sheet, JSON and ZIP.',
    },
    features: [
      { icon: 'camera', label: 'Iso + ortho' },
      { icon: 'play-circle', label: '25 slots' },
      { icon: 'grid', label: 'Character Pack' },
    ],
    status: 'beta',
    category: 'build',
    bento: { order: 9 },
  },
  {
    id: 'isometric-world-animator',
    name: 'Isometric World Animator',
    ownSample: true,
    route: '/isometric-world-animator',
    description: 'Bring static 30° isometric game maps to life with live WebGL water, waterfalls, foliage sway, glowing lanterns, day/night cycles, smart masking & GIF/WebP/WebM/PNG exports.',
    keywords: ['walking sprite', 'animated gif sprite', 'walk path', 
      'isometric world animator',
      'isometric map animator',
      'map maker',
      'animate game map',
      '30 degree isometric',
      'webgl map shader',
      'animated water',
      'waterfall shader',
      'day night cycle',
      'smart mask',
      'particles',
      'fireflies',
      'lantern glow',
      'gif export',
      'webp export',
      'sprite sheet',
      '2.5d',
    ],
    icon: 'sparkles',
    thumbnail: '/thumbnails/isometric-world-animator.webp',
    seo: {
      title: 'Isometric World Animator — Animate 30° Isometric Game Maps | Asset Bench',
      description:
        'Bring 30° isometric game maps to life with animated water, swaying trees, lanterns, weather and day/night. Export GIF, WebP, WebM or ZIP.',
    },
    cardTheme: 'amber',
    features: [
      { icon: 'sparkles', label: 'WebGL Shaders' },
      { icon: 'layers', label: 'Smart Masks' },
      { icon: 'film', label: 'GIF · WebP · WebM' },
    ],
    status: 'paused', // 1 Jan 2027 (user): removed; its address redirects to /tools (public/_redirects)
    category: 'build',
    bento: { order: 1 },
  },
  {
    id: 'iso-scene-builder',
    name: 'Isometric Map Builder',
    searchTerm: 'isometric map maker',
    route: '/iso-scene-builder',
    description: 'Keep a bank of isometric PNG objects, drag them onto a 2:1 grid and export the scene.',
    keywords: ['isometric', 'iso', 'scene', 'level', 'map', 'tiles', 'tilemap', 'drag and drop', 'layout', 'sprites', 'diorama', '2.5d'],
    icon: 'layers',
    thumbnail: '/thumbnails/iso-scene-builder.webp',
    seo: {
      title: 'Isometric Scene & Map Builder | Asset Bench',
      description:
        'Build isometric scenes from your PNG objects on a 2:1 snapping grid with depth sorting and layers. Export PNG, layout JSON or a scene ZIP.',
    },
    features: [
      { icon: 'layers', label: 'Object bank' },
      { icon: 'grid', label: 'Snap to grid' },
      { icon: 'image-down', label: 'PNG + JSON' },
    ],
    status: 'beta',
    category: 'build',
    bento: { order: 10 },
  },
  {
    id: 'image-to-vector',
    name: 'Image to SVG Converter',
    searchTerm: 'image to svg converter',
    route: '/image-to-vector',
    description: 'Convert PNG, JPG & WebP artwork into clean, colour-layered editable SVG vectors with OKLab shade merging and Cubic Bézier curves.',
    keywords: ['vectorforge', 'image to vector', 'png to svg', 'jpg to svg', 'vectorizer', 'svg converter', 'trace image', 'colour quantization', 'layers', 'pdf export', 'screen printing', 'logo vector'],
    icon: 'sparkles',
    thumbnail: '/thumbnails/image-to-vector.webp',
    seo: {
      title: 'Image to SVG Converter (Vectorizer) | Asset Bench',
      description:
        'Convert PNG, JPG and WebP artwork into clean, colour-layered, editable SVG, PNG and vector PDF files in your browser. Nothing is uploaded.',
    },
    features: [
      { icon: 'layers', label: 'Colour Layers' },
      { icon: 'sparkles', label: 'Bézier Curves' },
      { icon: 'image-down', label: 'SVG · PNG · PDF' },
    ],
    status: 'available',
    // 1 Dec 2026 (user: "move vector forge to 3rd grid"): sits in Optimise (3rd grid on homepage & /tools).
    category: 'optimise',
    bento: { order: 3 },
  },
  // ---------- Optimise (geometry, textures, animation) ----------
  {
    id: 'optimise-glb',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    objInput: true,
    objOutput: true,
    fbxInput: true,
    fbxOutput: true,
    name: 'GLB Compressor',
    searchTerm: 'glb compressor',
    route: '/optimise-glb',
    description: 'Reduce GLB, glTF, FBX and OBJ model size while preserving quality, with Draco/Meshopt and texture optimisation.',
    keywords: ['compress', 'shrink', 'draco', 'meshopt', 'file size', 'fbx', 'obj', 'mtl'],
    icon: 'package-open',
    thumbnail: '/thumbnails/optimise-glb.webp',
    seo: {
      title: 'GLB Compressor: Reduce File Size Online | Asset Bench',
      description:
        'Compress GLB, glTF, FBX and OBJ models in your browser with Draco or Meshopt and texture downscaling. Before-and-after preview, no upload.',
    },
    features: [
      { icon: 'shrink', label: 'Smaller' },
      { icon: 'shield', label: 'Quality' },
      { icon: 'zap', label: 'Fast' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 1 },
    cardDemo: {
      eyebrow: 'Try live pipeline',
      title: 'AssetBench Robot · 33,730 tris',
      sub: '6.2 MB rigged GLB → Game-Ready + KTX2 + LODs',
      cta: 'Reduce Our Model',
      href: '/optimise-glb?demo=assetbench-robot',
    },
    api: { endpoint: 'POST /api/v1/3d/optimize', vsCommand: 'Send to AssetBench optimise GLB' },
  },
  {
    id: 'asset-pipeline',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'ZIP'],
    objInput: true,
    fbxInput: true,
    name: 'Batch 3D Optimiser',
    searchTerm: 'batch glb optimizer',
    route: '/asset-pipeline',
    description: 'Batch-optimise a whole folder of GLB, glTF, FBX and OBJ models: geometry, textures, LODs, validation and one ZIP out.',
    keywords: ['batch', 'pipeline', 'folder', 'bulk', 'automate', 'optimise', 'lod', 'ktx2', 'texture compression', 'polygon reduction', 'unity', 'unreal', 'godot', 'three.js', 'mobile', 'vr', 'zip', 'manifest', 'report', 'fbx', 'obj', 'mtl'],
    icon: 'layers',
    thumbnail: '/thumbnails/asset-pipeline.webp',
    // Wide art for the full-width headline card (2.5:1).
    banner: '/thumbnails/asset-pipeline-wide.webp',
    seo: {
      title: 'Batch GLB & FBX Model Optimiser | Asset Bench',
      description:
        'Batch optimise a folder of GLB, glTF, FBX and OBJ models: polygon reduction, KTX2 or WebP textures, LODs and validation, one ZIP out.',
    },
    features: [
      { icon: 'layers', label: 'Whole folders' },
      { icon: 'shield', label: 'Validated' },
      { icon: 'package-open', label: 'One ZIP' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 2 },
    api: { endpoint: 'POST /api/v1/game-ready', vsCommand: 'Send to AssetBench make game-ready' },
  },
  {
    id: 'reduce-polys',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    objInput: true,
    objOutput: true,
    fbxInput: true,
    fbxOutput: true,
    name: 'Polygon Reducer',
    searchTerm: 'reduce polygon count',
    route: '/reduce-polys',
    description: 'Decimate GLB, glTF, FBX and OBJ meshes for realtime use while keeping UVs, normals and edges intact.',
    keywords: ['decimate', 'simplify', 'triangles', 'polygons', 'lod', 'mesh', 'fbx', 'obj', 'mtl'],
    icon: 'shrink',
    thumbnail: '/thumbnails/reduce-polys.webp',
    seo: {
      title: 'Reduce Polygon Count of 3D Models Online | Asset Bench',
      description:
        'Reduce the triangle count of GLB, glTF, FBX and OBJ models, keeping UVs, normals and material edges. Wireframe preview, nothing uploaded.',
    },
    features: [
      { icon: 'shrink', label: 'Low tris' },
      { icon: 'shield', label: 'Keep form' },
      { icon: 'gamepad', label: 'Game ready' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 1 },
    api: { endpoint: 'POST /api/v1/3d/reduce', vsCommand: 'Send to AssetBench reduce polygons', free: true },
  },
  {
    // 🧊 4 Dec 2026 (user: "make a thumbnail for this tool, it's a retopology tool, alike other tools ... replace lowest
    // runs top grid"): the RetopoLab app (source in retopolab/, built into public/tools/retopolab/), framed like Merch Studio.
    id: 'retopolab',
    acceptedFormats: ['GLB', 'glTF', 'OBJ'],
    name: 'Auto Retopology',
    searchTerm: 'auto retopology online',
    route: '/retopolab',
    description: 'Automatic quad retopology for GLB, glTF and OBJ: clean quad flow at a game-engine budget, with a deviation heatmap.',
    keywords: ['retopology', 'retopo', 'quad remesh', 'quads', 'remesh', 'topology', 'quad mesh', 'autoremesher', 'edge flow', 'sculpt', 'zremesher'],
    icon: 'grid',
    thumbnail: '/thumbnails/retopolab.webp',
    thumbPosition: '50% 8%', // cards crop to BenchBot's head and body, not his middle
    seo: {
      title: 'Free Auto Retopology & Quad Remesher | Asset Bench',
      description:
        'Retopologise a sculpt or scan into clean quads in your browser: 500 to 20K quad budgets, deviation heatmap, quad OBJ or GLB export.',
    },
    features: [
      { icon: 'grid', label: 'Quads' },
      { icon: 'gamepad', label: 'Budgets' },
      { icon: 'shield', label: 'Local' },
    ],
    status: 'available',
    free: true,
    category: 'optimise',
    bento: { order: 2 },
  },
  {
    id: 'compress-textures',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    objInput: true,
    fbxInput: true,
    name: 'GLB Texture Compressor',
    searchTerm: 'glb texture compressor',
    route: '/compress-textures',
    description: 'Resize and compress textures inside GLB, glTF, FBX and OBJ (+ .mtl) models.',
    keywords: ['ktx2', 'basis', 'jpeg', 'png', 'webp', 'image', 'resolution', 'fbx', 'obj', 'mtl'],
    icon: 'image-down',
    thumbnail: '/thumbnails/compress-textures.webp',
    seo: {
      title: 'GLB Texture Compressor (KTX2, WebP) | Asset Bench',
      description:
        'Resize and re-encode textures inside GLB, glTF, FBX and OBJ models: 4K to 256, as KTX2 (ETC1S/UASTC), WebP, AVIF, JPEG or PNG. Runs in your browser.',
    },
    features: [
      { icon: 'image-down', label: 'Smaller' },
      { icon: 'shield', label: 'Detail' },
      { icon: 'zap', label: 'Fast' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 4 },
    api: { endpoint: 'POST /api/v1/textures/ktx2', vsCommand: 'Send to AssetBench compress textures' },
  },
  {
    id: 'ktx2-texture-encoder',
    acceptedFormats: ['GLB', 'PNG', 'JPG', 'WebP'],
    name: 'PNG to KTX2 Converter',
    searchTerm: 'png to ktx2',
    route: '/ktx2-texture-encoder',
    description: 'Convert PNG, JPEG and WebP textures, or the textures inside a GLB, to GPU-compressed KTX2 for phones, VR and the web.',
    keywords: ['ktx2', 'basis', 'basis universal', 'gpu memory', 'vram', 'texture compression', 'mobile', 'phone', 'vr', 'quest', 'glb', 'png', 'jpg', 'webp', 'uastc', 'etc1s'],
    icon: 'shrink',
    thumbnail: '/thumbnails/ktx2-texture-encoder.webp',
    banner: '/thumbnails/ktx2-texture-encoder-wide.webp',
    seo: {
      title: 'PNG to KTX2 Converter, No Upload | Asset Bench',
      description:
        'Convert PNG, JPEG and WebP to KTX2 (ETC1S or UASTC) with mipmaps, or compress the textures inside a GLB. Batch ZIP download, in your browser.',
    },
    // Card-only re-tint: this card swaps the site's gold for silver.
    cardTheme: 'silver',
    features: [
      { icon: 'shrink', label: 'GPU memory' },
      { icon: 'smartphone', label: 'Phone & VR' },
      { icon: 'package-open', label: 'GLB + images' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 5 },
    api: { endpoint: 'POST /api/v1/textures/ktx2', vsCommand: 'Send to AssetBench encode KTX2 textures' },
  },
  {
    id: 'generate-lods',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    objInput: true,
    objOutput: true,
    fbxInput: true,
    fbxOutput: true,
    name: 'Generate LODs',
    route: '/generate-lods',
    description: 'Create LOD0–LOD3 Levels of Detail from GLB, glTF, FBX and OBJ models.',
    keywords: ['lod', 'detail', 'distance', 'performance', 'mesh', 'fbx', 'obj', 'mtl'],
    icon: 'layers',
    thumbnail: '/thumbnails/generate-lods.webp',
    seo: {
      title: 'Generate LODs for GLB, FBX & OBJ Models Online | Asset Bench',
      description:
        'Create LOD0 to LOD3 from one GLB, glTF, FBX or OBJ model for Unity, Unreal and Three.js. Preview each level, download GLB, FBX or OBJ ZIP.',
    },
    features: [
      { icon: 'layers', label: 'Multi-LOD' },
      { icon: 'gauge', label: 'Faster' },
      { icon: 'gamepad', label: 'Game ready' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 6 },
    api: { endpoint: 'POST /api/v1/3d/lods', vsCommand: 'Send to AssetBench generate LODs' },
  },

  {
    id: 'strip-animations',
    acceptedFormats: ['GLB', 'glTF', 'FBX'],
    fbxInput: true,
    fbxOutput: true,
    name: 'Remove Animations',
    searchTerm: 'remove animation from fbx',
    route: '/strip-animations',
    description: 'Inspect and remove unwanted animation clips.',
    keywords: ['clips', 'clean up', 'delete animation', 'rig', 'keyframes', 'fbx'],
    icon: 'film-off',
    thumbnail: '/thumbnails/strip-animations.webp',
    seo: {
      title: 'Remove Animations from GLB & FBX | Asset Bench',
      description:
        'Remove unwanted animation clips from GLB, glTF or FBX files and spot empty or duplicate ones. Download a smaller model in your browser.',
    },
    features: [
      { icon: 'film-off', label: 'Cut clips' },
      { icon: 'shrink', label: 'Smaller' },
      { icon: 'gamepad', label: 'Game ready' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 7 },
  },
  {
    id: 'animation-optimiser',
    acceptedFormats: ['GLB', 'glTF', 'FBX'],
    fbxInput: true,
    fbxOutput: true,
    name: 'Animation Compressor',
    searchTerm: 'compress glb animation',
    route: '/animation-optimiser',
    description: 'Reduce keyframes and optimise animation data.',
    keywords: ['keyframes', 'curve', 'compress animation', 'clips', 'fbx'],
    icon: 'activity',
    thumbnail: '/thumbnails/animation-optimiser.webp',
    seo: {
      title: 'GLB & FBX Animation Compressor | Asset Bench',
      description:
        'Shrink GLB, glTF and FBX animation data by removing redundant keyframes, with lossless or stronger presets and a before-and-after comparison.',
    },
    features: [
      { icon: 'shrink', label: 'Fewer keys' },
      { icon: 'shield', label: 'Motion' },
      { icon: 'gamepad', label: 'Game ready' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 8 },
  },

  {
    id: 'pack-pbr',
    name: 'Pack PBR',
    route: '/pack-pbr',
    description: 'Pack PBR maps into one channel-packed texture, or generate a full PBR set from a single image.',
    keywords: ['metalness', 'roughness', 'ao', 'orm', 'channel packing'],
    icon: 'layers-3',
    thumbnail: '/thumbnails/pack-pbr.webp',
    seo: {
      title: 'ORM Texture Packer & Image to PBR Maps | Asset Bench',
      description:
        'Pack AO, roughness and metallic maps into one ORM texture or Unity HDRP mask, or generate PBR maps from a single image. Runs in your browser.',
    },
    features: [
      { icon: 'layers-3', label: 'ORM pack' },
      { icon: 'image-down', label: 'Fewer maps' },
      { icon: 'gauge', label: 'Faster' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 9 },
  },
  {
    id: 'texture-resizer',
    name: 'Texture Resizer',
    route: '/texture-resizer',
    description: 'Resize textures to 4K / 2K / 1K or a custom size.',
    keywords: ['downscale', 'resolution', 'image'],
    icon: 'maximize-2',
    thumbnail: '/thumbnails/texture-resizer.webp',
    seo: {
      title: 'Batch Texture Resizer — 4K, 2K, 1K to WebP/PNG | Asset Bench',
      description:
        'Resize up to 40 PNG, JPEG or WebP textures at once to 4K, 2K, 1K, 512 or a custom size, with power-of-two presets. Runs in your browser.',
    },
    features: [
      { icon: 'maximize-2', label: 'Smaller' },
      { icon: 'shield', label: 'Detail' },
      { icon: 'zap', label: 'Fast' },
    ],
    // layout: 'v2', // shared tool page (ToolLayout.js), pilot 16 Dec 2026 - OFF on live until reviewed (switch back on for the preview)
    status: 'available',
    category: 'optimise',
    bento: { order: 10 },
    api: { endpoint: 'POST /api/v1/textures/resize', vsCommand: 'Send to AssetBench resize textures' },
  },

  // ---------- Build & Convert ----------
  {
    id: 'convert-files',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'STL', 'PLY', 'DAE', '3MF', '24 formats'],
    name: '3D Model Converter',
    searchTerm: 'fbx to glb converter',
    route: '/convert-files',
    description: 'Open 24 model formats and save to 14, including FBX, GLB, OBJ, DAE and 3MF.',
    keywords: ['fbx', 'obj', 'gltf', 'glb', 'usd', 'usdz', 'stl', 'ply', 'dae', 'collada', '3mf', '3ds', 'pmx', 'vox', 'x3d', 'vrml', 'format', 'model convertor', 'model converter'],
    icon: 'refresh-cw',
    thumbnail: '/thumbnails/convert-files.webp',
    seo: {
      title: '3D Model Converter: FBX, OBJ, STL to GLB | Asset Bench',
      description:
        'Convert 3D models between 24 input and 14 output formats, including FBX, OBJ, STL, DAE, PLY, 3MF and GLB. Files are never uploaded.',
    },
    features: [
      { icon: 'refresh-cw', label: 'Formats' },
      { icon: 'package-open', label: 'GLB out' },
      { icon: 'zap', label: 'Fast' },
    ],
    status: 'available',
    category: 'build',
    bento: { order: 15 },
    api: { endpoint: 'POST /api/v1/3d/convert', vsCommand: 'Send to AssetBench convert model to GLB' },
  },
  {
    id: 'glb-builder',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    name: '3D Model Merger',
    searchTerm: 'merge glb files',
    ownSample: true,
    route: '/glb-builder',
    description: 'Arrange GLB, glTF, FBX and OBJ assets on a ground plane and export one merged GLB, glTF, FBX or OBJ scene.',
    keywords: ['arranger', 'arrange', 'combine', 'join', 'assemble', 'scene build', 'layout', 'place', 'level', 'merge', 'obj', 'mtl'],
    icon: 'package-plus',
    thumbnail: '/thumbnails/glb-builder.webp?v=2',
    seo: {
      title: 'Merge GLB, FBX & OBJ Files Online | Asset Bench',
      description:
        'Merge GLB, glTF, FBX and OBJ models: place, rotate and scale them, then export one combined GLB, glTF, FBX or OBJ scene. Nothing uploaded.',
    },
    // Double-width artwork for the featured slot on the All Tools page.
    banner: '/thumbnails/glb-builder-wide.webp',
    features: [
      { icon: 'package-plus', label: 'Arrange' },
      { icon: 'git-merge', label: 'Merge' },
      { icon: 'grid', label: 'One scene' },
    ],
    status: 'available',
    category: 'build',
    bento: { order: 5 },
  },
  {
    id: 'texture-rewrapper',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    name: 'Texture Rewrapper',
    route: '/texture-rewrapper',
    description: 'Wrap seamless textures, multi-map PBR sets, or .ZIP material packs onto any 3D model (GLB, glTF, OBJ or FBX) per part, with UV/Triplanar projection and GLB or ZIP export.',
    keywords: ['texture rewrapper', 'material changer', 'seamless', 'seamless texture', 'pbr material', 'pbr zip', 'zip texture', 'orm', 'rewrap', 'retexture', 'uv wrap', 'triplanar', 'cylindrical', 'normal map', 'roughness map', 'metallic map', 'ao map', 'bump map', 'auto split', 'carbon weave', 'damascus', 'glb', 'gltf', 'obj', 'fbx', '3d material'],
    icon: 'layers-3',
    thumbnail: '/thumbnails/texture-rewrapper.webp',
    lensThumbnail: '/thumbnails/texture-rewrapper-lens.webp',
    banner: '/thumbnails/texture-rewrapper-wide.webp',
    seo: {
      title: 'Texture Rewrapper — 3D PBR Material Changer | Asset Bench',
      description:
        'Wrap seamless PBR textures or material ZIPs onto GLB, OBJ & FBX 3D models in your browser. Re-project UVs and export a wrapped GLB or texture pack.',
    },
    features: [
      { icon: 'layers', label: 'Seamless Wrap' },
      { icon: 'sparkles', label: 'Per-Part PBR' },
      { icon: 'package-open', label: 'GLB + ZIP Out' },
    ],
    status: 'available',
    category: 'build',
    bento: { order: 2 },
  },
  {
    // 14 Nov (user: "add this new tool as 2nd tool on homepage"): src/tools/motion-forge frames the built app.
    id: 'motion-forge',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    name: 'GLB Spin',
    route: '/motion-forge',
    description: 'Add spin, bounce, pulse and sway animations to any part of a GLB, glTF, FBX or OBJ model, then export an animated GLB.',
    keywords: ['animate', 'animation', 'animator', 'spin', 'bounce', 'pulse', 'sway', 'wobble', 'orbit', 'keyframes', 'idle animation', 'rotate', 'loop', 'animated glb', 'fbx', 'motion', 'obj', 'mtl'],
    icon: 'play-circle',
    thumbnail: '/thumbnails/motion-forge.webp',
    banner: '/thumbnails/motion-forge-wide.webp',
    seo: {
      title: 'GLB Spin — Animate GLB, FBX & OBJ Models | Asset Bench',
      description:
        'Pick any part of a GLB, glTF, FBX or OBJ model and add spin, bounce, pulse, sway, orbit or custom keyframes, then export an animated GLB.',
    },
    features: [
      { icon: 'refresh-cw', label: 'Presets' },
      { icon: 'activity', label: 'Keyframes' },
      { icon: 'play-circle', label: 'Animated GLB' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 4 },
  },
  {
    id: 'model-splitter',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    name: 'Model Splitter',
    route: '/model-splitter',
    description: 'Split a model into loose parts, materials or objects and export each as its own GLB.',
    keywords: ['loose parts', 'by material', 'separate', 'break apart', 'export objects', 'part splitter', 'explode', 'fbx', 'obj', 'gltf'],
    icon: 'git-branch',
    thumbnail: '/thumbnails/model-splitter.webp',
    seo: {
      title: 'Split a 3D Model Into Parts — GLB, FBX, OBJ | Asset Bench',
      description:
        'Split a GLB, glTF, FBX or OBJ model by loose parts, materials or objects, set pivots and export separate GLB files. Keeps rigs and animations.',
    },
    features: [
      { icon: 'git-branch', label: 'Split' },
      { icon: 'package-open', label: 'Per part' },
      { icon: 'bone', label: 'Keeps rigs' },
    ],
    status: 'available',
    category: 'build',
    bento: { order: 3 },
  },

  // ---------- Inspect & Preview ----------
  {
    // 1 Dec 2026: the free viewer as a tool, first on the site (user: "put in the top row a viewer clearly labelled
    // GLB, OBJ, FBX rig animation and other formats viewer"). Reads files itself (FBX/OBJ/STL), so no FbxBridge flags.
    id: '3d-model-viewer',
    free: true,
    hideFromToolsPage: true,
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'STL', 'ZIP'],
    name: '3D Model Viewer',
    searchTerm: '3d model viewer online',
    route: '/glb-viewer',
    description: 'Open GLB, glTF, FBX, OBJ and STL files in your browser: orbit, play animations and see the rig. Free, nothing uploaded.',
    keywords: ['glb viewer', 'gltf viewer', 'fbx viewer', 'obj viewer', 'stl viewer', '3d model viewer', 'online 3d viewer', '3d file viewer', 'view glb online', 'view fbx online', 'fbx animation viewer', 'rig viewer', 'skeleton viewer', 'animation preview', 'free 3d viewer'],
    icon: 'eye',
    thumbnail: '/thumbnails/3d-model-viewer.webp',
    seo: {
      title: 'GLB, FBX, OBJ & STL Viewer Online | Asset Bench',
      description:
        'Free online 3D viewer for GLB, glTF, FBX, OBJ and STL. Orbit, play animations, show bones, check triangles and materials. No upload.',
    },
    features: [
      { icon: 'layers-3', label: 'GLB · FBX · OBJ · STL' },
      { icon: 'bone', label: 'Rigs & bones' },
      { icon: 'play-circle', label: 'Animations' },
    ],
    status: 'available',
    category: 'build',
    cardTheme: 'red',
    liveViewer: true, // its card holds the real viewer: drop a model on the home page and it opens right there (BentoCard.js)
  },
  {
    id: 'inspect-glb',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'ZIP'],
    objInput: true,
    fbxInput: true,
    name: 'GLB Inspector',
    searchTerm: 'glb inspector',
    route: '/inspect-glb',
    description: 'Explore every mesh, material, texture and byte in a GLB, glTF, FBX or OBJ model.',
    keywords: ['rename', 'name parts', 'tags', 'inspect', 'debug', 'structure', 'validate', 'json', 'scene graph', 'hierarchy', 'wireframe', 'uv', 'check', 'fbx', 'obj', 'mtl'],
    icon: 'search',
    thumbnail: '/thumbnails/inspect-glb.webp',
    seo: {
      title: 'GLB Inspector: Check What Makes It Big | Asset Bench',
      description:
        'Open a GLB, glTF, FBX or OBJ and explore its scene tree, meshes, materials, textures, animations and size breakdown. No upload.',
    },
    features: [
      { icon: 'search', label: 'Structure' },
      { icon: 'file-text', label: 'Report' },
      { icon: 'shield', label: 'Validate' },
    ],
    status: 'available',
    category: 'inspect',
    bento: { order: 2 },
    api: { endpoint: 'POST /api/v1/3d/audit', vsCommand: 'Send to AssetBench inspect GLB structure', free: true },
  },
  {
    id: 'mobile-ready-checker',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    fbxInput: true,
    name: 'Mobile Poly Budget Checker',
    searchTerm: 'mobile game polygon budget',
    route: '/mobile-ready-checker',
    description: 'Check whether your GLB, glTF, FBX or OBJ is phone-ready, and see which tool fixes each problem.',
    keywords: ['mobile', 'phone', 'performance', 'budget', 'vr', 'quest', 'draw calls', 'triangles', 'texture memory', 'check', 'game ready', 'fbx', 'obj', 'mtl'],
    icon: 'smartphone',
    thumbnail: '/thumbnails/mobile-ready-checker.webp',
    banner: '/thumbnails/mobile-ready-checker-wide.webp',
    seo: {
      title: 'Mobile 3D Model Poly Budget Checker | Asset Bench',
      description:
        'Check GLB, glTF, FBX or OBJ models against mobile, VR and web budgets for triangles, texture memory and draw calls, with fix links.',
    },
    cardTheme: 'blue',
    features: [
      { icon: 'smartphone', label: 'Phone & VR' },
      { icon: 'gauge', label: 'Budgets' },
      { icon: 'wand-2', label: 'Fix links' },
    ],
    status: 'available',
    category: 'inspect',
    bento: { order: 1 },
    api: { endpoint: 'POST /api/v1/check', vsCommand: 'Send to AssetBench check mobile ready', free: true },
  },
  {
    id: 'asset-compare',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'ZIP'],
    objInput: true,
    fbxInput: true,
    name: 'Compare 3D Models',
    searchTerm: 'compare 3d models',
    route: '/asset-compare',
    description: 'Compare two GLB, glTF, FBX or OBJ models side by side, stat by stat.',
    keywords: ['diff', 'before after', 'side by side', 'versus', 'regression', 'slider', 'fbx', 'obj', 'mtl'],
    icon: 'columns-2',
    thumbnail: '/thumbnails/asset-compare.webp',
    seo: {
      title: 'Compare Two 3D Models Side by Side | Asset Bench',
      description:
        'Compare two 3D models (GLB, glTF, FBX or OBJ) side by side or with a slider, with a stat-by-stat diff of triangles, textures, materials and animations.',
    },
    features: [
      { icon: 'columns-2', label: 'Compare' },
      { icon: 'gauge', label: 'Stat diff' },
      { icon: 'eye', label: 'Visual' },
    ],
    status: 'available',
    category: 'inspect',
    bento: { order: 5 },
  },
  {
    id: 'asset-report',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'ZIP'],
    objInput: true,
    fbxInput: true,
    name: '3D Model Audit Report',
    searchTerm: '3d asset audit',
    route: '/asset-report',
    description: 'Audit a whole folder of GLB, glTF, FBX and OBJ assets with scores, budgets and CSV export.',
    keywords: ['audit', 'batch', 'summary', 'export csv', 'score', 'budget', 'library', 'pdf', 'fbx', 'obj', 'mtl'],
    icon: 'file-text',
    thumbnail: '/thumbnails/asset-report.webp',
    seo: {
      title: 'Batch 3D Model Audit Report | Asset Bench',
      description:
        'Audit a whole folder of GLB, glTF, FBX and OBJ models: scores, platform budgets, errors and thumbnails for every asset. Export as CSV, JSON or printable PDF.',
    },
    features: [
      { icon: 'file-text', label: 'Audit' },
      { icon: 'grid', label: 'Batch' },
      { icon: 'columns-2', label: 'CSV out' },
    ],
    status: 'available',
    category: 'inspect',
    bento: { order: 3 },
    api: { endpoint: 'POST /api/v1/3d/audit', vsCommand: 'Send to AssetBench audit 3D asset library', free: true },
  },

  {
    id: 'rig-inspector',
    acceptedFormats: ['GLB', 'glTF', 'FBX'],
    fbxInput: true,
    name: '3D Rig Checker',
    searchTerm: 'fbx rig checker',
    route: '/rig-inspector',
    description: 'Inspect bones, weights and skinning.',
    keywords: ['skeleton', 'joints', 'weights', 'skin', 'rigging', 'fbx'],
    icon: 'bone',
    thumbnail: '/thumbnails/rig-inspector.webp',
    seo: {
      title: 'Rig Checker: GLB & FBX Bones and Weights | Asset Bench',
      description:
        'Inspect the skeleton of a GLB, glTF or FBX: bone hierarchy, skin weights, unweighted vertices and duplicate joint names, in your browser.',
    },
    features: [
      { icon: 'bone', label: 'Joints' },
      { icon: 'search', label: 'Weights' },
      { icon: 'shield', label: 'Validate' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 6 },
  },
  {
    id: 'animation-inspector',
    acceptedFormats: ['GLB', 'glTF', 'FBX'],
    fbxInput: true,
    name: 'GLB & FBX Animation Viewer',
    searchTerm: 'fbx animation viewer',
    route: '/animation-inspector',
    description: 'View and analyse animation clips.',
    keywords: ['clips', 'preview', 'playback', 'timeline', 'fbx'],
    icon: 'play-circle',
    thumbnail: '/thumbnails/animation-inspector.webp',
    seo: {
      title: 'GLB & FBX Animation Viewer Online | Asset Bench',
      description:
        'Play and scrub GLB, glTF or FBX animation clips, view curves and check they loop cleanly. Flags empty tracks and common faults.',
    },
    features: [
      { icon: 'play-circle', label: 'Preview' },
      { icon: 'activity', label: 'Curves' },
      { icon: 'search', label: 'Issues' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 7 },
  },
  {
    id: 'character-workshop',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    fbxInput: true,
    name: '3D Character Previewer',
    searchTerm: '3d character animation viewer',
    route: '/character-workshop',
    description: 'Import a GLB or FBX character, preview and check its animations and rig, then export a game-ready GLB.',
    keywords: ['character', 'fbx to glb', 'mixamo', 'rig', 'skeleton', 'animation', 'idle', 'walk', 'run', 'three.js', 'isometric', 'npc', 'agent', 'fbx'],
    icon: 'bone',
    thumbnail: '/thumbnails/character-workshop.webp',
    banner: '/thumbnails/character-workshop-wide.webp',
    seo: {
      title: '3D Character Animation Previewer | Asset Bench',
      description:
        'Import a GLB, glTF or FBX character, play its animation clips, check rig, materials and scale, then export a GLB with the clips you choose.',
    },
    features: [
      { icon: 'bone', label: 'Rig check' },
      { icon: 'play-circle', label: 'Clips' },
      { icon: 'package-open', label: 'GLB out' },
    ],
    status: 'beta',
    category: 'build',
    bento: { order: 11 },
  },
  {
    id: 'palm-bake',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    fbxInput: true,
    name: 'Weapon Attach & Bake',
    searchTerm: 'attach weapon to character model', // 21 Nov: was Palm Bake (same address, /palm-bake)
    route: '/palm-bake',
    description: 'Attach weapons and props to character bone sockets with gizmo precision, verify the bake round-trip and export a binary GLB or ZIP bundle.',
    keywords: ['weapon bake', 'palm bake', 'weapon', 'sword', 'shield', 'socket', 'palm', 'hand bone', 'equip', 'character', 'glb', 'attach', 'bake', 'gizmo', 'verify'],
    icon: 'swords',
    thumbnail: '/thumbnails/palm-bake.webp',
    banner: '/thumbnails/palm-bake-wide.webp',
    seo: {
      title: 'Attach Weapons to 3D Characters (GLB) | Asset Bench',
      description:
        'Attach weapons to a GLB character’s bone sockets with grip presets and gizmo alignment, check the baked result, then export GLB or ZIP.',
    },
    features: [
      { icon: 'bone', label: 'Bone sockets' },
      { icon: 'swords', label: 'Gizmo grip presets' },
      { icon: 'package-open', label: 'GLB + ZIP out' },
    ],
    status: 'beta',
    category: 'animation',
    bento: { order: 11 },
  },
  {
    // 👕 21 Nov (user: "other places to put the merch tool" -> its own page): the merch mockup app (source in
    // mockup-studio/, built into public/tools/mockup-studio/). Free to use - it sells the merch, it doesn't gate it.
    id: 'merch-studio',
    name: 'Merch Mockup Generator',
    searchTerm: 't shirt mockup generator',
    route: '/merch-studio',
    description: 'Put your art on tees, hoodies, caps, totes, mugs and phone cases. Spin the mockup in 3D and save a PNG.',
    keywords: ['merch', 'mockup', 't-shirt', 'tee', 'hoodie', 'mug', 'tote', 'cap', 'phone case', 'print on demand', 'pod', 'shirt mockup', 'apparel'],
    icon: 'shirt',
    thumbnail: '/thumbnails/merch-studio.webp',
    // 1 Dec 2026 (user: "move the merch tool thumbnail image down until all of top is visable"): cards crop to the top of
    // the picture (the collar and the print), not its middle (BentoCard.js)
    thumbPosition: '50% 0%',
    banner: '/thumbnails/merch-studio-wide.webp',
    seo: {
      title: 'Free 3D T-Shirt & Merch Mockup Generator | Asset Bench',
      description:
        'Free merch mockup generator: put your art on a t-shirt, hoodie, cap, tote, mug or phone case, spin it in 3D and save a PNG.',
    },
    features: [
      { icon: 'shirt', label: '7 products' },
      { icon: 'refresh-cw', label: '360° 3D mockups' },
      { icon: 'camera', label: 'PNG export' },
    ],
    status: 'available',
    free: true,
    category: 'build',
    bento: { order: 6 },
  },
  {
    id: 'thumbnail-maker',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    name: '3D Thumbnail Generator',
    searchTerm: '3d model thumbnail generator',
    route: '/thumbnail-maker',
    description: 'Render thumbnails, sprite sheets and catalogues from GLB, glTF, FBX and OBJ models.',
    keywords: ['shop listing', 'product description', 'tags', 'preview image', 'render', 'icon', 'snapshot', 'obj', 'mtl'],
    icon: 'camera',
    thumbnail: '/thumbnails/thumbnail-maker.webp',
    seo: {
      title: '3D Model Thumbnail Generator | Asset Bench',
      description:
        'Render thumbnails for one or many GLB, glTF, FBX and OBJ models, then download PNGs, a sprite sheet or a printable asset catalogue.',
    },
    features: [
      { icon: 'camera', label: 'Renders' },
      { icon: 'image-down', label: 'PNG out' },
      { icon: 'grid', label: 'Batch' },
    ],
    status: 'available',
    // Free for everyone: no paywall or £3 offer, and a "Free tool" ribbon on its card.
    free: true,
    category: 'inspect',
    bento: { order: 4 },
  },
  {
    id: 'fbx-retarget-animation',
    acceptedFormats: ['GLB', 'FBX', 'VRM', 'DAE', 'BVH'],
    name: 'FBX Retarget Animation',
    route: '/fbx-retarget-animation',
    description: 'Put animations from Mixamo, BVH, VRM, AccuRig or Unreal onto your own rigged character and bake them into its existing bones.',
    keywords: ['retarget', 'fbx retarget', 'animation retargeting', 'mixamo', 'bvh', 'vrm', 'vrma', 'accurig', 'character creator', 'unreal', 'meshy', 'tripo', 't-pose', 'a-pose', 'foot ik', 'bake animations', 'glb', 'fbx'],
    icon: 'bone',
    thumbnail: '/thumbnails/fbx-retarget-animation.webp',
    seo: {
      title: 'FBX Retarget Animation — Mixamo, BVH & VRM | Asset Bench',
      description:
        'Drop any rigged character (GLB, FBX, VRM) and animation (FBX, GLB, BVH, VRMA) to bake retargeted clips straight onto its bones in your browser.',
    },
    features: [
      { icon: 'bone', label: 'Shape + Name Mapping' },
      { icon: 'activity', label: 'T-Pose ↔ A-Pose & IK' },
      { icon: 'play-circle', label: 'GLB, FBX & Motion Out' },
    ],
    status: 'available',
    // 3 Dec 2026: old /retarget-baker removed; latest studio baker FBX Retarget Animation is the one retarget tool.
    category: 'build',
    bento: { order: 1 },
  },
  {
    id: 'character-equipment-animator',
    acceptedFormats: ['GLB', 'glTF', 'FBX'],
    fbxInput: true,
    ownSample: true,
    name: 'Character Equipment Animator',
    route: '/character-equipment-animator',
    description: 'Attach wearable or handheld equipment GLBs to rigged characters, auto-rig with visual points, animate secondary sway & bounce, and export one combined animated GLB.',
    isNew: true,
    sticker: 'New tool',
    keywords: ['character equipment animator', 'equipment rigger', 'backpack', 'sword', 'shield', 'helmet', 'cape', 'armour', 'attach equipment', 'auto rig', 'secondary motion', 'sway', 'bounce', 'bake animation', 'combined glb', 'socket'],
    icon: 'bone',
    thumbnail: '/thumbnails/character-equipment-animator.webp?v=2',
    seo: {
      title: 'Character Equipment Animator — Attach & Bake | Asset Bench',
      description:
        'Attach weapons, shields, capes or backpacks to rigged GLB characters, add spring sway or bounce, and export one combined animated GLB.',
    },
    cardTheme: 'amber',
    features: [
      { icon: 'bone', label: 'Point Auto-Rig' },
      { icon: 'activity', label: 'Sway & Bounce' },
      { icon: 'package-open', label: 'Baked GLB Out' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 1 },
  },
  {
    id: 'rigforge',
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ'],
    fbxInput: true,
    ownSample: true,
    name: 'RigForge',
    route: '/rigforge',
    description: 'Rig a small humanoid game character: place the joints, pick an Unreal, Unity, Mixamo or mobile skeleton, paint weights, test it and export a GLB.',
    isNew: true,
    sticker: 'New tool',
    keywords: ['rigforge', 'auto rig', 'auto rigger', 'rig a character', 'skeleton', 'skinning', 'weight painting', 't-pose', 'a-pose', 'humanoid rig', 'unity humanoid', 'unreal skeleton', 'mixamo', 'fingers', 'low poly', 'mobile rig'],
    icon: 'bone',
    thumbnail: '/thumbnails/rigforge.webp',
    seo: {
      title: 'RigForge — Auto Rig a Humanoid Character Online | Asset Bench',
      description:
        'Rig a humanoid character in your browser: place joints, pick an Unreal, Unity or Mixamo style skeleton, paint weights and export GLB. No upload.',
    },
    cardTheme: 'amber',
    features: [
      { icon: 'bone', label: 'Joint Auto-Rig' },
      { icon: 'activity', label: 'Weight Painting' },
      { icon: 'package-open', label: 'GLB Out' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 1 },
  },
  {
    id: 'small-physics-engine',
    acceptedFormats: ['GLB', 'glTF'],
    ownSample: true,
    name: 'Simple Physics',
    route: '/small-physics-engine',
    description: 'Browser-local 3D physics workbench for 6-DOF ragdoll colliders, weapon sweep collision testing, cannon-es rigid-body drop stacking, collider simplification, spring bones & UCX collision mesh export.',
    isNew: true,
    sticker: 'New tool',
    keywords: ['simple physics', 'small physics engine', 'physics workbench', 'ragdoll', '6-dof', 'collider', 'collision mesh', 'ucx', 'convex hull', 'compound collider', 'weapon collision', 'hitbox', 'cannon-es', 'rigid body', 'drop test', 'stacking', 'spring bones', 'secondary motion', 'center of mass', 'glb physics', 'unreal ucx', 'unity collider', 'godot collider'],
    icon: 'box',
    thumbnail: '/thumbnails/small-physics-engine.webp?v=4',
    seo: {
      title: 'Simple Physics — 3D Ragdoll & Collider Studio | Asset Bench',
      description:
        'Build and test 3D physics in your browser: 6-DOF ragdoll colliders, convex hulls, drop stacking, spring bones, and UCX collision mesh GLB export.',
    },
    cardTheme: 'amber',
    features: [
      { icon: 'box', label: 'Ragdoll & Colliders' },
      { icon: 'activity', label: 'Rigid-Body & Springs' },
      { icon: 'package-open', label: 'UCX & GLB Export' },
    ],
    status: 'available',
    category: 'animation',
    bento: { order: 1 },
  },
  {
    id: 'ai-game-ready-optimiser',
    name: 'AI Model Optimiser',
    searchTerm: 'optimize ai 3d models',
    route: '/ai-game-ready-optimiser',
    description: 'Drop a 3D model, pick Web, Mobile, VR, Desktop, AR or custom limits, and auto-optimise geometry, textures, animations and LODs with visual quality checks.',
    isNew: true,
    sticker: 'New tool',
    keywords: [
      'ai game-ready optimiser',
      'auto optimise glb',
      'game ready 3d model',
      '3d model optimiser',
      'reduce glb size',
      'mobile 3d budget',
      'vr quest 3d optimiser',
      'lod generator',
      'mesh simplification',
      'visual quality check',
      'before after 3d compare',
      'fbx to game ready glb',
    ],
    acceptedFormats: ['GLB', 'glTF', 'FBX', 'OBJ', 'STL', 'ZIP'],
    icon: 'sparkles',
    thumbnail: '/thumbnails/ai-game-ready-optimiser.webp',
    seo: {
      title: 'Make AI 3D Models Game-Ready | Asset Bench',
      description:
        'Drop a GLB, FBX, OBJ or STL, pick Web, Mobile, VR, Desktop or AR limits, and auto-optimise geometry, textures, animations and LODs in your browser.',
    },
    features: [
      { icon: 'sparkles', label: '1-Click Auto Pipeline' },
      { icon: 'shield', label: '6-Angle Quality Guard' },
      { icon: 'layers', label: 'LOD0–LOD2 & Reports' },
    ],
    status: 'available',
    category: 'optimise',
    bento: { order: 1 },
    api: { endpoint: 'POST /api/v1/game-ready', vsCommand: 'Send to AssetBench make game-ready' },
  },
];

export function getToolById(id) {
  return TOOLS.find((tool) => tool.id === id) ?? null;
}

export function getToolByRoute(route) {
  return TOOLS.find((tool) => tool.route === route) ?? null;
}

/** Whether a tool shows in lists, search and links: false for a 'paused' tool (and for a missing one). */
export function isListed(tool) {
  return !!tool && tool.status !== 'paused';
}

/** Every tool that's listed (not paused). */
export function listedTools() {
  return TOOLS.filter(isListed);
}

export function getToolsByCategory(categoryId) {
  return TOOLS.filter((tool) => tool.category === categoryId && isListed(tool));
}

/**
 * Tools pinned ahead of live run ranking on the homepage.
 * Only the live interactive 3D Model Viewer stays pinned to slot 0 (the wide 8-col card on row 1);
 * every other tool ranks purely by live site-wide runs (UsageService.js).
 */
export const PINNED_ORDER = [
  'character-factory',
  'glb-builder',
  'character-equipment-animator',
  'rigforge',
  'optimise-glb',
  'motion-forge',
  'merch-studio',
  'line-studio',
  'model-splitter',
  'convert-files',
  'alpha-cutout',
  'model-to-iso-sprites',
  'palm-bake',
  'rig-inspector',
  'thumbnail-maker',
  'reduce-polys',
  'strip-animations',
];

/**
 * Tools kept out of the homepage's top grid (its first 8 cards, before the first advert) however many runs they
 * have: each sits at that card index or later. 5 Dec 2026: ColouringStudio moved down below the top grid.
 */
export const HELD_BELOW = {};

/**
 * Starting order for Most Used tool grids, used before live run counts arrive
 * and to break ties between tools with the same run count. Seeded from live
 * site-wide runs (/api/usage).
 */
export const POPULARITY_ORDER = [
  'character-factory',
  'glb-builder',
  'fbx-retarget-animation',
  'rig-inspector',
  '3d-model-viewer',
  'line-studio',
  'reduce-polys',
  'strip-animations',
  'model-to-iso-sprites',
  'thumbnail-maker',
  'merch-studio',
  'optimise-glb',
  'palm-bake',
  'alpha-cutout',
  'character-equipment-animator',
  'image-to-vector',
  'inspect-glb',
  'pack-pbr',
  'app-icon-generator',
  'motion-forge',
  'texture-resizer',
  'character-workshop',
  'texture-rewrapper',
  'animation-inspector',
  'animation-optimiser',
  'asset-report',
  'model-splitter',
  'xcassets-generator',
  'compress-textures',
  'iso-scene-builder',
  'mobile-ready-checker',
  'asset-pipeline',
  'ai-game-ready-optimiser',
  'asset-compare',
  'convert-files',
  'generate-lods',
  'ktx2-texture-encoder',
  'retopolab',
  'small-physics-engine',
  'isometric-world-animator',
  'rigforge',
];

/**
 * Newest tools added to Asset Bench, newest first (powers Grid 2: New tools).
 */
export const NEW_TOOLS_ORDER = [
  'rigforge',
  'ai-game-ready-optimiser',
  'small-physics-engine',
  'character-equipment-animator',
  'retopolab',
  'texture-rewrapper',
  'merch-studio',
  'image-to-vector',
  'palm-bake',
  'motion-forge',
  '3d-model-viewer',
  'fbx-retarget-animation',
];

/**
 * Starting order for Top Views tool grids, used before live open/view counts
 * arrive and to break ties. Seeded from live site-wide opens (/api/usage).
 */
export const VIEWS_ORDER = [
  'isometric-world-animator',
  'merch-studio',
  'character-factory',
  'glb-builder',
  'model-splitter',
  'line-studio',
  'convert-files',
  'motion-forge',
  'model-to-iso-sprites',
  'rig-inspector',
  'palm-bake',
  'reduce-polys',
  '3d-model-viewer',
  'alpha-cutout',
  'optimise-glb',
  'fbx-retarget-animation',
  'thumbnail-maker',
  'strip-animations',
  'compress-textures',
  'mobile-ready-checker',
  'animation-inspector',
  'animation-optimiser',
  'ktx2-texture-encoder',
  'app-icon-generator',
  'character-workshop',
  'xcassets-generator',
  'asset-report',
  'pack-pbr',
  'inspect-glb',
  'character-equipment-animator',
  'iso-scene-builder',
  'texture-resizer',
  'generate-lods',
  'image-to-vector',
  'retopolab',
  'asset-compare',
  'texture-rewrapper',
  'asset-pipeline',
  'small-physics-engine',
  'ai-game-ready-optimiser',
  'rigforge',
];

/**
 * Whether a tool works on 2D images or 3D models, shown as a tag and a
 * border colour on every tool card. `3d-2d` is for tools that take a 3D
 * model and give back 2D images (sprites, thumbnails). Any tool not listed
 * in `tools` is 3D.
 */
export const DIMENSIONS = [
  { id: '3d', label: '3D', title: 'Works on 3D models' },
  { id: '2d', label: '2D', title: 'Works on 2D images', tools: ['isometric-world-animator', 'image-to-vector', 'merch-studio', 'alpha-cutout', 'line-studio', 'iso-scene-builder', 'texture-resizer', 'app-icon-generator', 'xcassets-generator'] },
  { id: '3d-2d', label: '3D → 2D', title: 'Takes a 3D model, gives back 2D images', tools: ['model-to-iso-sprites', 'thumbnail-maker'] },
];

export function getToolDimension(tool) {
  return DIMENSIONS.find((d) => d.tools?.includes(tool.id)) ?? DIMENSIONS[0];
}


/** A category's tools in their /tools bento order (most runs first via POPULARITY_ORDER). */
export function getBentoTools(categoryId) {
  const order = (tool) => { const i = POPULARITY_ORDER.indexOf(tool.id); return i === -1 ? POPULARITY_ORDER.length + (tool.bento?.order ?? 0) : i; };
  return getToolsByCategory(categoryId).sort((a, b) => order(a) - order(b));
}

export function getOrderedTools() {
  const rank = (tool) => {
    const i = POPULARITY_ORDER.indexOf(tool.id);
    return (tool.status === 'coming-soon' ? 1000 : 0) + (i === -1 ? POPULARITY_ORDER.length : i);
  };
  return TOOLS.filter(isListed).sort((a, b) => rank(a) - rank(b));
}


/**
 * Tool groups for the /2d-games page, in display order. A tool can sit in
 * more than one group; ids missing from TOOLS are skipped.
 */
export const GAME_2D_GROUPS = [
  {
    id: 'isometric',
    label: 'Isometric game assets',
    description: 'Turn 3D models into matching 2:1 iso sprite sets, eight directions and animated, then lay them out on an isometric grid.',
    tools: ['isometric-world-animator', 'model-to-iso-sprites', 'iso-scene-builder'],
  },
  {
    id: '2d',
    label: '2D game tools',
    description: 'Sprite sheets, transparent frames, clean line art and UI icons.',
    tools: ['alpha-cutout', 'line-studio', 'app-icon-generator'],
  },
];

// Sections ordered by their top-ranked (most-run) tool: Build & Convert (1st), Animation & Rigging (2nd), Optimise (3rd), Inspect & Preview (4th).
{
  const best = (c) => Math.min(...TOOLS.filter((t) => t.category === c.id).map((t) => { const i = POPULARITY_ORDER.indexOf(t.id); return i === -1 ? 999 : i; }));
  CATEGORIES.sort((x, y) => best(x) - best(y));
}
