import { getToolById } from './tools.js';

/**
 * Individual tool licences sold on their own for £4.99 once (unlimited downloads on that tool forever).
 * A tool's key unlocks that tool permanently in the browser, on up to TOOL_DEVICE_LIMIT devices
 * (e.g. phone + computer), via services/LicenseService.js.
 * Full Access (£7.99/month) and Lifetime (£39.99 once) unlock every tool plus the Cloud API and extensions.
 *
 * 💳 Every tool is sold through the one Stripe "Asset Bench Single Tool" product: /checkout?plan=tool&tool=<id>
 * (worker/stripe.js) makes a key for just that tool. TOOL_PRODUCTS below is kept for a tool that ever
 * needs its own product.
 */

export const TOOL_PRICE_LABEL = '£4.99'; // £4.99 once (unlimited on that tool); Stripe price price_1Ulp8eDI4yFTZUk4KtnsEe7W (lookup: single_tool_499)

/** Individual tool licences have no download cap (null = unlimited). Matches STRIPE_PLANS.tool in worker/stripe.js. */
export const TOOL_DOWNLOADS_LIMIT = null;

/** Devices one tool key can be used on. Must match STRIPE_PLANS.tool.limit in worker/stripe.js. */
export const TOOL_DEVICE_LIMIT = 2;

export const TOOL_PRODUCTS = {
  'app-icon-generator': { productId: null, checkoutUrl: null },
  'xcassets-generator': { productId: null, checkoutUrl: null },
  'alpha-cutout': { productId: null, checkoutUrl: null },
  'line-studio': { productId: null, checkoutUrl: null },
  'iso-scene-builder': { productId: null, checkoutUrl: null },
  'optimise-glb': { productId: null, checkoutUrl: null },
  'asset-pipeline': { productId: null, checkoutUrl: null },
  'reduce-polys': { productId: null, checkoutUrl: null },
  'compress-textures': { productId: null, checkoutUrl: null },
  'ktx2-texture-encoder': { productId: null, checkoutUrl: null },
  'generate-lods': { productId: null, checkoutUrl: null },
  'strip-animations': { productId: null, checkoutUrl: null },
  'animation-optimiser': { productId: null, checkoutUrl: null },
  'pack-pbr': { productId: null, checkoutUrl: null },
  'texture-resizer': { productId: null, checkoutUrl: null },
  'convert-files': { productId: null, checkoutUrl: null },
  'glb-builder': { productId: null, checkoutUrl: null },
  'motion-forge': { productId: null, checkoutUrl: null },
  'model-splitter': { productId: null, checkoutUrl: null },
  'inspect-glb': { productId: null, checkoutUrl: null },
  'mobile-ready-checker': { productId: null, checkoutUrl: null },
  'asset-compare': { productId: null, checkoutUrl: null },
  'asset-report': { productId: null, checkoutUrl: null },
  'rig-inspector': { productId: null, checkoutUrl: null },
  'animation-inspector': { productId: null, checkoutUrl: null },
  'thumbnail-maker': { productId: null, checkoutUrl: null },
  'character-workshop': { productId: null, checkoutUrl: null },
  'model-to-iso-sprites': { productId: null, checkoutUrl: null },
  'palm-bake': { productId: null, checkoutUrl: null },
  'texture-rewrapper': { productId: null, checkoutUrl: null },
  'merch-studio': { productId: null, checkoutUrl: null }, // free (21 Nov)
  'character-factory': { productId: null, checkoutUrl: null }, // free (25 Dec 2026)
  retopolab: { productId: null, checkoutUrl: null }, // free (4 Dec 2026)
  'fbx-retarget-animation': { productId: null, checkoutUrl: null },
  'character-equipment-animator': { productId: null, checkoutUrl: null },
  rigforge: { productId: null, checkoutUrl: null },
  'small-physics-engine': { productId: null, checkoutUrl: null },
  'ai-game-ready-optimiser': { productId: null, checkoutUrl: null },
};

export const SINGLE_TOOL_PRODUCT_ID = 'tool'; // licence API product_id (worker/stripe.js)
export const SINGLE_TOOL_CHECKOUT_URL = '/checkout?plan=tool';

/** The tool's single-tool product, or the universal single-tool listing. */
export function toolProduct(toolId) {
  if (getToolById(toolId)?.free) return null; // free tools have nothing to sell
  const specific = TOOL_PRODUCTS[toolId];
  if ((specific?.productId || specific?.variantId) && specific?.checkoutUrl) {
    return specific;
  }
  if (SINGLE_TOOL_PRODUCT_ID && SINGLE_TOOL_CHECKOUT_URL) {
    return {
      productId: SINGLE_TOOL_PRODUCT_ID,
      checkoutUrl: `${SINGLE_TOOL_CHECKOUT_URL}&tool=${encodeURIComponent(toolId)}`,
    };
  }
  return null;
}
