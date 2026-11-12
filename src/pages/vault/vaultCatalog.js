/**
 * What the Vault shows. Everything here is made in-house: there are no user
 * uploads, so every asset's rights are ours to licence.
 *
 * Images live in public/vault/<id>.webp (1400px preview) and <id>-sm.webp (560px grid).
 * `angle` is the camera's elevation in degrees: 0 = front/side-on, 26.6 = 2:1
 * pixel isometric, 30 = true isometric, 90 = top-down.
 */

export const PACKS = [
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
    cover: ['stone-tiles'],
    tone: '#a78bfa',
  },
];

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
    ],
  },
  {
    id: 'maps', name: 'Maps & Tiles', blurb: 'things you build a level from',
    subs: [
      { id: 'maps', name: 'Maps', blurb: 'whole islands, towns, levels' },
      { id: 'tilesets', name: 'Tilesets', blurb: 'ground, paths, water edges, walls' },
      { id: 'plots', name: 'Build plots & layouts', blurb: 'empty plots and grids, ready to fill' },
    ],
  },
  {
    id: 'models', name: 'Models', blurb: '3D files, GLB/FBX',
    subs: [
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
      { id: 'prints', name: 'Art prints & posters' },
      { id: 'stickers', name: 'Sticker sheets' },
    ],
  },
];

/** "Buildings", "VFX & particles"… for an asset. */
export const typeLabel = (a) => CATEGORIES.find((c) => c.id === a.cat)?.subs.find((s) => s.id === a.sub)?.name ?? '';

export const ASSETS = [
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
  { id: 'tee-hangar', name: 'Drone Hangar Tee', kind: 'T-shirt', art: 'drone-hangar', shirt: '#111c31' },
  { id: 'tee-coin', name: 'Greenfolk Coin Tee', kind: 'T-shirt', art: 'garden-coin', shirt: '#cbd5e1' },
  { id: 'poster-island', name: 'Island Base Poster', kind: 'Art print', art: 'island-map' },
  { id: 'stickers-growth', name: 'Growth Icon Stickers', kind: 'Sticker sheet', art: 'icon-sheet' },
];

/** The AI card's models. Free ones first; paid ones need All Access. */
export const AI_MODELS = [
  { id: 'flux', label: 'Flux', tier: 'free' },
  { id: 'dola', label: 'Dola', tier: 'free' },
  { id: 'chatgpt', label: 'ChatGPT (GPT Image)', tier: 'paid' },
  { id: 'astra', label: 'Astra', tier: 'paid' },
];

export const AI_PROMPTS = [
  { label: 'Sci-fi hangar', text: 'Isometric sci-fi drone hangar, 30° camera, white and amber panels, transparent background, game-ready sprite' },
  { label: 'Market stall', text: 'Cosy farm market stall with potted plants, 2:1 pixel isometric (26.6°), soft daylight, transparent background' },
  { label: 'Coin icon', text: 'Gold game coin with an emerald leaf emblem, front view, glossy, UI icon, transparent background' },
  { label: 'Stone tiles', text: 'Top-down cracked stone path tiles, 12 variations on a grid, even lighting, seamless edges' },
  { label: 'Growth VFX', text: 'Glowing green sprouting seed effect, 6-frame sprite sheet, front view, transparent background' },
];
