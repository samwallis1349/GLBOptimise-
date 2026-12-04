/**
 * Canonical AssetBench Public Shop Catalogue (5 categories, 13 digital products).
 * 4 Dec 2026 (user: "change the pricing of the products to 5, 10, £20 ... 1 - 24hr turnaround"): three price tiers
 * (£5 printables & textures, £10 game graphics & 3D fixes, £20 characters / presentation / logos); every product 1–24 hr.
 * Shared between the compact Public Shop Gadget (src/pages/vault/workshop/ShopWorkshop.js)
 * and the Cloudflare Worker order & AI product-finder API (worker/shopOrders.js).
 *
 * Strict 1-to-1 mapping: every productId maps to exactly one independent Genius Agent ID
 * in the private Habitat Build Workshop. Bundles stays available for future combined
 * packages — no unfinished bundles are invented or advertised.
 */

export const SHOP_CATEGORIES = [
  { id: '3d', label: '3D', icon: '🧊', heading: '3D Production' },
  { id: 'graphics', label: 'Graphics', icon: '🎨', heading: 'Game Graphics' },
  { id: 'logos', label: 'Logos', icon: '✒️', heading: 'Logo Studio' },
  { id: 'printables', label: 'Printables', icon: '🖨️', heading: 'Printables' },
  { id: 'bundles', label: 'Bundles', icon: '📦', heading: 'Bundles' },
];

export const SHOP_PRODUCTS = [
  // ── 3D (4) ───────────────────────────────────────────────────────────────
  {
    id: 'character-creator',
    agentId: 'agent-character-creator',
    category: '3d',
    shortName: 'Character Creator',
    name: 'Character Creator',
    priceGbp: 20,
    image: '/thumbnails/character-workshop.webp',
    summary: 'Create a 3D character from an uploaded image, fully rigged with 25 animations.',
    description:
      'Turn your character reference image into a game-ready rigged 3D character with skeleton checks and a 25-animation pack (GLB/FBX where supported).',
    eta: '1–24 hr',
    requiresFile: true,
    fileUpload: {
      required: true,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Character reference image (PNG, JPG or WebP)',
      maxMb: 15,
    },
    fields: [
      { id: 'brief', label: 'Character notes & art style', type: 'textarea', required: true, placeholder: 'e.g. Stylised sci-fi ranger, heroic proportions, armour trim…' },
      { id: 'style', label: 'Style preset', type: 'select', required: false, options: ['Stylised', 'Realistic', 'Cartoon', 'Low-Poly', 'Anime', 'Sci-Fi', 'Fantasy'] },
      { id: 'engine', label: 'Target engine', type: 'select', required: false, options: ['Unity', 'Unreal Engine', 'Godot', 'Three.js / Web', 'Blender'] },
    ],
    deliverables: [
      'Rigged 3D character (GLB + FBX where supported)',
      '25-animation pack & clip manifest',
      'Skeleton, weight & geometry QC report',
      'Front / side / back / 3/4 preview renders',
    ],
    keywords: ['character', 'rig', 'rigged', '3d character', 'humanoid', '25 animations', 'animation', 'avatar', 'mixamo', 'skeleton', 'image to 3d', 'hero', 'npc'],
    defaultLiveEnabled: true,
  },
  {
    id: 'asset-variation-factory',
    agentId: 'agent-asset-variation',
    category: '3d',
    shortName: 'Asset Variations',
    name: 'Asset Variation Factory',
    priceGbp: 10,
    image: '/thumbnails/variant-forge.webp',
    summary: 'Alternative colours, materials, sizes and appearances from an existing model.',
    description:
      'Upload an existing 3D model and receive an organised collection of validated colour, material finish, and scale variants ready for your game.',
    eta: '1–24 hr',
    requiresFile: true,
    fileUpload: {
      required: true,
      accept: '.glb,.gltf,.obj,.fbx',
      label: 'Existing 3D model (GLB, glTF, OBJ or FBX)',
      maxMb: 50,
    },
    fields: [
      { id: 'brief', label: 'Requested variations', type: 'textarea', required: true, placeholder: 'e.g. 4 variants: Arctic White, Volcanic Red, Matte Gold, Oxidised Copper + 1.25x boss scale…' },
      { id: 'variantCount', label: 'Number of variants', type: 'select', required: false, options: ['3 variants', '4 variants', '6 variants'] },
    ],
    deliverables: [
      'Organised collection of variant GLB models',
      'Updated PBR base colour / metallic / roughness finishes',
      'Side-by-side variant comparison & integrity report (JSON)',
      'Packaged ZIP archive',
    ],
    keywords: ['variation', 'variant', 'recolour', 'recolor', 'skin', 'palette', 'material', 'scale', 'size', 'reskin', 'colourway', 'colorway', 'existing model'],
    defaultLiveEnabled: true,
  },
  {
    id: 'lod-optimisation-pack',
    agentId: 'agent-lod-optimisation',
    category: '3d',
    shortName: 'LOD & Optimise',
    name: 'LOD & Optimisation Pack',
    priceGbp: 10,
    image: '/thumbnails/generate-lods.webp',
    summary: 'Optimised models with multiple levels of detail for game engines.',
    description:
      'Convert, decimate, compress and generate clean LOD0–LOD3 meshes with optimised textures and engine budget validation for mobile, VR and web.',
    eta: '1–24 hr',
    requiresFile: true,
    fileUpload: {
      required: true,
      accept: '.glb,.gltf,.obj,.fbx',
      label: '3D model to optimise (GLB, glTF, OBJ or FBX)',
      maxMb: 50,
    },
    fields: [
      { id: 'brief', label: 'Target budget & notes', type: 'textarea', required: true, placeholder: 'e.g. Mobile prop under 8k tris, 1024px WebP textures, keep UVs clean…' },
      { id: 'target', label: 'Target platform', type: 'select', required: false, options: ['Mobile / iOS & Android', 'Web / Three.js', 'Meta Quest VR', 'Unity / Desktop', 'Unreal Engine', 'Godot'] },
    ],
    deliverables: [
      'Optimised LOD0, LOD1, LOD2 & LOD3 GLB files',
      'Meshopt / texture-optimised masters',
      'Before/after triangle, draw-call & VRAM QA scorecard',
      'Engine-ready ZIP package',
    ],
    keywords: ['lod', 'lods', 'optimise', 'optimize', 'reduce', 'polygon', 'poly', 'decimate', 'compress', 'draco', 'meshopt', 'mobile', 'quest', 'vr', 'game engine', 'shrink', 'smaller'],
    defaultLiveEnabled: true,
  },
  {
    id: '3d-presentation-pack',
    agentId: 'agent-3d-presentation',
    category: '3d',
    shortName: '3D Presentation',
    name: '3D Presentation Pack',
    priceGbp: 20,
    image: '/thumbnails/3d-model-viewer.webp',
    summary: 'Professional renders, turntables, thumbnails and product previews.',
    description:
      'Turn any 3D model into store-ready hero renders, orthographic views, turntable frame sequence, clean thumbnails and a technical spec sheet.',
    eta: '1–24 hr',
    requiresFile: true,
    fileUpload: {
      required: true,
      accept: '.glb,.gltf,.obj,.fbx',
      label: '3D model to present (GLB, glTF, OBJ or FBX)',
      maxMb: 50,
    },
    fields: [
      { id: 'brief', label: 'Lighting mood & framing notes', type: 'textarea', required: true, placeholder: 'e.g. Dark studio key light with amber rim, hero 3/4 store thumbnail…' },
      { id: 'backdrop', label: 'Backdrop style', type: 'select', required: false, options: ['Dark Studio', 'Clean White', 'Transparent Alpha', 'Warm Showroom'] },
    ],
    deliverables: [
      'Hero, front, side, back & 3/4 studio renders (PNG/WebP)',
      'Store-ready square & 16:9 thumbnails',
      'Turntable preview sequence & contact sheet',
      'Model spec sheet (JSON) in one ZIP',
    ],
    keywords: ['render', 'renders', 'turntable', 'presentation', 'showcase', 'product preview', '3d preview', 'portfolio', 'marketing shot', 'beauty shot'],
    defaultLiveEnabled: true,
  },

  // ── Graphics (5) ─────────────────────────────────────────────────────────
  {
    id: 'sprite-sheet-factory',
    agentId: 'agent-sprite-sheet',
    category: 'graphics',
    shortName: 'Sprite Sheets',
    name: 'Sprite Sheet Factory',
    priceGbp: 10,
    image: '/thumbnails/model-to-iso-sprites.webp',
    summary: 'Game character and object sprite sheets.',
    description:
      'Generate or clean transparent game sprite sheets with aligned animation frames, individual frame PNGs and a ready-to-import atlas JSON.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional character / sheet reference (PNG, JPG or WebP)',
      maxMb: 15,
    },
    fields: [
      { id: 'brief', label: 'Character / object & animation brief', type: 'textarea', required: true, placeholder: 'e.g. Pixel-art knight walk cycle, 4x2 grid, crisp dark outline, side-scroller…' },
      { id: 'grid', label: 'Frame layout', type: 'select', required: false, options: ['4x2 (8 frames)', '4x4 (16 frames)', '3x3 (9 frames)', '6x1 (6 frames)'] },
      { id: 'style', label: 'Art style', type: 'select', required: false, options: ['Pixel Art', 'Hand-Painted 2D', 'Cartoon / Cel', 'Isometric 2:1'] },
    ],
    deliverables: [
      'Transparent aligned sprite sheet PNG',
      'Individual cropped & baseline-aligned frame PNGs',
      'Atlas coordinate manifest (frames.json)',
      'Quality-checked ZIP package',
    ],
    keywords: ['sprite', 'sprites', 'sprite sheet', 'animation frames', '2d character', 'walk cycle', 'pixel art', 'atlas', 'frames'],
    defaultLiveEnabled: true,
  },
  {
    id: 'game-icon-pack',
    agentId: 'agent-game-icon',
    category: 'graphics',
    shortName: 'Game Icons',
    name: 'Game Icon Pack',
    priceGbp: 10,
    image: '/thumbnails/app-icon-generator.webp',
    summary: 'Coordinated inventory and game icons.',
    description:
      'Coordinated RPG, strategy or UI inventory icons with consistent lighting, transparent backgrounds, multiple game resolutions and an icon sheet.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional style reference image',
      maxMb: 10,
    },
    fields: [
      { id: 'brief', label: 'Icon list & theme', type: 'textarea', required: true, placeholder: 'e.g. Fantasy RPG potions, iron sword, oak shield, gold coins, spell scroll, ruby gem…' },
      { id: 'count', label: 'Pack size', type: 'select', required: false, options: ['6 icons', '9 icons', '12 icons'] },
      { id: 'style', label: 'Icon style', type: 'select', required: false, options: ['Painted Fantasy', 'Flat Vector UI', 'Sci-Fi Holo', 'Pixel RPG'] },
    ],
    deliverables: [
      'Coordinated transparent PNG icons (512px, 256px, 128px, 64px)',
      'Combined icon sheet preview PNG',
      'Icon manifest JSON',
      'Organised ZIP archive',
    ],
    keywords: ['icon', 'icons', 'inventory', 'ui icons', 'rpg icons', 'item icons', 'skill icons', 'hud', 'badge', 'badges'],
    defaultLiveEnabled: true,
  },
  {
    id: 'game-tileset-creator',
    agentId: 'agent-game-tileset',
    category: 'graphics',
    shortName: 'Game Tilesets',
    name: 'Game Tileset Creator',
    priceGbp: 10,
    image: '/thumbnails/iso-scene-builder.webp',
    summary: 'Grass, stone, water, walls and floor tiles.',
    description:
      'Matching game environment tiles (grass, stone, water, walls, floors) sliced to uniform dimensions with a tile atlas and Tiled-ready JSON metadata.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional palette / biome reference',
      maxMb: 10,
    },
    fields: [
      { id: 'brief', label: 'Biome & terrain types', type: 'textarea', required: true, placeholder: 'e.g. Medieval village: mossy stone cobbles, meadow grass, shallow river water, brick wall, oak floor…' },
      { id: 'projection', label: 'Tile projection', type: 'select', required: false, options: ['Top-Down Square', '2:1 Isometric Diamond'] },
      { id: 'tileSize', label: 'Tile size', type: 'select', required: false, options: ['64x64 px', '128x128 px', '256x256 px'] },
    ],
    deliverables: [
      'Uniform tile atlas PNG',
      'Individual sliced & verified tile PNGs',
      'Tiled-compatible tileset JSON metadata',
      'Packaged ZIP archive',
    ],
    keywords: ['tileset', 'tile', 'tiles', 'terrain', 'grass', 'stone', 'water', 'walls', 'floor', 'map', 'dungeon', 'isometric', 'top-down', 'tilemap'],
    defaultLiveEnabled: true,
  },
  {
    id: 'pattern-texture-factory',
    agentId: 'agent-pattern-texture',
    category: 'graphics',
    shortName: 'Patterns & Textures',
    name: 'Pattern & Texture Factory',
    priceGbp: 5,
    image: '/thumbnails/pack-pbr.webp',
    summary: 'Seamless repeating patterns and textures.',
    description:
      'Generate mathematically verified seamless repeating surface textures and patterns with matching PBR normal & roughness maps plus a 2×2 tiled check.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional surface reference photo',
      maxMb: 15,
    },
    fields: [
      { id: 'brief', label: 'Surface / pattern description', type: 'textarea', required: true, placeholder: 'e.g. Weathered medieval cobblestone pavement with moss in crevices, PBR game texture…' },
      { id: 'resolution', label: 'Output resolution', type: 'select', required: false, options: ['1024x1024 px', '2048x2048 px', '512x512 px'] },
    ],
    deliverables: [
      'Seamless tileable Albedo / Diffuse PNG',
      'Generated Normal map & Roughness map PNGs',
      '2×2 tiled seam-verification preview PNG',
      'Complete ZIP package',
    ],
    keywords: ['pattern', 'texture', 'seamless', 'tileable', 'pbr', 'normal map', 'roughness', 'material', 'fabric', 'wood', 'stone', 'wallpaper', 'repeating'],
    defaultLiveEnabled: true,
  },
  {
    id: 'thumbnail-cover-art',
    agentId: 'agent-thumbnail-cover',
    category: 'graphics',
    shortName: 'Thumbnails & Covers',
    name: 'Thumbnail & Cover Art',
    priceGbp: 10,
    image: '/thumbnails/thumbnail-maker.webp',
    summary: 'YouTube thumbnails, game covers and promotional artwork.',
    description:
      'High-impact key artwork with crisp vector typography, safe-zone framing, both titled and clean textless masters, exported for YouTube, Steam or social.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional subject image or screenshot to feature',
      maxMb: 15,
    },
    fields: [
      { id: 'headline', label: 'Title / headline text', type: 'text', required: true, placeholder: 'e.g. DUNGEON BREAKERS' },
      { id: 'brief', label: 'Scene, mood & subtitle', type: 'textarea', required: true, placeholder: 'e.g. Dramatic glowing portal behind armoured hero, bold gold title, high contrast…' },
      { id: 'format', label: 'Format / aspect ratio', type: 'select', required: false, options: ['16:9 YouTube (1280x720)', '16:9 Steam Capsule (1920x1080)', '3:4 Game Cover (1200x1600)', '1:1 Promo Square (1200x1200)'] },
    ],
    deliverables: [
      'Final composed PNG & WebP with crisp typography',
      'Clean textless background key-art PNG',
      'Safe-zone framing preview',
      'Packaged ZIP archive',
    ],
    keywords: ['thumbnail', 'youtube', 'cover', 'cover art', 'capsule', 'steam', 'banner', 'promo', 'poster', 'key art', 'promotional'],
    defaultLiveEnabled: true,
  },

  // ── Logos (1) ────────────────────────────────────────────────────────────
  {
    id: 'logo-creation-studio',
    agentId: 'agent-logo-creation',
    category: 'logos',
    shortName: 'Logo Studio',
    name: 'Logo Creation Studio',
    priceGbp: 20,
    image: '/thumbnails/image-to-vector.webp',
    summary: 'Custom logo concepts, variations and usable brand files.',
    description:
      'Brand-directed logo concepts with clean variations, vector SVG conversion, transparent PNGs, light/dark versions and a brand presentation sheet.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp,.svg',
      label: 'Optional sketch or existing logo to refine',
      maxMb: 10,
    },
    fields: [
      { id: 'brandName', label: 'Brand / studio name', type: 'text', required: true, placeholder: 'e.g. Northstar Forge' },
      { id: 'brief', label: 'Industry, vibe & colour preferences', type: 'textarea', required: true, placeholder: 'e.g. Indie game studio, bold geometric anvil + star emblem, deep navy & amber gold…' },
    ],
    deliverables: [
      'Multiple logo concepts & colour variations',
      'Clean vector SVG & high-res transparent PNGs',
      'Light-background & dark-background brand versions',
      'Brand overview sheet in one ZIP',
    ],
    keywords: ['logo', 'logos', 'brand', 'branding', 'emblem', 'mark', 'wordmark', 'icon logo', 'vector logo', 'svg logo', 'identity'],
    defaultLiveEnabled: true,
  },

  // ── Printables (3) ───────────────────────────────────────────────────────
  {
    id: 'colouring-page-factory',
    agentId: 'agent-colouring-page',
    category: 'printables',
    shortName: 'Colouring Pages',
    name: 'Colouring Page Factory',
    priceGbp: 5,
    image: '/thumbnails/line-studio.webp',
    summary: 'Printable colouring pages and collections.',
    description:
      'Generate crisp black-and-white printable colouring pages with shading removed, clean enclosed outlines, vector SVG, PNG and print-ready A4/Letter PDF.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional image to convert into line art',
      maxMb: 15,
    },
    fields: [
      { id: 'brief', label: 'Subject & scene theme', type: 'textarea', required: true, placeholder: 'e.g. Friendly dragon reading books in a cosy treehouse library, bold clean outlines…' },
      { id: 'lineStyle', label: 'Line style', type: 'select', required: false, options: ['Kids (Bold Outlines)', 'Clean Classic', 'Detailed Adult', 'Manga / Comic Ink'] },
      { id: 'paper', label: 'Paper size', type: 'select', required: false, options: ['A4 Portrait', 'US Letter Portrait', 'Square Print'] },
    ],
    deliverables: [
      'Print-ready B&W colouring page PDF (A4 / US Letter)',
      'Crisp 300-DPI-ready PNG & scalable vector SVG',
      'Full-colour reference master PNG',
      'Packaged ZIP archive',
    ],
    keywords: ['colouring', 'coloring', 'colouring page', 'coloring book', 'line art', 'printable', 'kids', 'outlines', 'kdp', 'pdf'],
    defaultLiveEnabled: true,
  },
  {
    id: 'sticker-sheet-factory',
    agentId: 'agent-sticker-sheet',
    category: 'printables',
    shortName: 'Sticker Sheets',
    name: 'Sticker Sheet Factory',
    priceGbp: 5,
    image: '/thumbnails/alpha-cutout.webp',
    summary: 'Printable and digital sticker collections.',
    description:
      'Themed die-cut sticker sets with clean white vinyl borders, individual transparent digital stickers and a ready-to-print A4 kiss-cut sticker sheet PDF.',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional artwork to turn into die-cut stickers',
      maxMb: 15,
    },
    fields: [
      { id: 'brief', label: 'Sticker theme & subjects', type: 'textarea', required: true, placeholder: 'e.g. Cute space cats: astronaut cat, UFO saucer, crescent moon, planet, rocket, star…' },
      { id: 'count', label: 'Sticker count', type: 'select', required: false, options: ['6 stickers', '9 stickers', '12 stickers'] },
      { id: 'border', label: 'Die-cut border', type: 'select', required: false, options: ['Classic White Vinyl', 'Thick Bold Border', 'Thin Kiss-Cut'] },
    ],
    deliverables: [
      'Individual die-cut transparent PNG stickers',
      'Printable A4 kiss-cut sticker sheet PNG & PDF',
      'Cut-margin manifest JSON',
      'Packaged ZIP archive',
    ],
    keywords: ['sticker', 'stickers', 'sticker sheet', 'die-cut', 'die cut', 'kiss-cut', 'vinyl', 'planner', 'decals', 'cricut'],
    defaultLiveEnabled: true,
  },
  {
    id: 'worksheet-activity-factory',
    agentId: 'agent-worksheet-activity',
    category: 'printables',
    shortName: 'Worksheets & Puzzles',
    name: 'Worksheet & Activity Factory',
    priceGbp: 5,
    image: '/thumbnails/asset-report.webp',
    summary: 'Mazes, puzzles and children’s activity sheets.',
    description:
      'Algorithmically verified solvable mazes, word searches, counting and matching sheets formatted cleanly for print with matching answer keys (PDF, PNG & SVG).',
    eta: '1–24 hr',
    requiresFile: false,
    fileUpload: {
      required: false,
      accept: '.png,.jpg,.jpeg,.webp',
      label: 'Optional logo or mascot for sheet header',
      maxMb: 10,
    },
    fields: [
      { id: 'brief', label: 'Theme, vocabulary & age group', type: 'textarea', required: true, placeholder: 'e.g. Space adventure for ages 6-8; words: ROCKET, PLANET, COMET, ORBIT, STAR, MOON…' },
      { id: 'activityType', label: 'Activity set', type: 'select', required: false, options: ['Mixed Activity Pack (Maze + Word Search + Matching)', 'Solvable Maze Pack', 'Themed Word Search Pack', 'Tracing & Counting Pack'] },
      { id: 'paper', label: 'Paper size', type: 'select', required: false, options: ['A4 Portrait', 'US Letter Portrait'] },
    ],
    deliverables: [
      'Print-ready A4 / US Letter activity sheets PDF',
      'Matching verified Answer Key PDF',
      'Individual crisp PNG & SVG pages',
      'Packaged ZIP archive',
    ],
    keywords: ['worksheet', 'worksheets', 'activity', 'maze', 'mazes', 'puzzle', 'puzzles', 'word search', 'children', 'kids', 'classroom', 'teacher', 'printable', 'tracing'],
    defaultLiveEnabled: true,
  },
];

/** Exact 1-to-1 product lookup. */
export const SHOP_PRODUCT_BY_ID = Object.fromEntries(SHOP_PRODUCTS.map((p) => [p.id, p]));

/** Exact 1-to-1 productId -> agentId routing table. Never falls back to another agent. */
export const PRODUCT_TO_AGENT = Object.fromEntries(SHOP_PRODUCTS.map((p) => [p.id, p.agentId]));

export function getShopProduct(productId) {
  return SHOP_PRODUCT_BY_ID[String(productId || '')] || null;
}

export function getShopProductsByCategory(categoryId) {
  return SHOP_PRODUCTS.filter((p) => p.category === categoryId);
}

/**
 * Deterministic catalogue matcher used as offline/fast fallback and post-check for the AI product finder.
 * Always recommends an existing catalogue product (never invents products or unavailable services).
 */
const FINDER_STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'want', 'need', 'can', 'you', 'make', 'create', 'get', 'have', 'into', 'your', 'our', 'about', 'book', 'please', 'help']);

export function matchShopProduct(query) {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return { matched: false, product: null, alternatives: [], reason: 'Describe what you want to create and I will match it to an AssetBench shop product.' };

  const tokens = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !FINDER_STOP.has(w));
  const scored = SHOP_PRODUCTS.map((p) => {
    let score = 0;
    const hayWords = new Set(`${p.name} ${p.shortName} ${p.summary} ${p.description} ${p.category}`.toLowerCase().split(/[^a-z0-9]+/));
    for (const kw of p.keywords) {
      if (kw.includes(' ')) {
        if (q.includes(kw)) score += 9;
      } else if (tokens.includes(kw)) {
        score += 6;
      }
    }
    for (const t of tokens) {
      if (hayWords.has(t)) score += 2;
    }
    return { product: p, score };
  }).sort((a, b) => b.score - a.score);

  const best = scored[0];
  if (!best || best.score < 4) {
    return {
      matched: false,
      product: null,
      alternatives: [],
      reason: 'No exact catalogue match for that request yet. Browse our 3D, Graphics, Logos and Printables categories above.',
    };
  }

  const alts = scored.slice(1, 3).filter((x) => x.score >= Math.max(4, best.score * 0.45)).map((x) => x.product);
  return {
    matched: true,
    product: best.product,
    alternatives: alts,
    reason: `${best.product.name} (£${best.product.priceGbp}) — ${best.product.summary}`,
  };
}
