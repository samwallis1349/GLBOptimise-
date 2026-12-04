export type ServiceCategory = 'all' | 'retouch' | 'merch' | 'game';

export interface ServiceOption {
  id: string;
  label: string;
  detail: string;
  priceDelta: number;
  specReadout?: string;
}

export interface ServiceAddon {
  id: string;
  label: string;
  detail: string;
  price: number;
}

export interface PreviewMode {
  id: string;
  label: string;
  description: string;
}

export interface StudioService {
  id: string;
  shortName: string;
  name: string;
  category: Exclude<ServiceCategory, 'all'>;
  categoryLabel: string;
  specialistRole: string;
  summary: string;
  description: string;
  unitLabel: string;
  basePrice: number;
  rushMultiplier: number;
  standardHours: number;
  rushHours: number;
  imageUrl: string;
  imageAlt: string;
  acceptedFiles: string;
  sampleFiles: Array<{ name: string; sizeLabel: string }>;
  deliveredFormats: string;
  tierLabel: string;
  tiers: ServiceOption[];
  specLabel: string;
  specs: ServiceOption[];
  addons: ServiceAddon[];
  previewModes: PreviewMode[];
  colorSwatches?: Array<{ id: string; label: string; hex: string; filterCss: string }>;
  volumeDiscounts: Array<{ minQty: number; percentOff: number }>;
}

export interface AttachedFile {
  id: string;
  name: string;
  sizeLabel: string;
  previewUrl?: string;
}

export interface ServiceConfigState {
  serviceId: string;
  tierId: string;
  specId: string;
  addonIds: string[];
  quantity: number;
  turnaround: 'standard' | 'rush';
  notes: string;
  attachedFiles: AttachedFile[];
}

export interface QueuedServiceItem {
  queueId: string;
  serviceId: string;
  serviceName: string;
  categoryLabel: string;
  imageUrl: string;
  tierLabel: string;
  specLabel: string;
  addonLabels: string[];
  turnaround: 'standard' | 'rush';
  turnaroundLabel: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  lineTotal: number;
  notes: string;
  fileNames: string[];
}

export const STUDIO_SERVICES: StudioService[] = [
  {
    id: 'bg-removal',
    shortName: 'BG Removal',
    name: 'Hand-Cut BG Removal',
    category: 'retouch',
    categoryLabel: 'Retouching',
    specialistRole: 'Done by a Person',
    summary: 'Pen-tool clipping paths, fine hair and mesh masking, and clean natural shadow reconstruction.',
    description:
      'Every silhouette is hand-cut by a senior retoucher using our studio masking tools—zero jagged auto-cut edges, haloing, or melted textures around laces, fur, and transparent glass.',
    unitLabel: 'per image',
    basePrice: 12,
    rushMultiplier: 1.5,
    standardHours: 24,
    rushHours: 4,
    imageUrl: './media/gamedev_bg_removal_1795973036440.jpg',
    imageAlt: 'Stylized fantasy ranger leather backpack and forged steel dagger isolated cleanly on a pale studio backdrop',
    acceptedFiles: '.png,.jpg,.jpeg,.webp,.tif,.psd,.cr2,.arw',
    sampleFiles: [
      { name: 'ranger_pack_render_raw.png', sizeLabel: '24.6 MB' },
      { name: 'dagger_concept_cutout.psd', sizeLabel: '18.2 MB' },
    ],
    deliveredFormats: 'PNG Alpha · Layered PSD · WebP',
    tierLabel: 'Subject Complexity',
    tiers: [
      { id: 'clean-product', label: 'Standard Product', detail: 'Hard edges, bottles, boxes, apparel', priceDelta: 0, specReadout: 'Path tolerance 0.5px' },
      { id: 'complex-edge', label: 'Complex Edge', detail: 'Laces, knitwear, hair, bicycle spokes', priceDelta: 8, specReadout: 'Alpha channel hair mask' },
      { id: 'glass-translucent', label: 'Glass & Reflective', detail: 'Refraction preservation & de-spill', priceDelta: 14, specReadout: 'Dual luminance alpha' },
    ],
    specLabel: 'Shadow & Edge Finish',
    specs: [
      { id: 'transparent-clean', label: 'Pure Transparent', detail: 'Zero backdrop, tight crop', priceDelta: 0 },
      { id: 'natural-shadow', label: 'Natural Contact Shadow', detail: 'Kept on separate PSD layer', priceDelta: 4 },
      { id: 'studio-white', label: 'Pure #FFFFFF Sweep', detail: 'Marketplace ready (Amazon/Shopify)', priceDelta: 2 },
    ],
    addons: [
      { id: 'psd-paths', label: 'Keep Editable Clipping Paths (PSD)', detail: 'Named vector pen paths included', price: 5 },
      { id: 'dust-cleanup', label: 'Dust, Lint & Sensor Spot Cleanup', detail: 'Manual surface healing pass', price: 6 },
      { id: 'multi-crop', label: '3 Storefront Aspect Crops', detail: '1:1, 4:5, and 16:9 exports', price: 4 },
    ],
    previewModes: [
      { id: 'split', label: 'Before / After Wipe', description: 'Drag handle to compare raw studio sweep against hand-cut isolation' },
      { id: 'alpha', label: 'Alpha Checker', description: 'Verify crisp edge decontamination over transparency grid' },
      { id: 'dark', label: 'Dark Surface Check', description: 'Inspect for white fringe halos on dark backgrounds' },
    ],
    volumeDiscounts: [
      { minQty: 10, percentOff: 12 },
      { minQty: 25, percentOff: 22 },
      { minQty: 50, percentOff: 30 },
    ],
  },
  {
    id: 'merch-shots',
    shortName: 'Merch Shots',
    name: 'Studio Merch Shots',
    category: 'merch',
    categoryLabel: 'Merch & Apparel',
    specialistRole: 'Merch Pipeline Team',
    summary: 'Photorealistic apparel and goods shots rendered with accurate weave displacement and studio lighting.',
    description:
      'Send your flat artwork and blank specs—we map your graphics onto heavyweight garments, totes, and headwear inside our studio lighting rig so drops look shot on set.',
    unitLabel: 'per SKU',
    basePrice: 65,
    rushMultiplier: 1.45,
    standardHours: 48,
    rushHours: 12,
    imageUrl: './media/gamedev_merch_shots_1795973037832.jpg',
    imageAlt: 'Indie game studio washed charcoal hoodie, sword tote bag, collector enamel pins, and gamepad on concrete studio table',
    acceptedFiles: '.png,.svg,.ai,.pdf,.psd,.eps',
    sampleFiles: [
      { name: 'studio_hoodie_crest_300dpi.png', sizeLabel: '14.2 MB' },
      { name: 'sword_tote_vector.ai', sizeLabel: '3.6 MB' },
    ],
    deliveredFormats: '4K PNG · Print TIFF · Shopify WebP',
    tierLabel: 'Shot Package',
    tiers: [
      { id: 'hero-duo', label: 'Front & Back Duo', detail: '2 matched studio angles per SKU', priceDelta: 0, specReadout: '4000 × 3000 px · 2 views' },
      { id: 'lookbook-quad', label: '4-Angle Drop Pack', detail: 'Front, back, macro detail, folded flat-lay', priceDelta: 45, specReadout: '4000 × 3000 px · 4 views' },
      { id: 'capsule-full', label: 'Full Capsule Suite', detail: '6 editorial shots + grouped collection hero', priceDelta: 95, specReadout: '6000 × 4500 px · 7 views' },
    ],
    specLabel: 'Studio Environment',
    specs: [
      { id: 'concrete-plinth', label: 'Architectural Concrete', detail: 'Directional softbox, crisp shadows', priceDelta: 0 },
      { id: 'cyclorama-chalk', label: 'Chalk Seamless Sweep', detail: 'Clean retail e-commerce backdrop', priceDelta: 0 },
      { id: 'editorial-daylight', label: 'Window Daylight Loft', detail: 'Soft natural shadows & floor texture', priceDelta: 20 },
    ],
    addons: [
      { id: 'puff-embroidery', label: '3D Puff Print / Embroidery Relief', detail: 'Raised stitch & ink specular maps', price: 22 },
      { id: 'extra-colorway', label: '+2 Garment Colorways', detail: 'Dyed & color-matched from same setup', price: 28 },
      { id: '8k-billboard', label: '8K Print-Ready Master Export', detail: '16-bit uncompressed TIFF delivery', price: 30 },
    ],
    previewModes: [
      { id: 'studio', label: 'Concrete Studio', description: 'Directional key strobe with authentic fabric fold shadows' },
      { id: 'warm', label: 'Editorial Daylight', description: 'Warm window-lit grading for campaign lookbooks' },
      { id: 'high-contrast', label: 'Drop Contrast', description: 'Crisp high-contrast lighting for streetwear storefronts' },
    ],
    colorSwatches: [
      { id: 'charcoal', label: 'Washed Charcoal', hex: '#3A3B3E', filterCss: 'none' },
      { id: 'slate', label: 'Storm Slate', hex: '#4C5C6E', filterCss: 'hue-rotate(190deg) saturate(1.18)' },
      { id: 'olive', label: 'Field Olive', hex: '#555E4B', filterCss: 'hue-rotate(65deg) saturate(1.12)' },
      { id: 'bone', label: 'Sunbleached Bone', hex: '#D8D3C8', filterCss: 'brightness(1.12) contrast(0.95) saturate(0.85)' },
    ],
    volumeDiscounts: [
      { minQty: 5, percentOff: 10 },
      { minQty: 12, percentOff: 18 },
      { minQty: 25, percentOff: 25 },
    ],
  },
  {
    id: 'game-ready',
    shortName: 'Game-Ready Assets',
    name: 'Game-Ready Asset Prep',
    category: 'game',
    categoryLabel: '3D & Game Pipeline',
    specialistRole: 'Technical 3D Artists',
    summary: 'Retopology, clean UV packing, PBR texture baking, and LOD chains ready to drop straight into engine.',
    description:
      'Turn high-poly sculpts, photogrammetry scans, or messy concept meshes into clean, performant game assets with verified texel density, packed ORM maps, and proper pivots.',
    unitLabel: 'per asset',
    basePrice: 140,
    rushMultiplier: 1.5,
    standardHours: 72,
    rushHours: 24,
    imageUrl: './media/gamedev_game_assets_1795973039082.jpg',
    imageAlt: 'Weathered sci-fi tactical supply crate and titanium handheld scanner rendered on a dark 3D viewport grid',
    acceptedFiles: '.fbx,.obj,.blend,.glb,.gltf,.ztl,.stl,.zip',
    sampleFiles: [
      { name: 'supply_crate_highpoly.fbx', sizeLabel: '184.0 MB' },
      { name: 'handheld_scanner_sculpt.blend', sizeLabel: '92.5 MB' },
    ],
    deliveredFormats: 'FBX · glTF 2.0 · 4K PBR Maps',
    tierLabel: 'Asset Complexity',
    tiers: [
      { id: 'prop-standard', label: 'Prop / Pickup (<10k tris)', detail: 'Clean quads, 1 UV tile, baked normals', priceDelta: 0, specReadout: '≤ 10,000 tris · 1× 2K/4K set' },
      { id: 'hero-asset', label: 'Hero Asset (<35k tris)', detail: 'Multi-material IDs, glass/emissive setup', priceDelta: 95, specReadout: '≤ 35,000 tris · 2× 4K sets' },
      { id: 'character-mesh', label: 'Rigged Character / Creature', detail: 'Deformation-ready topology + skin weights', priceDelta: 220, specReadout: '≤ 65,000 tris · Humanoid rig' },
    ],
    specLabel: 'Target Engine',
    specs: [
      { id: 'unreal-5', label: 'Unreal Engine 5', detail: 'DirectX Normal, packed ORM, cm scale', priceDelta: 0 },
      { id: 'unity-urp', label: 'Unity URP / HDRP', detail: 'OpenGL Normal, MetallicSmoothness map', priceDelta: 0 },
      { id: 'godot-gltf', label: 'Godot / WebGL (glTF)', detail: 'Draco-ready GLB, KTX2 compatible', priceDelta: 0 },
    ],
    addons: [
      { id: 'lod-chain', label: 'Custom LOD0–LOD3 Chain', detail: 'Hand-checked silhouette reduction + UVs', price: 45 },
      { id: 'collision-hull', label: 'UCX Collision & Pivot Verification', detail: 'Engine-compliant convex collision meshes', price: 25 },
      { id: 'source-blend', label: 'Deliver Source Substance / Blend File', detail: 'Editable layer stack for in-house tweaks', price: 40 },
    ],
    previewModes: [
      { id: 'pbr', label: 'PBR Shaded', description: 'Metallic/roughness studio verification under neutral HDRI' },
      { id: 'wireframe', label: 'Topology Grid', description: 'Inspect clean edge-flow and silhouette density distribution' },
      { id: 'uv', label: 'UV Texel Map', description: 'Uniform texel density check with zero stretching' },
    ],
    volumeDiscounts: [
      { minQty: 5, percentOff: 10 },
      { minQty: 15, percentOff: 20 },
    ],
  },
  {
    id: 'print-separation',
    shortName: 'Print & Vector Prep',
    name: 'Vector & Print Separation',
    category: 'merch',
    categoryLabel: 'Merch & Apparel',
    specialistRole: 'Print Pre-Press Specialist',
    summary: 'Spot-color screen print separations, halftone traps, and embroidery digitizing built for press.',
    description:
      'Avoid muddy prints and press delays. We rebuild messy raster art into crisp Pantone-matched vector separations, clean underbases, or stitch-tested embroidery files.',
    unitLabel: 'per graphic',
    basePrice: 48,
    rushMultiplier: 1.5,
    standardHours: 24,
    rushHours: 6,
    imageUrl: './media/gamedev_print_prep_1795973040457.jpg',
    imageAlt: 'Overhead game studio print table with screen-printed RPG crest swatches, die-cut vinyl stickers, Pantone deck, and squeegee',
    acceptedFiles: '.png,.jpg,.psd,.ai,.pdf,.eps,.svg',
    sampleFiles: [
      { name: 'guild_crest_sticker_sheet.psd', sizeLabel: '64.8 MB' },
    ],
    deliveredFormats: 'AI · Press PDF · DST / PES',
    tierLabel: 'Separation Method',
    tiers: [
      { id: 'spot-vector', label: 'Spot Color (Up to 6 Inks)', detail: 'Clean vector redraw + choke & trap', priceDelta: 0, specReadout: 'Pantone Solid Coated · 300+ DPI' },
      { id: 'sim-process', label: 'Simulated Process Halftones', detail: '45–55 LPI angled dots + highlight white', priceDelta: 32, specReadout: 'Custom LPI · Dark garment ready' },
      { id: 'embroidery-dst', label: 'Embroidery Digitizing', detail: 'Underlay, pull comp & stitch density map', priceDelta: 24, specReadout: 'DST / PES / EXP + stitch sheet' },
    ],
    specLabel: 'Print Substrate',
    specs: [
      { id: 'dark-garment', label: 'Dark Cotton (With Underbase)', detail: 'Includes flash white choke plate', priceDelta: 0 },
      { id: 'light-garment', label: 'Light / Natural Garment', detail: 'Water-based / discharge ink friendly', priceDelta: 0 },
      { id: 'heavy-canvas', label: 'Totes, Caps & Heavy Twill', detail: 'Adjusted ink/stitch tolerance', priceDelta: 10 },
    ],
    addons: [
      { id: 'pantone-sheet', label: 'Press-Ready Spec & Pantone Callout Sheet', detail: 'Placement dimensions & ink codes PDF', price: 15 },
      { id: 'size-scaling', label: 'Youth + Oversized Print Grading', detail: '2 scaled film sets for full size runs', price: 18 },
    ],
    previewModes: [
      { id: 'press', label: 'Natural Proof', description: 'Inspect fabric ink absorption and registration accuracy' },
      { id: 'halftone', label: 'Halftone Mesh Check', description: 'Verify screen dot frequency and highlight separation' },
      { id: 'mono', label: 'Underbase Plate', description: 'Preview crisp white underbase opacity density' },
    ],
    volumeDiscounts: [
      { minQty: 5, percentOff: 12 },
      { minQty: 15, percentOff: 22 },
    ],
  },
  {
    id: 'packshot-grading',
    shortName: 'Color & Packshots',
    name: 'Packshot & Color Grading',
    category: 'retouch',
    categoryLabel: 'Retouching',
    specialistRole: 'Commercial Retoucher',
    summary: 'Turn one physical product shoot into perfectly matched colorways with uniform studio lighting.',
    description:
      'Keep your entire store catalog visually locked. We normalize exposure, remove creases and reflections, and re-dye hardware or apparel into accurate Pantone colorways.',
    unitLabel: 'per variant',
    basePrice: 28,
    rushMultiplier: 1.45,
    standardHours: 24,
    rushHours: 6,
    imageUrl: './media/gamedev_color_grading_1795973041412.jpg',
    imageAlt: 'Three stylized 3D sci-fi explorer helmets shown in matte cobalt, bone white, and dark graphite skin variants',
    acceptedFiles: '.png,.jpg,.tif,.psd,.dng,.raw',
    sampleFiles: [
      { name: 'explorer_helmet_skin_master.tif', sizeLabel: '42.0 MB' },
    ],
    deliveredFormats: 'sRGB PNG · Master PSD · WebP',
    tierLabel: 'Retouch Scope',
    tiers: [
      { id: 'catalog-match', label: 'Exposure & Tone Match', detail: 'Consistent white balance across SKU grid', priceDelta: 0, specReadout: 'Delta-E < 2.0 match' },
      { id: 'colorway-redye', label: 'Pantone Colorway Re-Dye', detail: 'Create new SKU color from master shot', priceDelta: 16, specReadout: 'Non-destructive hue/lum mask' },
      { id: 'ghost-mannequin', label: 'Ghost Mannequin & De-Wrinkle', detail: 'Neck joint composite + symmetry polish', priceDelta: 24, specReadout: 'Full apparel symmetry pass' },
    ],
    specLabel: 'Color Space Target',
    specs: [
      { id: 'srgb-web', label: 'sRGB E-Commerce', detail: 'Optimized for Shopify & mobile screens', priceDelta: 0 },
      { id: 'adobe-rgb', label: 'AdobeRGB / Print Catalog', detail: 'Wide gamut for lookbooks & press', priceDelta: 8 },
    ],
    addons: [
      { id: 'reflection-fix', label: 'Chrome / Metal Reflection Rebuild', detail: 'Remove camera & softbox glare cleanly', price: 14 },
      { id: 'grid-alignment', label: 'Uniform Horizon & Baseline Alignment', detail: 'Pixel-locked baseline across all SKUs', price: 8 },
    ],
    previewModes: [
      { id: 'balanced', label: 'Matched Catalog', description: 'Neutral studio luminance balanced across all variants' },
      { id: 'split', label: 'Grade Comparison', description: 'Slide to compare raw studio exposure against graded output' },
      { id: 'warm', label: 'Warm Print Proof', description: 'Preview catalog balance under soft warm gallery light' },
    ],
    volumeDiscounts: [
      { minQty: 10, percentOff: 15 },
      { minQty: 25, percentOff: 25 },
    ],
  },
  {
    id: 'icon-polish',
    shortName: '2D Game Assets',
    name: 'Sprite & Icon Asset Polish',
    category: 'game',
    categoryLabel: '3D & Game Pipeline',
    specialistRole: '2D Game Artists',
    summary: 'Hand-cleaned UI icons, uniform outline weights, and trimmed sprite atlases ready for UI builds.',
    description:
      'Polish rough concepts, kitbashed items, or inconsistent icon sets into a unified game UI library—aligned to strict pixel grids with crisp silhouettes and clean alpha edges.',
    unitLabel: 'per pack (4 icons)',
    basePrice: 85,
    rushMultiplier: 1.45,
    standardHours: 48,
    rushHours: 16,
    imageUrl: './media/gamedev_icon_polish_1795973041488.jpg',
    imageAlt: 'Four hand-painted 2D RPG inventory icons featuring a crystal dagger, mana flask, grappling hook, and runed shield on slate tiles',
    acceptedFiles: '.png,.psd,.clip,.svg,.zip',
    sampleFiles: [
      { name: 'rpg_inventory_icons_sheet.psd', sizeLabel: '31.7 MB' },
    ],
    deliveredFormats: 'PNG Atlas · JSON · Layered PSD',
    tierLabel: 'Polish Level',
    tiers: [
      { id: 'cleanup-alpha', label: 'Edge Cleanup & Atlas Pack', detail: 'Trim, uniform padding, zero fringe', priceDelta: 0, specReadout: '512×512 PNG + JSON atlas' },
      { id: 'paintover-polish', label: 'Lighting & Rim Paintover', detail: 'Unify light source & material contrast', priceDelta: 45, specReadout: '1024×1024 master + MIP sizes' },
      { id: 'iso-tile-set', label: 'Isometric Prop / Tile Polish', detail: 'Seamless tile edges & pivot metadata', priceDelta: 65, specReadout: '2:1 Iso grid verified' },
    ],
    specLabel: 'Output Scale',
    specs: [
      { id: 'hd-ui', label: 'HD Painted UI (512 / 1024px)', detail: 'Crisp downscale checks at 64px', priceDelta: 0 },
      { id: 'pixel-crisp', label: 'Pixel-Exact (32 / 64 / 128px)', detail: 'Nearest-neighbor hand cleanup', priceDelta: 15 },
    ],
    addons: [
      { id: 'rarity-frames', label: 'Matched Rarity Glow / Hover States', detail: '3 state variants per icon', price: 24 },
      { id: 'dark-light-check', label: 'Dual-Theme Contrast Verification', detail: 'Verified legible on dark & parchment UI', price: 12 },
    ],
    previewModes: [
      { id: 'slate', label: 'Dark UI Canvas', description: 'Verify readability on dark inventory HUD panels' },
      { id: 'grid', label: 'Pixel & Bounds Grid', description: 'Check padding, safe frames, and uniform silhouette weight' },
      { id: 'light', label: 'Light Sheet Check', description: 'Inspect outline contrast on bright UI surfaces' },
    ],
    volumeDiscounts: [
      { minQty: 4, percentOff: 10 },
      { minQty: 10, percentOff: 20 },
    ],
  },
];

export function getDefaultConfig(service: StudioService): ServiceConfigState {
  return {
    serviceId: service.id,
    tierId: service.tiers[0].id,
    specId: service.specs[0].id,
    addonIds: [],
    quantity: 1,
    turnaround: 'standard',
    notes: '',
    attachedFiles: [],
  };
}

export interface PriceBreakdown {
  baseUnit: number;
  tierDelta: number;
  specDelta: number;
  addonsTotal: number;
  unitBeforeRush: number;
  rushPerUnit: number;
  unitFinal: number;
  subtotalBeforeDiscount: number;
  discountPercent: number;
  discountAmount: number;
  total: number;
  estimatedHours: number;
  estimatedReadyLabel: string;
}

export function calculatePriceBreakdown(
  service: StudioService,
  config: ServiceConfigState
): PriceBreakdown {
  const tier = service.tiers.find((t) => t.id === config.tierId) ?? service.tiers[0];
  const spec = service.specs.find((s) => s.id === config.specId) ?? service.specs[0];
  const addonsTotal = service.addons
    .filter((a) => config.addonIds.includes(a.id))
    .reduce((sum, a) => sum + a.price, 0);

  const unitBeforeRush = service.basePrice + tier.priceDelta + spec.priceDelta + addonsTotal;
  const rushPerUnit =
    config.turnaround === 'rush'
      ? Math.round(unitBeforeRush * (service.rushMultiplier - 1))
      : 0;
  const unitFinal = unitBeforeRush + rushPerUnit;
  const subtotalBeforeDiscount = unitFinal * config.quantity;

  let discountPercent = 0;
  for (const bracket of service.volumeDiscounts) {
    if (config.quantity >= bracket.minQty && bracket.percentOff > discountPercent) {
      discountPercent = bracket.percentOff;
    }
  }

  const discountAmount = Math.round((subtotalBeforeDiscount * discountPercent) / 100);
  const total = subtotalBeforeDiscount - discountAmount;
  const estimatedHours =
    config.turnaround === 'rush' ? service.rushHours : service.standardHours;

  const readyDate = new Date(Date.now() + estimatedHours * 60 * 60 * 1000);
  const estimatedReadyLabel =
    estimatedHours <= 12
      ? `Today / Next ${estimatedHours}h`
      : readyDate.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        });

  return {
    baseUnit: service.basePrice,
    tierDelta: tier.priceDelta,
    specDelta: spec.priceDelta,
    addonsTotal,
    unitBeforeRush,
    rushPerUnit,
    unitFinal,
    subtotalBeforeDiscount,
    discountPercent,
    discountAmount,
    total,
    estimatedHours,
    estimatedReadyLabel,
  };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
