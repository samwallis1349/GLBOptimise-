/**
 * What the Vault shows. The premium libraries are made in-house: there are no user
 * uploads, so their rights are ours to licence. Libraries with a `source` are
 * someone else's free art (Kenney's CC0 packs, vaultKenney.js), shown as Free and credited.
 *
 * Images live in public/vault/<id>.webp (1400px preview) and <id>-sm.webp (560px grid).
 * `angle` is the camera's elevation in degrees: 0 = front/side-on, 26.6 = 2:1
 * pixel isometric, 30 = true isometric, 90 = top-down.
 */

import { KENNEY_ASSETS, KENNEY_PACKS } from './vaultKenney.js';

export const PACKS = [
  {
    // 21 Nov (user: "put those in unrigged models"): static, game-ready GLB models - the Vault's un-rigged tab.
    id: 'models-3d',
    name: '3D Models',
    blurb: 'Static, game-ready GLB models - weapons, shields, furniture, drones and a robot. No rig, free to download.',
    cover: ['runic-battle-axe', 'golden-rococo-chaise', 'futuristic-drone'],
    tone: '#5b9dff',
  },
  {
    id: 'drone-port',
    name: 'Sci-Fi Drone Port',
    blurb: 'Hangars, cargo ships and an island base for a sci-fi builder or port sim.',
    cover: ['drone-hangar', 'cargo-ship', 'island-map'],
    tone: '#ef4444',
  },
  {
    id: 'greenfolk',
    name: 'Greenfolk Garden',
    blurb: 'Market stalls, potted plants, coins and glowing growth VFX for a cosy farm game.',
    cover: ['plant-stall', 'basil-pot', 'garden-coin'],
    tone: '#a3e635',
  },
  {
    id: 'terrain',
    name: 'Terrain & Tiles',
    blurb: 'Top-down ground pieces to path and dress a map.',
    cover: ['four-way-meadow-clearing-tile', 'building-small-stone-watchtower-with', 'terrain-path-texture-sheet'], // 16 Nov review: livelier than the grey stones alone
    tone: '#a78bfa',
  },
  {
    id: 'maps',
    name: 'Maps & Worlds',
    blurb: 'Whole islands, towns and levels, ready to build a game on.',
    cover: ['map-a-small-tropical-island', 'island-map', 'island-plots'],
    tone: '#38bdf8',
  },
  {
    id: 'wasteland',
    name: 'Wasteland Outpost',
    blurb: 'Desert ruins, dead trees, scrap fences and survivors for a post-apocalyptic survival or strategy game.',
    cover: [],
    tone: '#f59e0b',
  },
  {
    id: 'colouring-pages',
    name: 'Colouring Pages',
    blurb: 'Free print-ready colouring page packs — Master Coloured copy + PNG, JPG, SVG & WebP.',
    cover: ['gamer-santa-hover-sleigh', 'gamer-santa-power-coin'],
    tone: '#fbbf24',
  },
  {
    // 17 Nov: 3D characters made by the Vault Artist's Character Factory. One £2.50 payment link will sell them
    // all once private storage exists; until then their sheets say coming soon, honestly.
    id: 'characters',
    name: '3D Characters',
    blurb: 'Rigged, animated game-ready characters with every clip, textures and import guides.',
    cover: ['brass-knight'],
    tone: '#e8a33d',
  },
  ...KENNEY_PACKS, // free CC0 libraries by Kenney (vaultKenney.js)
];

/** A Vault model listing: `model` is its animated GLB under /vault/models/ (played on the item page). */
export const isModel = (a) => Boolean(a.model);

/**
 * Vault categories. Every asset has a `cat` and a `sub` from here. Merch has its
 * own section (MERCH below), so its category links there instead of filtering.
 */
export const CATEGORIES = [
  {
    id: 'graphics', name: 'Graphics', blurb: '2D sprites, at a set camera angle',
    subs: [
      { id: 'buildings', name: 'Buildings', blurb: 'hangars, shops, houses, towers' },
      { id: 'props', name: 'Props', blurb: 'stalls, pots, crates, furniture' },
      { id: 'vehicles', name: 'Vehicles', blurb: 'ships, drones, carts' },
      { id: 'characters', name: 'Characters & creatures', blurb: 'NPCs, enemies, pets' },
      { id: 'nature', name: 'Nature', blurb: 'trees, rocks, plants, crops' },
      { id: 'scenes', name: 'Scenes', blurb: 'a finished vignette, such as a building with its surroundings' },
      { id: 'colouring-pages', name: 'Colouring pages', blurb: 'print-ready black-and-white colouring pages' },
    ],
  },
  {
    id: 'maps', name: 'Maps & Tiles', blurb: 'things you build a level from',
    subs: [
      { id: 'maps', name: 'Maps', blurb: 'whole islands, towns, levels' },
      { id: 'tilesets', name: 'Tilesets', blurb: 'ground, paths, water edges, walls' },
      { id: 'decals', name: 'Decals', blurb: 'puddles, footprints, worn ground, scatter' },
      { id: 'plots', name: 'Build plots & layouts', blurb: 'empty plots and grids, ready to fill' },
    ],
  },
  {
    id: 'models', name: 'Models', blurb: '3D files, GLB/FBX',
    subs: [
      { id: 'static', name: 'Models', blurb: 'textured 3D models, not game-ready' }, // 30 Nov 2026 (user: "just models for those, they're not game ready")
      { id: 'game-ready', name: 'Game-ready models', blurb: 'low-poly, textured' },
      { id: 'rigged', name: 'Rigged & animated', blurb: 'characters with skeletons and animations' },
      { id: 'kitbash', name: 'Kitbash parts', blurb: 'modular pieces to combine' },
    ],
  },
  {
    id: 'ui', name: 'UI & Effects', blurb: 'things for the game screen and its moments',
    subs: [
      { id: 'icons', name: 'Icons', blurb: 'coins, items, resources, status' },
      { id: 'sprites', name: 'Sprite sheets', blurb: 'frame-by-frame animations' },
      { id: 'vfx', name: 'VFX & particles', blurb: 'bursts, dust, sparks, glows' },
      { id: 'ui-kits', name: 'UI kits', blurb: 'buttons, frames, bars, badges' },
    ],
  },
  {
    id: 'merch', name: 'Merch', blurb: 'our art on physical products', section: 'vlt-merch',
    subs: [
      { id: 'tees', name: 'T-shirts' },
      { id: 'hoodies', name: 'Hoodies' },
      { id: 'mugs', name: 'Mugs' },
      { id: 'prints', name: 'Art prints & posters' },
      { id: 'stickers', name: 'Sticker sheets' },
      { id: 'totes', name: 'Tote bags' },
      { id: 'phone-cases', name: 'Phone cases' },
      { id: 'caps', name: 'Caps' },
    ],
  },
];

/** "Buildings", "VFX & particles"… for an asset. */
export const typeLabel = (a) => CATEGORIES.find((c) => c.id === a.cat)?.subs.find((s) => s.id === a.sub)?.name ?? '';

export const ASSETS = [
  {
    id: 'gamer-santa-hover-sleigh',
    name: 'Gamer Santa — Hover-Sleigh Arcade Rush',
    pack: 'colouring-pages',
    cat: 'graphics',
    sub: 'colouring-pages',
    angle: 0,
    price: 0,
    master: '/vault/gamer-santa-hover-sleigh-master.webp',
    downloadZip: '/vault/colouring/gamer-santa-hover-sleigh-pack.zip',
    formats: ['Master Coloured', 'PNG', 'JPG', 'SVG', 'WebP'],
    tagline: 'Gamer Santa surfing a neon hover-sleigh through a pixel arcade city — includes Master Coloured copy + PNG, JPG, SVG & WebP.',
  },
  {
    id: 'gamer-santa-power-coin',
    name: 'Gamer Santa — Power Coin Dash',
    pack: 'colouring-pages',
    cat: 'graphics',
    sub: 'colouring-pages',
    angle: 0,
    price: 0,
    master: '/vault/gamer-santa-power-coin-master.webp',
    downloadZip: '/vault/colouring/gamer-santa-power-coin-pack.zip',
    formats: ['Master Coloured', 'PNG', 'JPG', 'SVG', 'WebP'],
    tagline: 'Gamer Santa leaping across pixel blocks for a giant power coin — includes Master Coloured copy + PNG, JPG, SVG & WebP.',
  },
  // 21 Nov (user: "re-list the runestone guardian"): the re-rigged version from the Vault Artist's Character Factory -
  // 10 clips on a 24-bone humanoid rig (was 2 clips, Walk and Run). Weapon Bake keeps the old model as runestone-guardian-classic.glb.
  { id: 'runestone-guardian', name: 'Runestone Guardian', pack: 'characters', cat: 'models', sub: 'rigged', angle: 30, style: 'painted', genre: 'fantasy', model: '/vault/models/runestone-guardian.glb', price: 3, tagline: 'A towering moss-green stone guardian with glowing runes - rigged, mobile-optimised, with 10 game animations.', tags: ['fantasy', 'character', 'guardian', 'golem', 'animated', 'runestone', 'stylised', 'rigged', 'pbr', 'glb', 'fbx', 'game asset', 'mobile-ready', 'unity', 'unreal', 'godot'], clips: ['Idle', 'Walk', 'Run', 'Attack', 'Jump', 'Death', 'HitReaction', 'SpecialAbility', 'Victory', 'Talking'], specs: { triangles: 13997, bones: 24, height: '1.70 m tall' } },
  // 🧊 Un-rigged models (21 Nov): Meshy exports made game-ready (scripts/vault-models/optimise-static.mjs: <= 60 k
  // triangles, WebP textures, Meshopt), rendered with scripts/vault-artist/char-render.mjs. Free GLB downloads.
  {
    id: 'santas-workshop-blueprint', name: 'Santa’s Workshop Blueprint', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'holiday',
    model: '/vault/models/santas-workshop-blueprint.glb', price: 0,
    tagline: 'A detailed festive workshop scene with Santa building toys from a blueprint.',
    tags: ['santa', 'workshop', 'christmas', 'holiday', 'static', 'game-ready', 'scene'],
    views: ['santas-workshop-blueprint-front', 'santas-workshop-blueprint-side', 'santas-workshop-blueprint-back', 'santas-workshop-blueprint-three-quarter'],
    specs: {
      triangles: 49992, textures: 'PBR textures (WebP, up to 2048 px)', formats: 'GLB (Meshopt compressed)',
      licenceTerms: 'Free to download; use is subject to the source asset licence.',
    },
  },
  { id: 'runic-battle-axe', name: 'Runic Battle Axe', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'fantasy', model: '/vault/models/runic-battle-axe.glb', price: 0, tagline: 'A dark iron battle axe etched with runes, on a leather-bound haft.', tags: ['weapon', 'axe', 'battle axe', 'runic', 'fantasy', 'medieval', 'melee'], views: ['runic-battle-axe-front', 'runic-battle-axe-side', 'runic-battle-axe-back', 'runic-battle-axe-three-quarter'], specs: { triangles: 2920, textures: '2048 px PBR (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'ornate-handaxe', name: 'Ornate Handaxe', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'fantasy', model: '/vault/models/ornate-handaxe.glb', price: 0, tagline: 'A one-handed axe with a worn steel head and a long wooden handle.', tags: ['weapon', 'axe', 'handaxe', 'fantasy', 'medieval', 'melee', 'tool'], views: ['ornate-handaxe-front', 'ornate-handaxe-side', 'ornate-handaxe-back', 'ornate-handaxe-three-quarter'], specs: { triangles: 39998, textures: 'PBR, up to 2048 px (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'gilded-guardian-shield', name: 'Gilded Guardian Shield', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'fantasy', model: '/vault/models/gilded-guardian-shield.glb', price: 0, tagline: 'A black kite shield with gilded filigree and a raised cross.', tags: ['shield', 'armour', 'kite shield', 'gilded', 'fantasy', 'medieval', 'knight'], views: ['gilded-guardian-shield-front', 'gilded-guardian-shield-side', 'gilded-guardian-shield-back', 'gilded-guardian-shield-three-quarter'], specs: { triangles: 39999, textures: '2048 px PBR (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'golden-rococo-chaise', name: 'Golden Rococo Chaise', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', model: '/vault/models/golden-rococo-chaise.glb', price: 0, tagline: 'A white buttoned chaise longue on a carved gold rococo frame.', tags: ['furniture', 'chaise', 'sofa', 'rococo', 'baroque', 'interior', 'prop'], views: ['golden-rococo-chaise-front', 'golden-rococo-chaise-side', 'golden-rococo-chaise-back', 'golden-rococo-chaise-three-quarter'], specs: { triangles: 60000, textures: '2048 px PBR (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'obsidian-baroque-settee', name: 'Obsidian Baroque Settee', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', model: '/vault/models/obsidian-baroque-settee.glb', price: 0, tagline: 'A black tufted leather settee on a dark carved baroque frame.', tags: ['furniture', 'settee', 'sofa', 'baroque', 'gothic', 'interior', 'prop'], views: ['obsidian-baroque-settee-front', 'obsidian-baroque-settee-side', 'obsidian-baroque-settee-back', 'obsidian-baroque-settee-three-quarter'], specs: { triangles: 59999, textures: '2048 px PBR (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'futuristic-drone', name: 'Futuristic Drone', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'sci-fi', model: '/vault/models/futuristic-drone.glb', price: 0, tagline: 'A sleek black quad drone with blue lighting and a slim camera pod.', tags: ['drone', 'vehicle', 'sci-fi', 'futuristic', 'quadcopter', 'robot', 'prop'], views: ['futuristic-drone-front', 'futuristic-drone-side', 'futuristic-drone-back', 'futuristic-drone-three-quarter'], specs: { triangles: 60000, textures: 'PBR, up to 2048 px (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'dual-payload-quadcopter', name: 'Dual Payload Quadcopter', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'sci-fi', model: '/vault/models/dual-payload-quadcopter.glb', price: 0, tagline: 'An open-frame quadcopter with twin antennas and two green payload pods.', tags: ['drone', 'quadcopter', 'vehicle', 'sci-fi', 'military', 'payload', 'prop'], views: ['dual-payload-quadcopter-front', 'dual-payload-quadcopter-side', 'dual-payload-quadcopter-back', 'dual-payload-quadcopter-three-quarter'], specs: { triangles: 59992, textures: '2048 px PBR (WebP)', formats: 'GLB (Meshopt compressed)' } },
  { id: 'robot-character', name: 'Robot Character', pack: 'models-3d', cat: 'models', sub: 'game-ready', angle: 30, style: 'painted', genre: 'sci-fi', model: '/vault/models/robot-character.glb', price: 0, tagline: 'A friendly white-and-orange robot with a screen face, ready for you to rig.', tags: ['robot', 'character', 'sci-fi', 'cute', 'mascot', 'static', 'low-poly'], views: ['robot-character-front', 'robot-character-side', 'robot-character-back', 'robot-character-three-quarter'], specs: { triangles: 3140, textures: '2048 px PBR (WebP)', formats: 'GLB (Meshopt compressed)' } },
  // 3D characters (the Vault Artist's Character Factory): model = /vault/models/<file>, played animated on its page.
  {
    id: 'benchbot-mascot', name: 'BenchBot — AssetBench Robot', pack: 'characters', cat: 'models', sub: 'rigged', angle: 30, style: 'painted', genre: 'sci-fi',
    model: '/vault/models/benchbot-viewer.glb?v=4',
    price: 0,
    tagline: 'Our signature Neon Bot studio robot — 33.7k tris, 47 bones, 25 animations including Samba Dance.',
    badges: ['Game-Ready', '33.7k Tris', 'Free Showcase'],
    hook: 'AssetBench’s own rigged & animated Neon Bot studio robot — 33,730 triangles, 1 draw call, 47 humanoid bones, and 25 ready-to-play clips (Samba Dance, Idle, Walk, Run, Tactical Move, Jump, Combat, Victory & Poses).',
    description: 'BenchBot is AssetBench’s official rigged and animated 3D mascot, game-ready at 33,730 triangles (6.17 MB universal GLB with crisp 1024 px PBR maps) and 25 embedded animation clips on a 47-bone humanoid skeleton. Drop straight into Three.js, Unity, Unreal Engine, Godot, or Model → Isometric Sprites.',
    clips: ['Samba Dance', 'Idle', 'Walk', 'Run', 'Tactical Walk', 'Tactical Run', 'Jump', '360 Power Spin Jump', 'Melee Attack', 'Hit Reaction', 'Special Ability', 'Air Squat', 'Fast Stair Climb', 'Rope Hang Idle', 'Rope Swing Land', 'Rope Backflip', 'Open Door', 'Agree', 'Head Shake', 'Victory', 'Death', 'Pose Rest', 'Pose Fist', 'Pose PenGrip', 'Pose Point'],
    tags: ['benchbot', 'neon-bot', 'robot', 'mascot', 'character', 'rigged', 'animated', 'samba-dance', 'sci-fi', 'game-ready', 'glb'],
    specs: { triangles: 33730, bones: 47, height: '1.90 m tall', textures: '1024 px PBR (PNG Normal/MR + JPEG Albedo)', formats: 'GLB (Universal Game-Ready · 6.17 MB)' },
  },
  {
    id: 'brass-knight', name: 'Brass Knight', pack: 'characters', cat: 'models', sub: 'rigged', angle: 30, style: 'painted', genre: 'fantasy',
    model: '/vault/models/brass-knight.glb',
    price: 0,
    tagline: 'A clockwork knight, ready to walk into your game.',
    badges: ['Commercial Use', 'Royalty-Free', 'Instant Download'],
    hook: 'A stout clockwork knight in polished brass armour, teal cloak and friendly glowing blue eyes — fully rigged on a 24-bone humanoid skeleton with 10 game-ready animations and 1024 px PBR textures that drop straight into your engine.',
    description: 'A stout clockwork knight in polished brass armour, a teal cloak and friendly glowing blue eyes, with a round shield and short sword. Rigged and animated: every clip (Idle, Walk, Run, Attack, Jump, Death, Hit Reaction, Special Ability, Victory, Talking) ships on one humanoid skeleton with PBR textures and import guides for Unity, Unreal, Godot and Blender. Suits fantasy or steampunk settings.',
    features: [
      'Drop-in Character_Ready.glb with all 10 clips embedded on one 24-bone humanoid rig (Idle plays first)',
      'Separate motion-only GLB & FBX animation files plus rigged (Character_Rigged) and static (Character_Static) meshes',
      'Mobile-ready game geometry (17,463 triangles · Meshopt compressed · 1.68 MB) in a single contiguous skinned mesh (1 draw call)',
      'Full 1024 × 1024 px PBR texture set (Base Colour, Normal, Metallic, Roughness) both embedded and unpacked as PNGs',
      'Real-world metric scale (1.80 m tall, +Y up, centred at 0, 0, 0 with feet planted on the ground plane)',
      'Illustrated README.pdf, machine-readable Specifications.json and step-by-step Unity, Unreal, Godot & Blender import guides',
    ],
    useCases: [
      { title: 'Player Hero or Companion', note: 'Ideal lead character or automaton ally for action RPGs, dungeon crawlers and cosy adventure games.' },
      { title: 'Clockwork Guardian / Boss / NPC', note: 'Drop into steampunk cities, arcane vaults, clocktowers or fantasy castles as a sentinel or boss encounter.' },
      { title: 'Isometric & 3D Tactics Unit', note: 'Reads cleanly from a 25–30° isometric camera as well as third-person and over-the-shoulder 3D views.' },
      { title: 'Rapid Prototyping & Dialogue Cutscenes', note: 'Ships with movement, combat and expressive clips (including a 13s Talking loop and 9s Victory fanfare).' },
    ],
    mediaGallery: [],
    clips: ['Idle', 'Walk', 'Run', 'Attack', 'Jump', 'Death', 'HitReaction', 'SpecialAbility', 'Victory', 'Talking'],
    clipGroups: {
      movement: [
        { id: 'Idle', label: 'Idle', duration: '4.00 s', loop: true, note: 'Breathing & alert combat stance' },
        { id: 'Walk', label: 'Walk', duration: '0.97 s', loop: true, note: 'Steady armoured march cycle' },
        { id: 'Run', label: 'Run', duration: '0.80 s', loop: true, note: 'Full-speed forward charge cycle' },
        { id: 'Jump', label: 'Jump', duration: '2.03 s', loop: false, note: 'Take-off, mid-air tuck & landing' },
      ],
      combat: [
        { id: 'Attack', label: 'Attack', duration: '2.80 s', loop: false, note: 'Forward sword slash & shield recovery' },
        { id: 'SpecialAbility', label: 'Special Ability', duration: '1.07 s', loop: false, note: 'Clockwork surge / arcane power cast' },
        { id: 'HitReaction', label: 'Hit Reaction', duration: '1.50 s', loop: false, note: 'Impact stagger & poise recovery' },
        { id: 'Death', label: 'Death', duration: '2.97 s', loop: false, note: 'Final collapse & power-down' },
      ],
      expressive: [
        { id: 'Victory', label: 'Victory', duration: '9.00 s', loop: false, note: 'Celebratory arms-raised fanfare' },
        { id: 'Talking', label: 'Talking', duration: '13.00 s', loop: true, note: 'Conversational gestures for NPC dialogue' },
      ],
    },
    specs: {
      triangles: 30898,
      vertices: 46341,
      polygons: '29,999 triangles · 29,947 vertices (1 contiguous skinned mesh, 1 draw call)',
      uvMapping: 'Yes — single non-overlapping 0–1 UV set (TEXCOORD_0), 100% unwrapped',
      height: '1.80 m tall (1.78 × 1.80 × 0.90 m · +Y up · origin at feet)',
      scaleUnits: 'Metres (1 unit = 1 m) · 1.78 m (W) × 1.80 m (H) × 0.90 m (D) · +Y up · origin (0, 0, 0) at feet',
      textures: '4 × 1024 × 1024 px PBR PNGs (Base Colour, Normal, Metallic, Roughness)',
      bones: 24,
      humanoid: true,
      rigDetails: '24-bone humanoid skeleton · A-pose rest (56.1° arm angle) · 8/8 humanoid limb groups · 100% weighted vertices',
      animationsSpec: '10 skeletal clips (4 Movement: Idle, Walk, Run, Jump · 4 Combat: Attack, Special Ability, Hit Reaction, Death · 2 Expressive: Victory, Talking)',
      formats: 'GLB, FBX, PNG',
      fileFormatsSpec: 'GLB (glTF 2.0 binary), FBX (binary), PNG (1024 px PBR maps & renders), PDF / MD / JSON / TXT (docs)',
      compatibility: 'Unity (Humanoid & glTFast), Unreal Engine 5, Godot 4, Blender 3.6+, Three.js / WebGL',
      licence: 'Commercial Use · Royalty-Free (unlimited projects, no attribution required)',
      licenceTerms: 'Commercial & non-commercial use in unlimited games, apps, films & renders · Royalty-free forever · No attribution required (no redistribution as raw asset)',
      priceSpec: '£2.50 GBP (one-off payment · instant download · free updates)',
    },
    views: [],
    downloadPackage: [
      {
        category: 'Model files',
        folder: '01_3D_Models/ & 02_Animations/',
        items: [
          'Character_Ready.glb — Drop-in character with all 10 animations embedded (Idle first, 6.1 MB)',
          'Character_Animated.glb & .fbx — Full rigged character with all 10 clips',
          'Character_Rigged.glb & Character.fbx — Skinned 24-bone humanoid mesh in A-pose rest',
          'Character_Static.glb — Unrigged static mesh baked in rest pose',
          '02_Animations/*.glb & *.fbx — All 10 clips as individual motion-only files',
        ],
      },
      {
        category: 'Texture maps',
        folder: '03_Textures/',
        items: [
          'BaseColour.png — 1024 × 1024 px sRGB albedo map (polished brass & teal cloth)',
          'Normal.png — 1024 × 1024 px tangent-space normal map',
          'Metallic.png — 1024 × 1024 px linear metalness map',
          'Roughness.png — 1024 × 1024 px linear roughness map',
        ],
      },
      {
        category: 'Documentation / import guides',
        folder: '05_Documentation/',
        items: [
          'Import_Instructions.md — Step-by-step setup for Unity Humanoid, Unreal Engine 5, Godot 4, Blender & Three.js',
          'Model_Specifications.md & Specifications.json — Verified geometry, UV, bone & animation telemetry',
          'Animation_List.md — Complete clip table with filenames, durations & formats',
          'Licence.txt — Commercial royalty-free licence certificate',
        ],
      },
      {
        category: 'README',
        folder: '05_Documentation/ & 04_Product_Artwork/',
        items: [
          'README.pdf — Illustrated A4 manual with renders, specs table, import steps & quality check report',
          'README.txt — Plain-text quick-start manifest and complete file tree',
          '04_Product_Artwork/ — Main promotional render, 4 orthographic turnarounds & clip preview strips',
        ],
      },
    ],
    includes: [
      { name: 'Model files', note: 'Character_Ready.glb, rigged, animated & static GLB/FBX + 10 clip files' },
      { name: 'Texture maps', note: '1024 × 1024 px PBR PNGs: Base Colour, Normal, Metallic, Roughness' },
      { name: 'Documentation / import guides', note: 'Unity, Unreal, Godot & Blender import guides + Specifications.json & Licence.txt' },
      { name: 'README', note: 'Illustrated README.pdf handbook, README.txt manifest & promotional artwork' },
    ],
    tags: [
      'brass-knight',
      'clockwork-knight',
      'steampunk-character',
      'fantasy-warrior',
      'rigged-3d-character',
      'humanoid-rig',
      'animated-glb',
      'fbx-character',
      'low-poly-pbr',
      'isometric-rpg',
      'unity-humanoid',
      'godot-ready',
    ],
    checklist: [
      { label: 'Hero image uploaded', detail: '1400 px promotional render + 4 orthographic views', done: true },
      { label: 'Turntable GIF added', detail: '20-frame 360° loop GIF + live interactive WebGL turntable', done: true },
      { label: 'Animation preview ready', detail: '10 embedded clips + 8 action pose cards + 6-frame strips', done: true },
      { label: 'Specs table complete', detail: '10/10 verified geometry, UV, PBR, rig & scale rows', done: true },
      { label: 'Price confirmed', detail: '£2.50 GBP one-off commercial licence', done: true },
      { label: 'Tags added', detail: '12 relevant search & discovery keywords', done: true },
      { label: 'Mobile preview checked', detail: 'Responsive layout & touch 3D viewer verified at 390×844', done: true },
    ],
  },
  { id: 'prop-create-a-collection-of', name: 'Farm Asset Collection', pack: 'terrain', cat: 'graphics', sub: 'props', angle: 30, style: 'cartoon', genre: 'farm' },
  { id: 'building-small-city-centre', name: 'Small City Centre', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'modern' },
  { id: 'sheet-small-city-centre', name: 'Small City Centre Sprite Sheet', pack: 'terrain', cat: 'ui', sub: 'sprites', angle: 30, style: 'cartoon', genre: 'modern' },
  { id: 'fx-gold-dust', name: 'Gold Dust FX', pack: 'drone-port', cat: 'ui', sub: 'vfx', angle: 26.6, style: 'painted', genre: 'sci-fi' },
  { id: 'coastal-sci-fi-settlement-with-new-hangar', name: 'Coastal Sci-Fi Settlement with New Hangar', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'futuristic-drone-concept-collection', name: 'Futuristic Drone Concept Collection', pack: 'drone-port', cat: 'graphics', sub: 'vehicles', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'futuristic-island-headquarters-campus', name: 'Futuristic Island Headquarters Campus', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'futuristic-island-research-complex', name: 'Futuristic Island Research Complex', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'futuristic-isometric-colony-plaza', name: 'Futuristic Isometric Colony Plaza', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'futuristic-isometric-command-hub', name: 'Futuristic Isometric Command Hub', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'futuristic-marketplace-drone-hub', name: 'Futuristic Marketplace Drone Hub', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-cyberpunk-garden-plaza', name: 'Isometric Cyberpunk Garden Plaza', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-cyberpunk-tech-campus-plaza', name: 'Isometric Cyberpunk Tech Campus Plaza', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-futuristic-island-base', name: 'Isometric Futuristic Island Base', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-industrial-entrance-sprite-sheet', name: 'Isometric Industrial Entrance Sprite Sheet', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-sci-fi-lighting-asset-sheet', name: 'Isometric Sci-Fi Lighting Asset Sheet', pack: 'drone-port', cat: 'graphics', sub: 'props', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-sci-fi-operations-headquarters', name: 'Isometric Sci-Fi Operations Headquarters', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'isometric-seagull-sprite-sheet', name: 'Isometric Seagull Sprite Sheet', pack: 'drone-port', cat: 'ui', sub: 'sprites', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'sci-fi-habitat-modular-asset-sheet', name: 'Sci‑Fi Habitat Modular Asset Sheet', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'sci-fi' },
  { id: 'botanical-asset-reference-sheet', name: 'Botanical Asset Reference Sheet', pack: 'greenfolk', cat: 'graphics', sub: 'nature', angle: 0, style: 'painted', genre: 'farm' },
  { id: 'emerald-leaf-energy-sprite-sheet', name: 'Emerald Leaf Energy Sprite Sheet', pack: 'greenfolk', cat: 'ui', sub: 'sprites', angle: 0, style: 'painted', genre: 'farm' },
  { id: 'greenfolk-camp-scenery-asset-sheet', name: 'Greenfolk Camp Scenery Asset Sheet', pack: 'greenfolk', cat: 'graphics', sub: 'props', angle: 0, style: 'painted', genre: 'farm' },
  { id: 'cracked-earth-garden-footpath', name: 'Cracked Earth Garden Footpath', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 30, style: 'painted' },
  { id: 'four-seasonal-isometric-terrain-tiles', name: 'Four Seasonal Isometric Terrain Tiles', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 30, style: 'painted' },
  { id: 'four-way-meadow-clearing-tile', name: 'Four-Way Meadow Clearing Tile', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 30, style: 'painted' },
  { id: 'garden-terrain-decal-sprite-sheet', name: 'Garden Terrain Decal Sprite Sheet', pack: 'terrain', cat: 'maps', sub: 'decals', angle: 90, style: 'painted' },
  { id: 'grass-dirt-and-gravel-terrain-tile-atlas', name: 'Grass, Dirt and Gravel Terrain Tile Atlas', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 90, style: 'painted' },
  { id: 'hand-painted-grass-and-gravel-terrain-edges', name: 'Hand-Painted Grass and Gravel Terrain Edges', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 90, style: 'painted' },
  { id: 'hand-painted-terrain-decal-atlas', name: 'Hand-Painted Terrain Decal Atlas', pack: 'terrain', cat: 'maps', sub: 'decals', angle: 30, style: 'painted', genre: 'farm' },
  { id: 'terrain-path-texture-sheet', name: 'Terrain Path Texture Sheet', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 90, style: 'painted' },
  { id: 'wet-ground-decals-sprite-sheet', name: 'Wet Ground Decals Sprite Sheet', pack: 'terrain', cat: 'maps', sub: 'decals', angle: 30, style: 'painted' },
  { id: 'worn-paths-and-footprints-texture-sheet', name: 'Worn Paths and Footprints Texture Sheet', pack: 'terrain', cat: 'maps', sub: 'decals', angle: 30, style: 'painted' },
  { id: 'desert-dead-tree-sprite-collection', name: 'Desert Dead Tree Sprite Collection', pack: 'wasteland', cat: 'graphics', sub: 'nature', angle: 0, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'desert-oasis-game-environment-concepts', name: 'Desert Oasis Game Environment Concepts', pack: 'wasteland', cat: 'graphics', sub: 'scenes', angle: 30, style: 'painted' },
  { id: 'desert-ruins-asset-portfolio', name: 'Desert Ruins Asset Portfolio', pack: 'wasteland', cat: 'graphics', sub: 'props', angle: 0, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'isolated-desert-ruins-asset-set', name: 'Isolated Desert Ruins Asset Set', pack: 'wasteland', cat: 'graphics', sub: 'props', angle: 30, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'isometric-rocky-desert-path-tile', name: 'Isometric Rocky Desert Path Tile', pack: 'wasteland', cat: 'maps', sub: 'tilesets', angle: 30, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'post-apocalyptic-fence-asset-sheet', name: 'Post-Apocalyptic Fence Asset Sheet', pack: 'wasteland', cat: 'graphics', sub: 'props', angle: 0, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'post-apocalyptic-strategy-map-asset-sheet', name: 'Post-Apocalyptic Strategy Map Asset Sheet', pack: 'wasteland', cat: 'ui', sub: 'icons', angle: 0, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'post-apocalyptic-survivor-character-sheet', name: 'Post-Apocalyptic Survivor Character Sheet', pack: 'wasteland', cat: 'graphics', sub: 'characters', angle: 90, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'rustic-survival-settlement-props', name: 'Rustic Survival Settlement Props', pack: 'wasteland', cat: 'graphics', sub: 'props', angle: 0, style: 'painted', genre: 'post-apocalyptic' },
  { id: 'building-small-stone-watchtower-with', name: 'Stone Watchtower with Lantern', pack: 'terrain', cat: 'graphics', sub: 'buildings', angle: 30, style: 'painted', genre: 'farm' },
  { id: 'map-a-small-tropical-island', name: 'Tropical Island Harbour Town', pack: 'maps', cat: 'maps', sub: 'maps', angle: 30, style: 'painted', genre: 'farm' },
  { id: 'drone-hangar', name: 'Drone Maintenance Hangar', pack: 'drone-port', cat: 'graphics', sub: 'buildings', angle: 30 },
  { id: 'cliff-hangar', name: 'Cliffside Hangar Scene', pack: 'drone-port', cat: 'graphics', sub: 'scenes', angle: 30 },
  { id: 'cargo-ship', name: 'Cargo Ship with Drone Pad', pack: 'drone-port', cat: 'graphics', sub: 'vehicles', angle: 26.6 },
  { id: 'cargo-ship-sea', name: 'Cargo Drone Ship at Sea', pack: 'drone-port', cat: 'graphics', sub: 'scenes', angle: 26.6 },
  { id: 'island-map', name: 'Island Base Map', pack: 'drone-port', cat: 'maps', sub: 'maps', angle: 26.6 },
  { id: 'island-plots', name: 'Island Build Plots', pack: 'drone-port', cat: 'maps', sub: 'plots', angle: 30 },
  { id: 'plant-stall', name: 'Plant Sales Stall', pack: 'greenfolk', cat: 'graphics', sub: 'props', angle: 25 },
  { id: 'market-stall', name: 'Plants & Orders Market', pack: 'greenfolk', cat: 'graphics', sub: 'buildings', angle: 25 },
  { id: 'basil-pot', name: 'Potted Basil', pack: 'greenfolk', cat: 'graphics', sub: 'props', angle: 25 },
  { id: 'seed-tray', name: 'Seedling Tray', pack: 'greenfolk', cat: 'graphics', sub: 'props', angle: 30 },
  { id: 'garden-coin', name: 'Greenfolk Coin', pack: 'greenfolk', cat: 'ui', sub: 'icons', angle: 0 },
  { id: 'sprout-fx', name: 'Sprouting Seed FX', pack: 'greenfolk', cat: 'ui', sub: 'vfx', angle: 0 },
  { id: 'ready-indicator', name: 'Ready Indicator', pack: 'greenfolk', cat: 'ui', sub: 'icons', angle: 0 },
  { id: 'icon-sheet', name: 'Growth Icon Sheet', pack: 'greenfolk', cat: 'ui', sub: 'sprites', angle: 0 },
  { id: 'dust-burst', name: 'Dust Burst FX', pack: 'greenfolk', cat: 'ui', sub: 'vfx', angle: 0 },
  { id: 'stone-tiles', name: 'Cracked Stone Path Tiles', pack: 'terrain', cat: 'maps', sub: 'tilesets', angle: 90 },
  ...KENNEY_ASSETS,
];

/** Angle filters. The 25-30° band is where most isometric game art sits. */
export const ANGLES = [
  { id: 'all', label: 'All angles', test: () => true },
  { id: 'iso', label: '25–30° isometric', test: (a) => a >= 25 && a <= 30 },
  { id: '25', label: '25°', test: (a) => a === 25 },
  { id: '26.6', label: '26.6° (2:1)', test: (a) => a === 26.6 },
  { id: '30', label: '30°', test: (a) => a === 30 },
  { id: 'front', label: 'Front 0°', test: (a) => a === 0 },
  { id: 'top', label: 'Top-down 90°', test: (a) => a === 90 },
];

export const angleLabel = (a) => (a === 0 ? 'Front 0°' : a === 90 ? 'Top-down 90°' : a === 26.6 ? '26.6° · 2:1' : `${a}°`);

export const MERCH = [
  { id: 'poster-isometric-sci-fi-operations-headquarters', name: 'Poster Isometric Sci Fi Operations Headquarters', kind: 'Art print', art: 'isometric-sci-fi-operations-headquarters', mockup: 'merch/poster-isometric-sci-fi-operations-headquarters' },
  { id: 'tee-vec-brass-vanguard', name: 'Clockwork Vanguard Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-brass-vanguard', shirt: '#111c31', mockup: 'merch/tee-vec-brass-vanguard', vectorSvg: '/vault/tee-vectors/tee-vec-brass-vanguard.svg' },
  { id: 'tee-vec-drone-corps', name: 'Orbital Drone Corps Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-drone-corps', shirt: '#0b0b0d', mockup: 'merch/tee-vec-drone-corps', vectorSvg: '/vault/tee-vectors/tee-vec-drone-corps.svg' },
  { id: 'tee-vec-greenfolk-guild', name: 'Greenfolk Guild Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-greenfolk-guild', shirt: '#1f3a2b', mockup: 'merch/tee-vec-greenfolk-guild', vectorSvg: '/vault/tee-vectors/tee-vec-greenfolk-guild.svg' },
  { id: 'tee-vec-wasteland-nomad', name: 'Wasteland Outpost 99 Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-wasteland-nomad', shirt: '#e9dcc3', mockup: 'merch/tee-vec-wasteland-nomad', vectorSvg: '/vault/tee-vectors/tee-vec-wasteland-nomad.svg' },
  { id: 'tee-vec-iso-architect', name: '26.6° Iso Architect Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-iso-architect', shirt: '#111c31', mockup: 'merch/tee-vec-iso-architect', vectorSvg: '/vault/tee-vectors/tee-vec-iso-architect.svg' },
  { id: 'tee-vec-poly-alchemist', name: 'Low-Poly Alchemist Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-poly-alchemist', shirt: '#0b0b0d', mockup: 'merch/tee-vec-poly-alchemist', vectorSvg: '/vault/tee-vectors/tee-vec-poly-alchemist.svg' },
  { id: 'tee-vec-cyber-ronin', name: 'Cybernetic Ronin Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-cyber-ronin', shirt: '#0b0b0d', mockup: 'merch/tee-vec-cyber-ronin', vectorSvg: '/vault/tee-vectors/tee-vec-cyber-ronin.svg' },
  { id: 'tee-vec-abyssal-kraken', name: 'Abyssal Cartography Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-abyssal-kraken', shirt: '#1d3b8b', mockup: 'merch/tee-vec-abyssal-kraken', vectorSvg: '/vault/tee-vectors/tee-vec-abyssal-kraken.svg' },
  { id: 'tee-vec-arcade-overdrive', name: 'Arcade Overdrive \'86 Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-arcade-overdrive', shirt: '#0b0b0d', mockup: 'merch/tee-vec-arcade-overdrive', vectorSvg: '/vault/tee-vectors/tee-vec-arcade-overdrive.svg' },
  { id: 'tee-vec-sovereign-vault', name: 'The Sovereign Vault Tee', kind: 'T-shirt · Vector SVG', art: 'tee-vec-sovereign-vault', shirt: '#111c31', mockup: 'merch/tee-vec-sovereign-vault', vectorSvg: '/vault/tee-vectors/tee-vec-sovereign-vault.svg' },
  { id: 'tee-hangar', name: 'Drone Hangar Tee', kind: 'T-shirt', art: 'drone-hangar', shirt: '#111c31' },
  { id: 'tee-coin', name: 'Greenfolk Coin Tee', kind: 'T-shirt', art: 'garden-coin', shirt: '#cbd5e1' },
  { id: 'poster-island', name: 'Island Base Poster', kind: 'Art print', art: 'island-map' },
  { id: 'stickers-growth', name: 'Growth Icon Stickers', kind: 'Sticker sheet', art: 'icon-sheet' },
];

