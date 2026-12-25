/**
 * 🖼 AI Image Packs (13 Dec 2026, user: "i want to sell each individually through a basket auto download on payment").
 *
 * Each pack is one ZIP of curated AI-generated images, sold through the Shop basket (worker/basketCheckout.js).
 * Prices are read on the server from this list, never from the browser. After Stripe confirms payment, the
 * thank-you page gets a signed 24-hour link to the ZIP in the private R2 bucket assetbench-packs, stored at
 * packs/<id>.zip (the same bucket and link signing as the £3 character packs in worker/packs.js).
 *
 * To upload or replace a pack ZIP (from the project folder):
 *   npx wrangler r2 object put assetbench-packs/packs/<id>.zip --file "<path to zip>" --remote
 * A pack is only sold once its ZIP is in the bucket; until then the thank-you page asks the buyer to reply to
 * their receipt. Change a price here (priceGbp), then deploy.
 */

export const IMAGE_PACK_PREFIX = 'ai-images-';

// £5.00 per pack (13 Dec 2026). Matches the Stripe product "AI Image Pack" (prod_Vnsz3e2W0cQm3A,
// price_1UmHDGDI4yFTZUk4lzSWSHGq). Checkout charges this amount per pack and shows each pack's own name.
export const IMAGE_PACK_PRICE_GBP = 5.0;
export const STRIPE_IMAGE_PACK = { product: 'prod_Vnsz3e2W0cQm3A', price: 'price_1UmHDGDI4yFTZUk4lzSWSHGq' };

export const IMAGE_PACKS = [
  {
    id: 'ai-images-fantasy-landscapes',
    name: 'Fantasy & Landscapes',
    count: 64,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-fantasy-landscapes.webp',
    tagline: 'Heroes, dragons, castles and epic vistas.',
    themes: ['Heroes', 'Dragons', 'Castles', 'Epic landscapes'],
  },
  {
    id: 'ai-images-scifi-robots',
    name: 'Sci-Fi & Robots',
    count: 48,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-scifi-robots.webp',
    tagline: 'Robots, mechs, satellites and deep space.',
    themes: ['Robots', 'Mechs', 'Satellites', 'Deep space'],
  },
  {
    id: 'ai-images-cute-creatures',
    name: 'Cute Characters & Creatures',
    count: 25,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-cute-creatures.webp',
    tagline: 'Cats, foxes, mammoths and friendly mascots.',
    themes: ['Cats', 'Foxes', 'Mammoths', 'Mascots'],
  },
  {
    id: 'ai-images-miniature-worlds',
    name: 'Miniature Worlds & Dioramas',
    count: 35,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-miniature-worlds.webp',
    tagline: 'Floating islands, tiny towns and isometric scenes.',
    themes: ['Floating islands', 'Tiny towns', 'Isometric scenes'],
  },
  {
    id: 'ai-images-neon-retro',
    name: 'Neon, Retro & City',
    count: 36,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-neon-retro.webp',
    tagline: 'Synthwave sunsets, neon streets and city nights.',
    themes: ['Synthwave', 'Neon streets', 'Retro sunsets', 'Cities'],
  },
  {
    id: 'ai-images-crystals-props',
    name: 'Objects, Crystals & Props',
    count: 102,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-crystals-props.webp',
    tagline: 'Glowing crystals, treasure, gadgets and game props.',
    themes: ['Crystals', 'Treasure', 'Gadgets', 'Game props'],
  },
  {
    id: 'ai-images-portraits',
    name: 'Portraits & People',
    count: 21,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-portraits.webp',
    tagline: 'Stylised characters, busts and faces.',
    themes: ['Characters', 'Busts', 'Stylised faces'],
  },
  {
    id: 'ai-images-workshops-interiors',
    name: 'Workshops & Interiors',
    count: 22,
    priceGbp: IMAGE_PACK_PRICE_GBP,
    cover: '/shop/image-packs/ai-images-workshops-interiors.webp',
    tagline: 'Workbenches, studios and cosy rooms.',
    themes: ['Workbenches', 'Studios', 'Cosy rooms'],
  },
];

export function getImagePack(id) {
  return IMAGE_PACKS.find((p) => p.id === id) || null;
}

export const imagePackPriceLabel = (p) => `£${Number(p.priceGbp).toFixed(2)}`;

export function imagePackDescription(p) {
  return `${p.count} hand-checked AI-generated images: ${p.themes.join(', ').toLowerCase()}. PNG files, mostly 1280×720 (16:9). Commercial use allowed; no reselling the images as they are.`;
}

export const IMAGE_PACK_PREVIEW_COUNT = 20;

export function imagePackPreviews(p) {
  const n = Math.min(IMAGE_PACK_PREVIEW_COUNT, Number(p?.count) || IMAGE_PACK_PREVIEW_COUNT);
  return Array.from({ length: n }, (_, i) => `/shop/image-packs/previews/${p.id}/${String(i + 1).padStart(2, '0')}.webp`);
}
