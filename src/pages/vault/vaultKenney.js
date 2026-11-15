/**
 * Kenney's free CC0 game art (kenney.nl), sorted into four Vault libraries (15 Nov 2026).
 * Built by scripts/kenney/build-vault.mjs from the 15 packs extracted to Desktop/GAMEASSETS/Kenney:
 * each sheet gathers one kind of sprite from a pack (count = sprites on it), and each pack's own sample picture
 * is its "sample" scene. Kenney's art is public domain (CC0): free for anyone, so the Vault shows it as
 * Free and credits Kenney instead of claiming it as Asset Bench's own.
 */

export const KENNEY = { by: 'Kenney', licence: 'CC0 public domain', url: 'https://kenney.nl/assets' };

export const KENNEY_PACKS = [
  { id: 'kenney-city', name: 'Iso City Starter', blurb: 'Landscape, city and road tiles, modular buildings, cars and service vehicles at a 2:1 isometric angle.', cover: ['kenney-city-sample', 'kenney-vehicles-civilian', 'kenney-buildings-kit'], tone: '#22d3ee', source: KENNEY },
  { id: 'kenney-mini', name: 'Iso Miniatures', blurb: 'Blocks, bases, a farm, a library and a prototype kit with an animated character.', cover: ['kenney-farm-sample', 'kenney-library-bookcases', 'kenney-prototype-human-run'], tone: '#fb923c', source: KENNEY },
  { id: 'kenney-sketch', name: 'Sketch Town & Desert', blurb: 'Soft hand-drawn-look towns, castles and a desert village, tile by tile.', cover: ['kenney-sketch-town-sample', 'kenney-sketch-town-castle', 'kenney-sketch-desert-buildings'], tone: '#f472b6', source: KENNEY },
  { id: 'kenney-td', name: 'Tower Defence Kit', blurb: 'Stackable towers in three colours, paths, water, trees and crystals.', cover: ['kenney-td-sample', 'kenney-td-towers-grey', 'kenney-td-details'], tone: '#4ade80', source: KENNEY },
];

export const KENNEY_ASSETS = [
  { id: 'kenney-landscape-sample', name: 'Landscape sample map', pack: 'kenney-city', cat: 'maps', sub: 'maps', angle: 26.6, style: 'flat', genre: 'modern' },
  { id: 'kenney-landscape-tiles', name: 'Landscape tiles: grass, cliffs, rivers & water', pack: 'kenney-city', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'modern', count: 128 },
  { id: 'kenney-city-sample', name: 'City sample map', pack: 'kenney-city', cat: 'maps', sub: 'maps', angle: 26.6, style: 'flat', genre: 'modern' },
  { id: 'kenney-city-tiles', name: 'City tiles: roads, plazas & pavements', pack: 'kenney-city', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'modern', count: 128 },
  { id: 'kenney-city-details', name: 'City details: railings, barriers & a tree', pack: 'kenney-city', cat: 'graphics', sub: 'props', angle: 26.6, style: 'flat', genre: 'modern', count: 11 },
  { id: 'kenney-buildings-sample', name: 'Buildings sample scene', pack: 'kenney-city', cat: 'graphics', sub: 'scenes', angle: 26.6, style: 'flat', genre: 'modern' },
  { id: 'kenney-buildings-kit', name: 'Modular buildings: floors, roofs & shopfronts', pack: 'kenney-city', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'flat', genre: 'modern', count: 129 },
  { id: 'kenney-vehicles-civilian', name: 'Civilian cars, pick-ups & trucks in 5 colours', pack: 'kenney-city', cat: 'graphics', sub: 'vehicles', angle: 26.6, style: 'flat', genre: 'modern', count: 30 },
  { id: 'kenney-vehicles-service', name: 'Police, ambulance, taxi & bin lorry: 8 directions', pack: 'kenney-city', cat: 'ui', sub: 'sprites', angle: 26.6, style: 'flat', genre: 'modern', count: 32 },
  { id: 'kenney-roads-roads', name: 'Roads, crossroads, bridges & car parks', pack: 'kenney-city', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'modern', count: 38 },
  { id: 'kenney-roads-coast', name: 'Coast, beaches & rivers', pack: 'kenney-city', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'modern', count: 38 },
  { id: 'kenney-roads-land', name: 'Grass, hills & trees', pack: 'kenney-city', cat: 'graphics', sub: 'nature', angle: 26.6, style: 'flat', genre: 'modern', count: 20 },
  { id: 'kenney-roads-waterfalls', name: 'Waterfalls, river slopes & high bridges', pack: 'kenney-city', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'modern', count: 42 },
  { id: 'kenney-blocks-sample', name: 'Blocks sample scene', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes', angle: 26.6, style: 'flat', genre: 'fantasy' },
  { id: 'kenney-blocks-voxel', name: 'Voxel blocks', pack: 'kenney-mini', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'fantasy', count: 55 },
  { id: 'kenney-blocks-platformer', name: 'Platformer blocks', pack: 'kenney-mini', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'fantasy', count: 48 },
  { id: 'kenney-blocks-abstract', name: 'Abstract blocks', pack: 'kenney-mini', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'fantasy', count: 32 },
  { id: 'kenney-bases-sample', name: 'Miniature bases sample', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes', angle: 26.6, style: 'flat', genre: 'fantasy' },
  { id: 'kenney-bases-round', name: 'Round bases: grass, dirt, stone, snow & wood', pack: 'kenney-mini', cat: 'maps', sub: 'plots', angle: 26.6, style: 'flat', genre: 'fantasy', count: 20 },
  { id: 'kenney-bases-square', name: 'Square bases: grass, dirt, stone, snow & wood', pack: 'kenney-mini', cat: 'maps', sub: 'plots', angle: 26.6, style: 'flat', genre: 'fantasy', count: 20 },
  { id: 'kenney-farm-sample', name: 'Miniature farm sample', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes', angle: 26.6, style: 'flat', genre: 'fantasy' },
  { id: 'kenney-farm-barn', name: 'Barn kit: wooden walls, roofs & ladders', pack: 'kenney-mini', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'flat', genre: 'fantasy', count: 42 },
  { id: 'kenney-farm-crops', name: 'Crops, hay, sacks & fences', pack: 'kenney-mini', cat: 'graphics', sub: 'props', angle: 26.6, style: 'flat', genre: 'fantasy', count: 15 },
  { id: 'kenney-library-sample', name: 'Miniature library sample', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes', angle: 26.6, style: 'flat', genre: 'fantasy' },
  { id: 'kenney-library-bookcases', name: 'Bookcases & library walls', pack: 'kenney-mini', cat: 'graphics', sub: 'props', angle: 26.6, style: 'flat', genre: 'fantasy', count: 18 },
  { id: 'kenney-library-furniture', name: 'Library tables, candles, carpets & display cases', pack: 'kenney-mini', cat: 'graphics', sub: 'props', angle: 26.6, style: 'flat', genre: 'fantasy', count: 18 },
  { id: 'kenney-prototype-sample', name: 'Prototype sample level', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes', angle: 26.6, style: 'flat', genre: 'fantasy' },
  { id: 'kenney-prototype-blocks', name: 'Prototype blocks, stairs, slopes & doorways', pack: 'kenney-mini', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'fantasy', count: 60 },
  { id: 'kenney-prototype-human-run', name: 'Prototype character run cycle: 8 directions × 10 frames', pack: 'kenney-mini', cat: 'ui', sub: 'sprites', angle: 26.6, style: 'flat', genre: 'fantasy', count: 80 },
  { id: 'kenney-prototype-human-pickup', name: 'Prototype character pick-up cycle: 8 directions × 10 frames', pack: 'kenney-mini', cat: 'ui', sub: 'sprites', angle: 26.6, style: 'flat', genre: 'fantasy', count: 80 },
  { id: 'kenney-sketch-town-sample', name: 'Sketch Town sample map', pack: 'kenney-sketch', cat: 'maps', sub: 'maps', angle: 26.6, style: 'sketch', genre: 'fantasy' },
  { id: 'kenney-sketch-town-buildings', name: 'Sketch Town: buildings & roofs', pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 39 },
  { id: 'kenney-sketch-town-castle', name: 'Sketch Town: castle walls, towers & gates', pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 13 },
  { id: 'kenney-sketch-town-ground', name: 'Sketch Town: ground, paths, rivers & cliffs', pack: 'kenney-sketch', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 30 },
  { id: 'kenney-sketch-town-props', name: 'Sketch Town: trees, rocks, walls & props', pack: 'kenney-sketch', cat: 'graphics', sub: 'props', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 5 },
  { id: 'kenney-sketch-expansion-sample', name: 'Sketch Town Expansion sample map', pack: 'kenney-sketch', cat: 'maps', sub: 'maps', angle: 26.6, style: 'sketch', genre: 'fantasy' },
  { id: 'kenney-sketch-expansion-buildings', name: 'Sketch Town Expansion: buildings & roofs', pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 22 },
  { id: 'kenney-sketch-expansion-castle', name: 'Sketch Town Expansion: castle walls, towers & gates', pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 12 },
  { id: 'kenney-sketch-expansion-ground', name: 'Sketch Town Expansion: ground, paths, rivers & cliffs', pack: 'kenney-sketch', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 14 },
  { id: 'kenney-sketch-expansion-props', name: 'Sketch Town Expansion: trees, rocks, walls & props', pack: 'kenney-sketch', cat: 'graphics', sub: 'props', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 11 },
  { id: 'kenney-sketch-desert-sample', name: 'Sketch Desert sample map', pack: 'kenney-sketch', cat: 'maps', sub: 'maps', angle: 26.6, style: 'sketch', genre: 'fantasy' },
  { id: 'kenney-sketch-desert-buildings', name: 'Sketch Desert: buildings & roofs', pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 17 },
  { id: 'kenney-sketch-desert-ground', name: 'Sketch Desert: ground, paths, rivers & cliffs', pack: 'kenney-sketch', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 30 },
  { id: 'kenney-sketch-desert-props', name: 'Sketch Desert: trees, rocks, walls & props', pack: 'kenney-sketch', cat: 'graphics', sub: 'props', angle: 26.6, style: 'sketch', genre: 'fantasy', count: 14 },
  { id: 'kenney-td-sample', name: 'Tower defence sample map', pack: 'kenney-td', cat: 'maps', sub: 'maps', angle: 26.6, style: 'flat', genre: 'fantasy' },
  { id: 'kenney-td-towers-grey', name: 'Tower parts (grey): bases, walls, tops & turrets', pack: 'kenney-td', cat: 'models', sub: 'kitbash', angle: 26.6, style: 'flat', genre: 'fantasy', count: 55 },
  { id: 'kenney-td-towers-brown', name: 'Tower parts (brown): bases, walls, tops & turrets', pack: 'kenney-td', cat: 'models', sub: 'kitbash', angle: 26.6, style: 'flat', genre: 'fantasy', count: 55 },
  { id: 'kenney-td-towers-red', name: 'Tower parts (red): bases, walls, tops & turrets', pack: 'kenney-td', cat: 'models', sub: 'kitbash', angle: 26.6, style: 'flat', genre: 'fantasy', count: 55 },
  { id: 'kenney-td-landscape', name: 'Tower defence ground: grass, dirt paths & water', pack: 'kenney-td', cat: 'maps', sub: 'tilesets', angle: 26.6, style: 'flat', genre: 'fantasy', count: 40 },
  { id: 'kenney-td-details', name: 'Trees, rocks & crystals', pack: 'kenney-td', cat: 'graphics', sub: 'nature', angle: 26.6, style: 'flat', genre: 'fantasy', count: 24 },
];
