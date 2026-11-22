import { ColorSwatch, DesignAsset, PodProvider, ProductId, ProductSpec } from '../types';

export const ASSETBENCH_BRAND_LOGO =
  './assets/aistudio/asset-bench-logo-transparent-light-text_f684691a.svg';

export const ASSETBENCH_APP_ICON =
  './assets/aistudio/asset-bench-app-icon_8af5c76a.svg';

export const INITIAL_DESIGNS: DesignAsset[] = [
  {
    id: 'ab-cube-mark',
    name: 'AssetBench Cube Mark',
    src: './assets/aistudio/asset-bench-mark-512_9f17e571.png',
    dimensions: '2400 × 2400 px',
    collection: 'AssetBench',
    preferCutout: false,
  },
  {
    id: 'ab-stacked-lockup',
    name: 'AssetBench Stacked Emblem',
    src: './assets/aistudio/asset-bench-logo-stacked_2x_d4f5bab3.png',
    dimensions: '2400 × 2400 px',
    collection: 'AssetBench',
    preferCutout: true,
  },
  {
    id: 'ab-wordmark-light',
    name: 'AssetBench Wordmark Light',
    src: './assets/aistudio/asset-bench-logo-light-text_2x_fdb9793e.png',
    dimensions: '2400 × 675 px',
    collection: 'AssetBench',
    preferCutout: false,
  },
  {
    id: 'ab-wordmark-dark',
    name: 'AssetBench Wordmark Dark',
    src: './assets/aistudio/asset-bench-logo-dark-text_2x_27302467.png',
    dimensions: '2400 × 675 px',
    collection: 'AssetBench',
    preferCutout: false,
    thumbBg: 'light',
  },
  {
    id: 'ab-app-badge',
    name: 'AssetBench App Badge',
    src: './assets/aistudio/asset-bench-app-icon-512_e3ec5346.png',
    dimensions: '2400 × 2400 px',
    collection: 'AssetBench',
    preferCutout: false,
  },
];

export const PRODUCTS: ProductSpec[] = [
  {
    id: 'tshirt',
    shortName: 'T-Shirt',
    displayName: 'Premium T-Shirt',
    price: 15.0,
    addonPrice: 9,
    stripeBuyUrl: 'https://buy.stripe.com/8x2eVd7zz4bu03zbJjaVa00',
    baseImage: './src/assets/images/mockup_tshirt_base_1795097404344.jpg',
    sourceBg: 'black',
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    defaultSize: 'L',
    sizeLabel: 'Size',
    skuPrefix: 'AB-TSH',
    providerSkuMap: {
      prodigi: 'GLOBAL-TEE-G5000',
      printful: 'PF-3001-HEAVY',
      gelato: 'GEL-APP-TEE-240',
      printify: 'PRY-BELLA-3001',
    },
    materialSpec: '240 GSM Combed Cotton',
    printAreaSpec: 'DTG 300 DPI · 12 × 16"',
    printZone: {
      cx: 0.5,
      cy: 0.38,
      width: 0.34,
      height: 0.34,
      borderRadiusRatio: 0.06,
    },
  },
  {
    id: 'hoodie',
    shortName: 'Hoodie',
    displayName: 'Heavyweight Hoodie',
    price: 29.99,
    addonPrice: 10,
    stripeBuyUrl: 'https://buy.stripe.com/9B64gz9HH8rKeYtfZzaVa01',
    baseImage: './src/assets/images/hoodie_envato_ghost_1795184092429.jpg',
    sourceBg: 'black',
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    defaultSize: 'L',
    sizeLabel: 'Size',
    skuPrefix: 'AB-HOD',
    providerSkuMap: {
      prodigi: 'GLOBAL-HOD-STST858',
      printful: 'PF-HOD-420GSM',
      gelato: 'GEL-APP-HOD-420',
      printify: 'PRY-HOD-IND4000',
    },
    materialSpec: '420 GSM Brushed Fleece',
    printAreaSpec: 'DTG 300 DPI · 11 × 13"',
    printZone: {
      cx: 0.5,
      cy: 0.4,
      width: 0.3,
      height: 0.3,
      borderRadiusRatio: 0.06,
    },
  },
  {
    id: 'cap',
    shortName: 'Cap',
    displayName: 'Studio Twill Cap',
    price: 17.99,
    addonPrice: 7,
    stripeBuyUrl: 'https://buy.stripe.com/5kQ14n5rr6jC4jPeVvaVa02',
    baseImage: './src/assets/images/cap_envato_ghost_1795187193189.jpg',
    sourceBg: 'black',
    sizes: ['OSFA', 'S/M', 'L/XL'],
    defaultSize: 'OSFA',
    sizeLabel: 'Fit',
    skuPrefix: 'AB-CAP',
    providerSkuMap: {
      prodigi: 'GLOBAL-CAP-6PANEL',
      printful: 'PF-YUPOONG-6245CM',
      gelato: 'GEL-CAP-TWILL-6P',
      printify: 'PRY-CAP-DAD-TWILL',
    },
    materialSpec: 'Brushed 6-Panel Cotton Twill',
    printAreaSpec: 'Direct Print / Patch · 4.5 × 2.5"',
    printZone: {
      cx: 0.5,
      cy: 0.44,
      width: 0.32,
      height: 0.32,
      borderRadiusRatio: 0.06,
    },
  },
  {
    id: 'tote',
    shortName: 'Tote',
    displayName: 'Heavy Canvas Tote',
    price: 15.99,
    addonPrice: 6,
    stripeBuyUrl: 'https://buy.stripe.com/3cIdR9bPP8rKdUp14FaVa03',
    baseImage: './src/assets/images/tote_envato_ghost_1795187192706.jpg',
    sourceBg: 'black',
    sizes: ['Std 15L', 'XL 22L'],
    defaultSize: 'Std 15L',
    sizeLabel: 'Volume',
    skuPrefix: 'AB-TOT',
    providerSkuMap: {
      prodigi: 'GLOBAL-TOTE-340GSM',
      printful: 'PF-ECO-TOTE-340',
      gelato: 'GEL-BAG-CANVAS-340',
      printify: 'PRY-TOTE-HEAVY-15L',
    },
    materialSpec: '340 GSM Woven Cotton Canvas',
    printAreaSpec: 'DTG 300 DPI · 12 × 12"',
    printZone: {
      cx: 0.5,
      cy: 0.655,
      width: 0.35,
      height: 0.35,
      borderRadiusRatio: 0.04,
    },
  },
  {
    id: 'mug',
    shortName: 'Mug',
    displayName: 'Studio Ceramic Mug',
    price: 14.99,
    addonPrice: 8,
    stripeBuyUrl: 'https://buy.stripe.com/28E8wP9HHbDWbMhcNnaVa04',
    baseImage: './src/assets/images/mockup_mug_base_1795097404132.jpg',
    sourceBg: 'black',
    sizes: ['11oz', '15oz'],
    defaultSize: '11oz',
    sizeLabel: 'Capacity',
    skuPrefix: 'AB-MUG',
    providerSkuMap: {
      prodigi: 'MUG-CER-11OZ-MATTE',
      printful: 'PF-MUG-11OZ-AAA',
      gelato: 'GEL-MUG-CER-11',
      printify: 'PRY-MUG-11-MATTE',
    },
    materialSpec: 'AAA Matte Ceramic',
    printAreaSpec: 'Sublimation · 8.5 × 3.8"',
    printZone: {
      cx: 0.45,
      cy: 0.54,
      width: 0.34,
      height: 0.34,
      cylindrical: true,
      borderRadiusRatio: 0.04,
    },
  },
  {
    id: 'phonecase',
    shortName: 'Case',
    displayName: 'Armor Phone Case',
    price: 16.99,
    addonPrice: 6,
    stripeBuyUrl: 'https://buy.stripe.com/3cI9ATcTT7nG7w16oZaVa05',
    baseImage: './src/assets/images/mockup_phonecase_base_1795097403576.jpg',
    sourceBg: 'black',
    sizes: ['iPhone 16', 'iPhone 15', 'Galaxy S24', 'Pixel 9'],
    defaultSize: 'iPhone 16',
    sizeLabel: 'Phone model',
    skuPrefix: 'AB-CAS',
    providerSkuMap: {
      prodigi: 'TECH-CASE-TOUGH-MATTE',
      printful: 'PF-TOUGH-CASE-UV',
      gelato: 'GEL-CASE-DUAL-MATTE',
      printify: 'PRY-TOUGH-3DWRAP',
    },
    materialSpec: 'Dual-Layer Matte Poly',
    printAreaSpec: 'UV 3D Wrap · 300 DPI',
    printZone: {
      cx: 0.5,
      cy: 0.61,
      width: 0.33,
      height: 0.33,
      borderRadiusRatio: 0.08,
    },
    cameraMask: {
      x: 0.305,
      y: 0.115,
      w: 0.215,
      h: 0.22,
      r: 0.055,
    },
  },
  {
    id: 'poster',
    shortName: 'Poster',
    displayName: 'Framed Art Poster',
    price: 22.99,
    addonPrice: 9,
    stripeBuyUrl: 'https://buy.stripe.com/dRm4gz5rrgYgeYt00BaVa06',
    baseImage: './src/assets/images/mockup_tshirt_base_1795097404344.jpg',
    sourceBg: 'black',
    sizes: ['A3', 'A2', 'A1', '50x70 cm'],
    defaultSize: 'A2',
    sizeLabel: 'Size',
    skuPrefix: 'AB-PST',
    providerSkuMap: {
      prodigi: 'GLOBAL-CFPM-16X20',
      printful: 'PF-FRAMED-POSTER-A2',
      gelato: 'GEL-POSTER-240GSM-A2',
      printify: 'PRY-GALLERY-FRAME-A2',
    },
    materialSpec: '240 GSM Archival Cotton Rag · Gallery Frame',
    printAreaSpec: 'Giclée 12-Color · Museum Matte',
    printZone: {
      cx: 0.5,
      cy: 0.5,
      width: 0.62,
      height: 0.72,
      borderRadiusRatio: 0.01,
    },
  },
];

export const PRODUCT_MAP: Record<ProductId, ProductSpec> = PRODUCTS.reduce(
  (acc, product) => {
    acc[product.id] = product;
    return acc;
  },
  {} as Record<ProductId, ProductSpec>
);

/**
 * Builds the live Stripe Payment Link URL with a sanitized `client_reference_id`
 * encoding SKU, artwork, color swatch, selected size/model, and quantity.
 */
export function buildStripeCheckoutUrl(
  product: ProductSpec,
  design: DesignAsset,
  swatch: ColorSwatch,
  size: string,
  quantity: number,
  prefilledEmail?: string
): string {
  const url = new URL(product.stripeBuyUrl);
  const clean = (val: string) =>
    val
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  const ref = [
    clean(product.skuPrefix),
    clean(design.id),
    clean(swatch.id),
    clean(size),
    `q${Math.max(1, Math.min(99, quantity))}`,
  ]
    .filter(Boolean)
    .join('_')
    .slice(0, 180);
  if (ref) {
    url.searchParams.set('client_reference_id', ref);
  }
  const trimmedEmail = prefilledEmail?.trim();
  if (trimmedEmail && trimmedEmail.includes('@')) {
    url.searchParams.set('prefilled_email', trimmedEmail);
  }
  return url.toString();
}

export const COLOR_SWATCHES: ColorSwatch[] = [
  {
    id: 'black',
    name: 'Jet Black',
    hex: '#090A0D',
    tintRgb: [14, 16, 20],
    luminanceBoost: 1.0,
    contrast: 1.24,
  },
  {
    id: 'obsidian',
    name: 'AssetBench Obsidian',
    hex: '#161B26',
    tintRgb: [28, 34, 48],
    luminanceBoost: 1.05,
    contrast: 1.18,
  },
  {
    id: 'slate',
    name: 'Bench Gunmetal',
    hex: '#46505F',
    tintRgb: [94, 106, 124],
    luminanceBoost: 1.08,
    contrast: 1.12,
  },
  {
    id: 'chalk',
    name: 'Chalk White',
    hex: '#E5E9EE',
    tintRgb: [238, 241, 244],
    luminanceBoost: 1.24,
    contrast: 1.04,
  },
  {
    id: 'bench-red',
    name: 'AssetBench Red',
    hex: '#B82825',
    tintRgb: [204, 48, 44],
    luminanceBoost: 1.12,
    contrast: 1.12,
  },
  {
    id: 'molten-gold',
    name: 'Molten Gold',
    hex: '#C4770E',
    tintRgb: [216, 138, 24],
    luminanceBoost: 1.15,
    contrast: 1.08,
  },
  {
    id: 'pine',
    name: 'Deep Pine',
    hex: '#244A3D',
    tintRgb: [46, 94, 78],
    luminanceBoost: 1.1,
    contrast: 1.14,
  },
];

export const POD_PROVIDERS: PodProvider[] = [
  {
    id: 'prodigi',
    name: 'Prodigi UK',
    hub: 'Manchester & London',
    turnaround: '2–4 business days',
    wholesaleUnitCost: 9.4,
  },
  {
    id: 'printful',
    name: 'Printful',
    hub: 'Birmingham Fulfillment',
    turnaround: '3–5 business days',
    wholesaleUnitCost: 10.2,
  },
  {
    id: 'gelato',
    name: 'Gelato Local',
    hub: 'UK Local Routing',
    turnaround: '2–4 business days',
    wholesaleUnitCost: 9.8,
  },
  {
    id: 'printify',
    name: 'Printify Choice',
    hub: 'UK Express Network',
    turnaround: '3–5 business days',
    wholesaleUnitCost: 8.95,
  },
];

export const BULK_DISCOUNT_THRESHOLD = 5;
export const BULK_DISCOUNT_RATE = 0.15;
export const OWNER_PASSCODES = ['assetbench', '2026', 'ab-owner'];
export const OWNER_DESIGNS_STORAGE_KEY = 'assetbench_studio_owner_designs_v1';
export const OWNER_BRAND_LOGO_STORAGE_KEY = 'assetbench_studio_brand_logo_v1';
