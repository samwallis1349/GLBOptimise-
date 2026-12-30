/**
 * The packs sold on /free-assets (30 Dec 2026; prices agreed by the owner). The one place their prices live: the pages,
 * /buy and the checkout (worker/basketCheckout.js) all read these. Each needs its ZIP at packs/<id>.zip in the PACKS
 * bucket before it's listed here. What's inside each one: src/pages/assets/paidPacks.json (scripts/library/build-bundles.mjs).
 */
export const LIBRARY_PACKS = [
  { id: 'furniture-3d-pack', name: 'Furniture 3D Pack', price: 5, tagline: 'Beds, cabinets, sofas, chairs, tables and desks, converted to GLB and ready to use.' },
  { id: 'props-and-tools-3d-pack', name: 'Props and Tools 3D Pack', price: 5, tagline: 'Household props, tools, barrels, plants, food and weapons, converted to GLB and ready to use.' },
  { id: 'decor-and-lighting-3d-pack', name: 'Decor and Lighting 3D Pack', price: 3, tagline: 'Vases, statues, brassware, mirrors, chandeliers and lamps, converted to GLB and ready to use.' },
  { id: 'medieval-isometric-pack', name: 'Medieval Isometric Pack', price: 3, tagline: 'Castles, towers, houses, ruins, dungeon pieces and trees, drawn at an isometric angle.' },
  { id: '2d-characters-pack', name: '2D Characters Pack', price: 3, tagline: 'Animated heroes, zombies, birds, soldiers and tanks for 2D games.' },
  { id: 'space-shooter-kit', name: 'Space Shooter Kit', price: 3, tagline: 'Ships, enemies, lasers and space scenes for 2D shooters.' },
  { id: 'game-icons-pack', name: 'Game Icons Pack', price: 3, tagline: 'Weapons, potions, sweets, skills and menu art for inventories and menus.' },
  { id: '2d-effects-mega-pack', name: '2D Effects Mega Pack', price: 5, tagline: 'Explosions, magic, fire, smoke, hits and particles for 2D games.' },
  { id: '2d-backgrounds-pack', name: '2D Backgrounds Pack', price: 3, tagline: 'Scenes, scrolling landscape layers and level tiles.' },
  { id: 'cinematic-vfx-flipbooks', name: 'Cinematic VFX Flipbooks', price: 5, tagline: 'Rendered fire, smoke and explosion sheets by Unity, as EXR, TGA and PNG.' },
  { id: 'game-sound-effects-pack', name: 'Game Sound Effects Pack', price: 3, tagline: 'Explosions, hits, sci-fi, retro and other game sounds.' },
];
export const getLibraryPack = (id) => LIBRARY_PACKS.find((p) => p.id === id) ?? null;
