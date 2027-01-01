/** Character Factory packs. The page shows these and the server charges them. */
export const FACTORY_PACKS = {
  starter: { name: 'Starter', pence: 300, price: '£3', gets: ['1 character made by AI', 'Rigged, with idle, walk and run', 'GLB download'] },
  game_ready: { name: 'Game Ready', pence: 1200, price: '£12', upgradePence: 900, upgradePrice: '£9', gets: ['Everything in Starter', '8 animations', 'GLB and FBX', 'Pixel and isometric sprites, GIFs, ZIP'] },
};
/** A single object from the Standard Model tab: model and textures, no rig. */
export const FACTORY_MODEL = { name: 'Standard model', pence: 300, price: '£3' };
export const FACTORY_STYLES = ['Stylised 3D', 'Realistic', 'Cartoon', 'Low-poly', 'Fantasy', 'Sci-fi'];
export const FACTORY_CATEGORIES = ['Prop', 'Weapon', 'Furniture', 'Vehicle', 'Building', 'Nature'];
