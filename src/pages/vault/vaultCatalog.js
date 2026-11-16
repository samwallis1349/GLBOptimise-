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
  ...KENNEY_PACKS, // free CC0 libraries by Kenney (vaultKenney.js)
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
      { id: 'decals', name: 'Decals', blurb: 'puddles, footprints, worn ground, scatter' },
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
  { id: 'prop-create-a-collection-of', name: 'Farm Asset Collection', pack: 'terrain', cat: 'graphics', sub: 'props', angle: 30, style: 'cartoon', genre: 'farm' },
  { id: 'icon-gold-coin-with-emerald', name: 'Gold Coin with Emerald Leaf', pack: 'terrain', cat: 'ui', sub: 'icons', angle: 0, style: 'painted', genre: 'farm' },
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
  { id: 'tee-hangar', name: 'Drone Hangar Tee', kind: 'T-shirt', art: 'drone-hangar', shirt: '#111c31' },
  { id: 'tee-coin', name: 'Greenfolk Coin Tee', kind: 'T-shirt', art: 'garden-coin', shirt: '#cbd5e1' },
  { id: 'poster-island', name: 'Island Base Poster', kind: 'Art print', art: 'island-map' },
  { id: 'stickers-growth', name: 'Growth Icon Stickers', kind: 'Sticker sheet', art: 'icon-sheet' },
];

