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

export const ASSETS = [
  { id: 'drone-hangar', name: 'Drone Maintenance Hangar', pack: 'drone-port', type: 'Building', angle: 30 },
  { id: 'cliff-hangar', name: 'Cliffside Hangar Scene', pack: 'drone-port', type: 'Scene', angle: 30 },
  { id: 'cargo-ship', name: 'Cargo Ship with Drone Pad', pack: 'drone-port', type: 'Vehicle', angle: 26.6 },
  { id: 'cargo-ship-sea', name: 'Cargo Drone Ship at Sea', pack: 'drone-port', type: 'Scene', angle: 26.6 },
  { id: 'island-map', name: 'Island Base Map', pack: 'drone-port', type: 'Map', angle: 26.6 },
  { id: 'island-plots', name: 'Island Build Plots', pack: 'drone-port', type: 'Map', angle: 30 },
  { id: 'plant-stall', name: 'Plant Sales Stall', pack: 'greenfolk', type: 'Prop', angle: 25 },
  { id: 'market-stall', name: 'Plants & Orders Market', pack: 'greenfolk', type: 'Building', angle: 25 },
  { id: 'basil-pot', name: 'Potted Basil', pack: 'greenfolk', type: 'Prop', angle: 25 },
  { id: 'seed-tray', name: 'Seedling Tray', pack: 'greenfolk', type: 'Prop', angle: 30 },
  { id: 'garden-coin', name: 'Greenfolk Coin', pack: 'greenfolk', type: 'UI icon', angle: 0 },
  { id: 'sprout-fx', name: 'Sprouting Seed FX', pack: 'greenfolk', type: 'VFX', angle: 0 },
  { id: 'ready-indicator', name: 'Ready Indicator', pack: 'greenfolk', type: 'UI icon', angle: 0 },
  { id: 'icon-sheet', name: 'Growth Icon Sheet', pack: 'greenfolk', type: 'Sprite sheet', angle: 0 },
  { id: 'dust-burst', name: 'Dust Burst FX', pack: 'greenfolk', type: 'VFX', angle: 0 },
  { id: 'stone-tiles', name: 'Cracked Stone Path Tiles', pack: 'terrain', type: 'Tiles', angle: 90 },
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
