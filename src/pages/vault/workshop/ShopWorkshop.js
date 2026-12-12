/**
 * Interactive 3D Browser-Game Workshop + Serious Studio Payment Order Card for AssetBench /shop.
 * - Narrower 3D workshop stage with 0° front & 0° eye-level camera support
 * - Tool wall removed for clean sightlines to the Golden Ticket Press & Wicker Basket
 * - Dedicated Blueprint Table (front workbench-2) & Dedicated Dual Robot Arms Table (back workbench-1)
 * - Live Position Mode (✋ Position): drag & rotate robot arms, buildable pedestals/trays, and props
 *   with automatic live IK target re-solving and localStorage persistence
 * - Side-by-side Serious Payment & Studio Job Order Card with a Homepage-Chooser-style visual selector
 */
import * as THREE from 'three';
import { LiveRoom } from './LiveRoom.js';
import { ASSETS, isModel } from '../vaultCatalog.js';
import { SHOP_PRODUCTS } from '../../../shared/config/shopProducts.js';
import { mountShopGadget } from './ShopGadget.js';
import './shopWorkshop.css';

const STUDIO_JOBS = [
  // ── Automated Agent-Fulfilled Jobs (instant 3D workshop execution) ──
  {
    id: 'agent-glb-optimise-lods',
    shortName: 'GLB Optimise + LODs',
    name: 'GLB / FBX Optimise & LOD0–3 Pack',
    category: 'agent-3d',
    categoryLabel: 'Agent · 3D Pipeline',
    specialist: 'Automated 3D Agent',
    summary: 'FBX→GLB conversion, polygon decimation, Draco/Meshopt compression, WebP/KTX2 textures & LOD0–LOD3 ZIP.',
    formats: 'GLB · LOD0–3 · KTX2/WebP · QA PDF',
    unitLabel: 'per model',
    basePrice: 15,
    rushMultiplier: 1.4,
    standardLabel: '5 min',
    rushLabel: '2 min',
    image: '/thumbnails/optimise-glb.webp',
    tiers: [
      { id: 'single', label: '1 Model + LOD0–3', spec: 'Draco/Meshopt + WebP', delta: 0 },
      { id: 'ktx2', label: 'Pro + KTX2 GPU', spec: 'Basis UASTC/ETC1S mipmaps', delta: 6 },
      { id: 'pack5', label: '5-Model Batch', spec: 'Full folder pipeline ZIP', delta: 24 },
    ],
  },
  {
    id: 'agent-retarget-mixamo',
    shortName: 'Character Retarget',
    name: 'Character 25-Clip Animation Retarget',
    category: 'agent-3d',
    categoryLabel: 'Agent · Animation',
    specialist: 'Automated Rig Agent',
    summary: 'Auto-retarget 10–25 clean Mixamo clips (Idle, Walk, Run, Attack, Sit, Death) with locked root motion.',
    formats: 'Rigged GLB · FBX · Turntable MP4',
    unitLabel: 'per character',
    basePrice: 25,
    rushMultiplier: 1.4,
    standardLabel: '8 min',
    rushLabel: '3 min',
    image: '/thumbnails/fbx-retarget-animation.webp',
    tiers: [
      { id: 'core10', label: 'Core 10 Clips', spec: 'Idle/Walk/Run/Jump/Sit', delta: 0 },
      { id: 'full25', label: 'Full 25 Clips', spec: 'Combat + Emotes + Locomotion', delta: 10 },
      { id: 'unity-ue', label: 'Unity + UE5 Pack', spec: 'GLB + FBX + Preview MP4', delta: 15 },
    ],
  },
  {
    id: 'agent-iso-sprites',
    shortName: '8-Dir Iso Sprites',
    name: '3D Model → 8-Dir Iso Sprite Sheet',
    category: 'agent-2d',
    categoryLabel: 'Agent · 3D → 2D',
    specialist: 'Automated Render Agent',
    summary: 'Renders your GLB/FBX into matched 2:1 isometric 8-direction sprite sheets with pixel/outline shaders & atlas.',
    formats: 'Trimmed PNG Atlas · JSON · Frames',
    unitLabel: 'per model',
    basePrice: 18,
    rushMultiplier: 1.4,
    standardLabel: '5 min',
    rushLabel: '2 min',
    image: '/thumbnails/model-to-iso-sprites.webp',
    tiers: [
      { id: 'static8', label: '8-Dir Static', spec: 'Crisp 2:1 iso PNG + JSON', delta: 0 },
      { id: 'anim8', label: '8-Dir Animated', spec: 'Loop-safe walk/idle frames', delta: 9 },
      { id: 'pixel', label: 'Pixel + Outline Pack', spec: 'HD + retro pixel shader pass', delta: 12 },
    ],
  },
  {
    id: 'agent-mobile-vr-fix',
    shortName: 'Mobile & VR Auto-Fix',
    name: 'Mobile & Quest VR Audit + Auto-Fix',
    category: 'agent-3d',
    categoryLabel: 'Agent · Performance',
    specialist: 'Automated QA Agent',
    summary: 'Audits triangles, draw calls, VRAM & bone weights vs iOS/Android/Quest budgets and auto-fixes bloat.',
    formats: 'Fixed GLB · Before/After Scorecard',
    unitLabel: 'per asset',
    basePrice: 12,
    rushMultiplier: 1.4,
    standardLabel: '3 min',
    rushLabel: '1 min',
    image: '/thumbnails/mobile-ready-checker.webp',
    tiers: [
      { id: 'mobile', label: 'iOS / Android Pass', spec: 'Budget fix + WebP textures', delta: 0 },
      { id: 'quest', label: 'Meta Quest VR Pass', spec: 'Strict draw-call + KTX2 fix', delta: 5 },
      { id: 'batch5', label: '5-Asset Audit Pack', spec: 'Fixed ZIP + full scorecards', delta: 22 },
    ],
  },
  {
    id: 'agent-colouring-pack',
    shortName: 'Colouring Pack AI',
    name: 'AI Colouring Book & Print Pack',
    category: 'agent-2d',
    categoryLabel: 'Agent · Line Studio',
    specialist: 'FLUX.2 + Line Studio',
    summary: 'Habitat 5-step pipeline: FLUX/GPT Image 2.6 Sunburst master art → FLUX.2 Klein 4B ink conversion → 1400×1812 A4 print pack.',
    formats: 'Master PNG · B&W PNG · JPG · SVG · WebP · A4 PDF',
    unitLabel: 'per pack',
    basePrice: 9,
    rushMultiplier: 1.5,
    standardLabel: '3 min',
    rushLabel: '1 min',
    image: '/thumbnails/line-studio.webp',
    tiers: [
      { id: 'clean', label: '1 Sheet (FLUX.2)', spec: 'Clean/Kids/Detailed/Manga', delta: 0 },
      { id: 'pro-gpt', label: 'Pro (GPT Image 2.6 Sunburst)', spec: 'Commercial ink + transparent PNG', delta: 5 },
      { id: 'book10', label: '10-Page Mini Book', spec: '10 themed sheets + A4 PDF ZIP', delta: 26 },
    ],
  },
  // ── Human Studio Production Services (Studio Bench) ──
  {
    id: 'game-ready',
    shortName: 'Game-Ready Assets',
    name: 'Game-Ready Asset Prep',
    category: 'game',
    categoryLabel: 'Studio · 3D Pipeline',
    specialist: 'Technical 3D Artists',
    summary: 'Retopology, clean UV packing, PBR texture baking & LOD chains ready for Unity, Unreal or Godot.',
    formats: 'FBX · glTF 2.0 · 4K PBR Maps',
    unitLabel: 'per asset',
    basePrice: 140,
    rushMultiplier: 1.5,
    standardLabel: '72h',
    rushLabel: '24h',
    image: '/tools/studio-bench/media/gamedev_game_assets_1795973039082.jpg',
    tiers: [
      { id: 'prop', label: 'Prop (<10k tris)', spec: '1 UV tile · baked normals', delta: 0 },
      { id: 'hero', label: 'Hero (<35k tris)', spec: 'Multi-material · 2× 4K sets', delta: 95 },
      { id: 'char', label: 'Rigged Character', spec: 'Humanoid rig + weights', delta: 220 },
    ],
  },
  {
    id: 'bg-removal',
    shortName: 'BG Removal',
    name: 'Hand-Cut BG Removal',
    category: 'retouch',
    categoryLabel: 'Studio · Retouching',
    specialist: 'Senior Retoucher',
    summary: 'Pen-tool clipping paths, fine hair & mesh masking, and clean natural shadow reconstruction.',
    formats: 'PNG Alpha · Layered PSD · WebP',
    unitLabel: 'per image',
    basePrice: 12,
    rushMultiplier: 1.5,
    standardLabel: '24h',
    rushLabel: '4h',
    image: '/tools/studio-bench/media/gamedev_bg_removal_1795973036440.jpg',
    tiers: [
      { id: 'std', label: 'Standard Product', spec: '0.5px path tolerance', delta: 0 },
      { id: 'complex', label: 'Complex Edge', spec: 'Hair, fur, laces & mesh', delta: 8 },
      { id: 'glass', label: 'Glass & Reflective', spec: 'Dual luminance alpha', delta: 14 },
    ],
  },
  {
    id: 'merch-shots',
    shortName: 'Merch Shots',
    name: 'Studio Merch Shots',
    category: 'merch',
    categoryLabel: 'Studio · Merch',
    specialist: 'Merch Pipeline Team',
    summary: 'Photorealistic apparel & drop renders with accurate fabric weave displacement and studio lighting.',
    formats: '4K PNG · Print TIFF · WebP',
    unitLabel: 'per SKU',
    basePrice: 65,
    rushMultiplier: 1.45,
    standardLabel: '48h',
    rushLabel: '12h',
    image: '/tools/studio-bench/media/gamedev_merch_shots_1795973037832.jpg',
    tiers: [
      { id: 'duo', label: 'Front & Back Duo', spec: '4K · 2 matched views', delta: 0 },
      { id: 'quad', label: '4-Angle Drop Pack', spec: '4K · 4 lookbook views', delta: 45 },
      { id: 'suite', label: 'Full Capsule Suite', spec: '6K · 7 editorial views', delta: 95 },
    ],
  },
  {
    id: 'print-separation',
    shortName: 'Print & Vector Prep',
    name: 'Vector & Print Separation',
    category: 'merch',
    categoryLabel: 'Studio · Pre-Press',
    specialist: 'Pre-Press Specialist',
    summary: 'Spot-color screen print separations, halftone traps & stitch-tested embroidery digitizing.',
    formats: 'AI · Press PDF · DST / PES',
    unitLabel: 'per graphic',
    basePrice: 48,
    rushMultiplier: 1.5,
    standardLabel: '24h',
    rushLabel: '6h',
    image: '/tools/studio-bench/media/gamedev_print_prep_1795973040457.jpg',
    tiers: [
      { id: 'spot', label: 'Spot Color (≤6 Inks)', spec: 'Pantone vector + trap', delta: 0 },
      { id: 'sim', label: 'Simulated Halftones', spec: '45–55 LPI dark ready', delta: 32 },
      { id: 'dst', label: 'Embroidery Digitizing', spec: 'DST / PES + stitch sheet', delta: 24 },
    ],
  },
  {
    id: 'packshot-grading',
    shortName: 'Color & Packshots',
    name: 'Packshot & Color Grading',
    category: 'retouch',
    categoryLabel: 'Studio · Retouching',
    specialist: 'Commercial Retoucher',
    summary: 'Uniform studio exposure, crease cleanup & Pantone colorway re-dyeing across your full catalog.',
    formats: 'sRGB PNG · Master PSD · WebP',
    unitLabel: 'per variant',
    basePrice: 28,
    rushMultiplier: 1.45,
    standardLabel: '24h',
    rushLabel: '6h',
    image: '/tools/studio-bench/media/gamedev_color_grading_1795973041412.jpg',
    tiers: [
      { id: 'match', label: 'Exposure & Tone Match', spec: 'Delta-E < 2.0 catalog lock', delta: 0 },
      { id: 'redye', label: 'Pantone Re-Dye', spec: 'New SKU colorway', delta: 16 },
      { id: 'ghost', label: 'Ghost Mannequin', spec: 'Neck composite + polish', delta: 24 },
    ],
  },
  {
    id: 'icon-polish',
    shortName: '2D Game Assets',
    name: 'Sprite & Icon Asset Polish',
    category: 'game',
    categoryLabel: 'Studio · 2D Art',
    specialist: '2D Game Artists',
    summary: 'Hand-cleaned UI icons, uniform outline weights & trimmed sprite atlases locked to pixel grids.',
    formats: 'PNG Atlas · JSON · Layered PSD',
    unitLabel: 'per 4-icon pack',
    basePrice: 85,
    rushMultiplier: 1.45,
    standardLabel: '48h',
    rushLabel: '16h',
    image: '/tools/studio-bench/media/gamedev_icon_polish_1795973041488.jpg',
    tiers: [
      { id: 'atlas', label: 'Edge Cleanup & Atlas', spec: '512px PNG + JSON', delta: 0 },
      { id: 'paint', label: 'Lighting Paintover', spec: '1024px master + MIPs', delta: 45 },
      { id: 'iso', label: 'Isometric Tile Polish', spec: '2:1 Iso grid verified', delta: 65 },
    ],
  },
];

const WORKSHOP_CONFIG = {
  model: '/workshop/models/interiors/list-tools-gallery-live.glb',
  dracoPath: '/workshop/draco/',
  layoutKey: 'shop-workshop-v2',
  elevation: 36,
  yaw: 40,
  hdr: '/workshop/hdri/qwantani-night-puresky-2k.hdr',
  skyShader: 'nebula',
  hdrBackground: true,
  backgroundBlur: 0,
  exposure: 0.94,
  sunIntensity: 2.0,
  hdrIntensity: 0.9,
  floor: null,
  // 0° azimuth & 0° min elevation allowed so users can inspect straight-on and eye-level!
  azimuth: [0, 104],
  minElevation: 0,
  maxZoomOut: 3.4,
  hideChrome: true,
  terrain: {
    model: '/workshop/models/interiors/wizard-floor-tile.glb',
    grid: 5,
    scaleY: 0.72,
    overlap: 0.025,
    sink: 0.012,
    edgeTint: '#a6b0bc',
  },
  wallLights: {
    spots: [-0.262, -0.095, 0.064, 0.231],
    zOffset: 0.125,
    yFrac: 0.918,
    colors: ['#22d3ee', '#e879f9', '#818cf8', '#fbbf24'],
    intensity: 2.2,
    cycleSpeed: 0.18,
    coneOpacity: 0.14,
  },
  floorTexture: {
    map: '/workshop/textures/old-wooden-floor-03-albedo.webp',
    normalMap: '/workshop/textures/old-wooden-floor-03-normal.webp',
    roughnessMap: '/workshop/textures/old-wooden-floor-03-roughness.webp',
    repeat: [3.2, 3.0],
    color: '#d8c8b6',
    roughness: 0.82,
    metalness: 0.02,
    normalScale: 0.9,
    envMapIntensity: 0.42,
  },
  collision: {
    enabled: true,
    agentRadius: 0.042,
    wallMargin: 0.042,
    furniturePad: 0.018,
    floorBand: 0.06,
    avoidStrength: 1.45,
    avoidRange: 0.08,
    debug: false,
    colliders: [
      { name: 'doorway-bin', at: [-0.41, 0.27], size: [0.07, 0.07], pad: 0.015 },
    ],
  },
  extras: [
    // Back table: Dedicated Dual Robot Arms & Buildable Objects Assembly Bench
    { id: 'workbench-1', model: '/workshop/models/interiors/workshop-organizer-table.glb', at: [0, -0.0907], width: 0.22, yaw: 0 },
    // Front table: 100% Free & Clear Dedicated Blueprint Study Desk for BenchBot
    { id: 'workbench-2', model: '/workshop/models/interiors/workshop-organizer-table.glb', at: [0, 0.0907], width: 0.22, yaw: 0, frontDesk: true },
    { id: 'pegboard-left', model: '/workshop/models/interiors/pegboard.glb', at: [-0.29, 0], width: 0.26, wall: { side: '-z', lift: 0.055 } },
    {
      id: 'led-ticker',
      led: {
        text: 'ASSETBENCH STUDIO WORKSHOP ★ ORDER REAL PRODUCTION JOBS ★ BLUEPRINT DESK LIVE ★ DUAL 6-AXIS ARMS',
        color: '#ffb000',
        accent: '#ef4444',
        listColor: '#ffe2a0',
        liveColor: '#4ade80',
        speed: 22,
      },
      at: [0.158, 0],
      width: 0.524,
      height: 0.12,
      wall: { side: '-z', lift: 0.055 },
    },
    // Tool Wall (maker-workspace) removed for unobstructed Ticket Press & Basket sightlines
    { id: 'golden-ticket-machine', model: '/workshop/models/interiors/golden-ticket-machine.glb', at: [-0.308, 0], width: 0.135, clip: 'Print', wall: { side: '-x', lift: 0.084 } },
    { id: 'ticket-basket', model: '/workshop/models/interiors/basket.glb', at: [-0.315, 0], width: 0.078, scrollCatcher: true, wall: { side: '-x', lift: 0.006 } },
    { id: 'lounge-side-table', model: '/workshop/models/interiors/lounge-side-table.glb', at: [-0.2, 0.38], width: 0.07 },
    { id: 'lounge-chair-a', model: '/workshop/models/interiors/lounge-chair-a.glb', at: [-0.3, 0.38], width: 0.078, yaw: -90, seat: true },
    { id: 'lounge-chair-b', model: '/workshop/models/interiors/lounge-chair-b.glb', at: [-0.1, 0.38], width: 0.084, yaw: 90, seat: true },
    { id: 'tablet-bench-1', model: '/workshop/models/interiors/scifi-tablet.glb', at: [0, -0.152], width: 0.044, yaw: 0, onTop: true, screenFx: true },
    // Both 6-axis industrial robot arms + their buildable stations share workbench-1 (back table)
    { id: 'robot-arm', model: '/workshop/models/interiors/robot-arm-6axis.glb', at: [0.082, -0.105], width: 0.076, yaw: 0, clip: 'Pose_Home', onTop: true, faceTable: true, armMotion: true },
    { id: 'robot-arm-2', model: '/workshop/models/interiors/robot-arm-6axis.glb', at: [-0.082, -0.105], width: 0.076, yaw: 180, clip: 'Pose_Home', onTop: true, faceTable: true, armMotion: true },
    { id: 'assetbench-bot', model: '/workshop/models/interiors/assetbench-bot.glb?v=5', at: [0.14, 0.14], height: 0.18, yaw: 45, clip: 'Idle', wander: { around: [0, 0], radius: [0.25, 0.36] } },
  ],
};

const LIGHT_MOODS = [
  { id: 'cyber', label: 'Cyber Neon', icon: '🌈', colors: ['#22d3ee', '#e879f9', '#818cf8', '#fbbf24'], cycleSpeed: 0.18, intensity: 2.2, coneOpacity: 0.14 },
  { id: 'forge', label: 'Forge Amber', icon: '🔥', colors: ['#fbbf24', '#f97316', '#ef4444', '#f59e0b'], cycleSpeed: 0.08, intensity: 2.5, coneOpacity: 0.16 },
  { id: 'studio', label: 'Studio Crisp', icon: '💡', colors: ['#e2e8f0', '#bae6fd', '#f8fafc', '#e0f2fe'], cycleSpeed: 0.03, intensity: 2.1, coneOpacity: 0.10 },
  { id: 'arcade', label: 'Arcade Pulse', icon: '⚡', colors: ['#4ade80', '#22d3ee', '#f43f5e', '#a855f7'], cycleSpeed: 0.36, intensity: 2.6, coneOpacity: 0.17 },
];

const HOTSPOTS = [
  { id: 'arms', targetIds: ['robot-arm', 'robot-arm-2', 'workbench-1', 'tablet-bench-1', 'build-core-pedestal', 'build-core-tray', 'build-drone-pedestal', 'build-drone-tray'], anchorId: 'workbench-1', yLift: 0.14, icon: '🤖', label: 'Arms Table' },
  { id: 'blueprints', targetIds: ['workbench-2'], anchorId: 'workbench-2', yLift: 0.09, icon: '📐', label: 'Blueprint Desk' },
  { id: 'ticket', targetIds: ['golden-ticket-machine', 'ticket-basket'], anchorId: 'golden-ticket-machine', yLift: 0.06, icon: '🎫', label: 'Ticket Press' },
  { id: 'bot', targetIds: ['assetbench-bot'], anchorId: 'assetbench-bot', yLift: 0.12, icon: '🧭', label: 'BenchBot' },
  { id: 'lounge', targetIds: ['lounge-chair-a', 'lounge-chair-b', 'lounge-side-table'], anchorId: 'lounge-chair-a', yLift: 0.08, icon: '🛋', label: 'Lounge' },
  { id: 'board', targetIds: ['led-ticker'], anchorId: 'led-ticker', yLift: 0.05, icon: '📺', label: 'Jobs LED' },
];

const MOVABLE_SHORTCUTS = [
  { id: 'robot-arm', label: 'Arm 1' },
  { id: 'robot-arm-2', label: 'Arm 2' },
  { id: 'build-core-pedestal', label: 'Core Build' },
  { id: 'build-core-tray', label: 'Core Tray' },
  { id: 'build-drone-pedestal', label: 'Drone Build' },
  { id: 'build-drone-tray', label: 'Drone Tray' },
];

const BOT_STATE_LABELS = {
  idle: 'Standing by',
  idle_decide: 'Scanning workshop',
  move: 'Patrolling floor',
  trick: 'Celebrating',
  walk_to_basket: 'Heading to ticket basket',
  pickup_scroll: 'Grabbing blueprint scroll',
  walk_to_desk: 'Carrying blueprint to desk',
  unfold_scroll: 'Unfolding blueprint',
  study_scroll: 'Studying blueprint',
  rollup_scroll: 'Filing blueprint',
  approach_seat: 'Walking to lounge chair',
  sit_enter: 'Taking a seat',
  sit: 'Relaxing in lounge',
  sit_exit: 'Getting back to work',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function createSfx() {
  let ctx = null;
  let enabled = false;
  const ensure = () => {
    if (!enabled) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  const tone = (freq, dur, type = 'sine', gain = 0.05, slideTo = null) => {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  };
  return {
    toggle: () => { enabled = !enabled; if (enabled) tone(520, 0.09, 'triangle', 0.05, 780); return enabled; },
    click: () => tone(440, 0.05, 'triangle', 0.04, 620),
    cam: () => tone(310, 0.11, 'sine', 0.045, 480),
    ticket: () => {
      tone(587, 0.08, 'triangle', 0.055, 784);
      setTimeout(() => tone(880, 0.14, 'triangle', 0.05, 1174), 75);
    },
    bot: () => {
      tone(420, 0.07, 'sine', 0.045, 660);
      setTimeout(() => tone(660, 0.09, 'sine', 0.04, 520), 65);
    },
  };
}

function buildTickerListings() {
  const studioLines = SHOP_PRODUCTS.map((p) => ({ name: p.name, price: `£${p.priceGbp}` }));
  const models = ASSETS.filter(isModel).slice(0, 8).map((a) => ({
    name: a.name,
    price: (a.price ?? 0) === 0 ? 'FREE' : `£${Number(a.price).toFixed(2)}`,
  }));
  return [...studioLines, ...models];
}

/**
 * opts.comingSoon (3 Dec 2026, user: "put coming soon over the new game robot lair we made"): the order card beside
 * the game still works, but the 3D room is never booted and a "Coming soon" cover sits over the game's frame.
 */
export function mountShopWorkshop(slot, opts = {}) {
  if (!slot) return () => {};
  const canWebGL = (() => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch { return false; }
  })();

  const tickerFeed = buildTickerListings();
  const sfx = createSfx();
  let orderCounter = 101;
  let moodIdx = 0;
  let pinsVisible = true;
  let hudHidden = false;
  let moveMode = false;
  let activeStation = null;
  let toastTimer = null;
  let room = null;
  let disposed = false;

  // Payment Job Card (upgraded Public AssetBench Shop Gadget — exact same dimensions & position)
  let unmountGadget = () => {};

  slot.innerHTML = `
    <div class="sws-layout" data-sws-layout>
      <!-- LEFT: Narrower Playable 3D Workshop Viewport -->
      <div class="sws" data-sws tabindex="0" aria-label="AssetBench Live 3D Workshop">
        <div class="sws__stage" data-sws-stage></div>

        <div class="sws__loader" data-sws-loader>
          <div class="sws__loader-card">
            <div class="sws__loader-ring" aria-hidden="true"></div>
            <p class="sws__loader-eyebrow">ASSETBENCH · LIVE 3D WORKSHOP</p>
            <h3 class="sws__loader-title">Booting Studio Floor…</h3>
            <div class="sws__loader-bar"><i data-sws-bar style="width:8%"></i></div>
            <p class="sws__loader-sub" data-sws-loader-msg>Connecting WebGL stage &amp; 3D rigs…</p>
          </div>
        </div>

        <div class="sws__pins" data-sws-pins></div>

        <!-- Top-Left Live Telemetry (compact single row) -->
        <div class="sws__hud-tl" data-sws-hud>
          <div class="sws__badge">
            <span class="sws__dot" aria-hidden="true"></span>
            <strong>LIVE</strong>
            <span class="sws__sep">·</span>
            <span data-sws-bot-state>Booting…</span>
          </div>
          <button type="button" class="sws__pill" data-sws-focus="arms"><span>⚡</span><span data-sws-arm-0>2/6</span></button>
          <button type="button" class="sws__pill" data-sws-focus="arms"><span>🛸</span><span data-sws-arm-1>3/6</span></button>
          <button type="button" class="sws__pill" data-sws-focus="ticket"><span>📜</span><span data-sws-basket>0</span></button>
        </div>

        <!-- Top-Right Toolbar -->
        <div class="sws__hud-tr">
          <button type="button" class="sws__tool sws__tool--pos" data-sws-pos title="Drag & position robot arms, buildable objects, and furniture">
            <span>✋</span><span>Position</span>
          </button>
          <button type="button" class="sws__tool" data-sws-mood data-sws-hud title="Cycle spotlight lighting mood">
            <span data-sws-mood-icon>🌈</span>
          </button>
          <button type="button" class="sws__tool is-on" data-sws-pins-btn data-sws-hud title="Toggle 3D station pins">
            <span>📍</span>
          </button>
          <button type="button" class="sws__tool" data-sws-sfx data-sws-hud title="Toggle sound effects">
            <span data-sws-sfx-icon>🔇</span>
          </button>
          <button type="button" class="sws__tool" data-sws-fs title="Toggle fullscreen (F)">
            <span>⛶</span>
          </button>
        </div>

        <!-- Live Position Mode Bar (shown when ✋ Position is active) -->
        <div class="sws__posbar" data-sws-posbar hidden>
          <div class="sws__posbar-top">
            <span class="sws__posbar-label" data-sws-pos-label>✋ Drag arm / buildable · R rotate</span>
            <div class="sws__posbar-picks" aria-label="Quick-select movable arm or buildable object">
              ${MOVABLE_SHORTCUTS.map((m) => `<button type="button" class="sws__pospick" data-sws-pick="${m.id}">${esc(m.label)}</button>`).join('')}
            </div>
            <div class="sws__posbar-acts">
              <button type="button" class="sws__posbtn" data-sws-pos-rot title="Rotate selected 45° (R)">↻</button>
              <button type="button" class="sws__posbtn sws__posbtn--save" data-sws-pos-save title="Save custom layout">💾</button>
              <button type="button" class="sws__posbtn" data-sws-pos-reset title="Reset all positions">↺</button>
              <button type="button" class="sws__posbtn sws__posbtn--done" data-sws-pos-done>✓ Done</button>
            </div>
          </div>
        </div>

        <!-- Contextual Station Drawer -->
        <aside class="sws__drawer" data-sws-drawer hidden aria-label="Workshop station details">
          <div class="sws__drawer-head">
            <span class="sws__drawer-badge" data-sws-drawer-badge>STATION</span>
            <button type="button" class="sws__drawer-close" data-sws-drawer-close aria-label="Close panel">×</button>
          </div>
          <h3 class="sws__drawer-title" data-sws-drawer-title></h3>
          <p class="sws__drawer-desc" data-sws-drawer-desc></p>
          <div class="sws__drawer-body" data-sws-drawer-body></div>
        </aside>

        <div class="sws__toast" data-sws-toast hidden role="status" aria-live="polite"></div>

        <!-- Bottom Camera Dock (with 0° Front view!) -->
        <div class="sws__dock-wrap" data-sws-hud data-sws-dock-wrap>
          <div class="sws__dock" role="toolbar" aria-label="Workshop camera presets">
            <button type="button" class="sws__cam" data-sws-cam="front0" title="0° straight-on front angle (Key 0)">🎯 <span>0°</span></button>
            <button type="button" class="sws__cam is-on" data-sws-cam="overview" title="Isometric Overview (Key 1)">🏠 <span>Overview</span></button>
            <button type="button" class="sws__cam" data-sws-cam="arms" title="Dual Robot Arms table (Key 2)">🤖 <span>Arms</span></button>
            <button type="button" class="sws__cam" data-sws-cam="blueprints" title="Blueprint Study Desk (Key 3)">📐 <span>Desk</span></button>
            <button type="button" class="sws__cam" data-sws-cam="ticket" title="Golden Ticket Press (Key 4)">🎫 <span>Ticket</span></button>
            <button type="button" class="sws__cam" data-sws-cam="follow" title="Follow BenchBot (Key 5)">🧭 <span>Bot</span></button>
          </div>
        </div>
      </div>

      <!-- RIGHT: Compact Public AssetBench Shop Gadget (exact preserved 336px dimensions) -->
      <aside class="sws-paycard" data-paycard aria-label="AssetBench Shop Gadget"></aside>
    </div>
  `;

  const wrap = slot.querySelector('[data-sws]');
  const stage = slot.querySelector('[data-sws-stage]');
  const loaderEl = slot.querySelector('[data-sws-loader]');
  const barEl = slot.querySelector('[data-sws-bar]');
  const loaderMsg = slot.querySelector('[data-sws-loader-msg]');
  const pinsLayer = slot.querySelector('[data-sws-pins]');
  const drawer = slot.querySelector('[data-sws-drawer]');
  const drawerBadge = slot.querySelector('[data-sws-drawer-badge]');
  const drawerTitle = slot.querySelector('[data-sws-drawer-title]');
  const drawerDesc = slot.querySelector('[data-sws-drawer-desc]');
  const drawerBody = slot.querySelector('[data-sws-drawer-body]');
  const toastEl = slot.querySelector('[data-sws-toast]');
  const botStateEl = slot.querySelector('[data-sws-bot-state]');
  const arm0El = slot.querySelector('[data-sws-arm-0]');
  const arm1El = slot.querySelector('[data-sws-arm-1]');
  const basketEl = slot.querySelector('[data-sws-basket]');
  const posBtn = slot.querySelector('[data-sws-pos]');
  const posBar = slot.querySelector('[data-sws-posbar]');
  const posLabel = slot.querySelector('[data-sws-pos-label]');
  const dockWrap = slot.querySelector('[data-sws-dock-wrap]');

  // Upgraded Public AssetBench Shop Gadget inside `.sws-paycard`
  const payCard = slot.querySelector('[data-paycard]');

  const showToast = (msg) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    toastEl.classList.add('is-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-in');
      setTimeout(() => { if (!toastEl.classList.contains('is-in')) toastEl.hidden = true; }, 220);
    }, 3200);
  };

  function triggerPrintOrder(explicit = null) {
    if (!room) return null;
    const first = SHOP_PRODUCTS[0];
    const label = explicit?.name || first.shortName;
    const price = explicit?.price || `£${first.priceGbp}`;
    const code = `#AB-${orderCounter++}`;
    room.receiveJob({
      id: `studio-order-${Date.now()}-${orderCounter}`,
      ts: Date.now(),
      ticket: code,
      toolName: label,
      buyer: 'Studio Client',
      price,
    });
    sfx.ticket();
    showToast(`🎫 Printing ${code} · ${label} (${price}) — BenchBot heading to Blueprint Desk!`);
    return { code, label, price };
  }

  unmountGadget = mountShopGadget(payCard, {
    onOrderQueued: ({ product }) => {
      triggerPrintOrder({ name: product.shortName, price: `£${product.priceGbp}` });
    },
  });

  if (opts.comingSoon) {
    wrap.classList.add('is-coming-soon');
    slot.querySelector('[data-sws-loader]')?.setAttribute('hidden', '');
    wrap.insertAdjacentHTML('beforeend', `
      <div class="vlt-workshop-soon sws__soon" role="note">
        <div class="vlt-workshop-soon__card">
          <p class="vlt-eyebrow vlt-eyebrow--free">🤖 Robot Lair · New game</p>
          <h2>Coming soon</h2>
          <p>BenchBot, the golden ticket press and the dual 6-axis robot arms are getting their finishing touches. Playable in your browser shortly.</p>
        </div>
      </div>`);
    return () => { unmountGadget(); };
  }

  if (!canWebGL) {
    loaderMsg.textContent = 'WebGL is unavailable in this browser — use the Studio Order Card alongside to book a job.';
    barEl.style.width = '100%';
    return () => {};
  }

  // Create projected 3D hotspot pins
  const pinEls = new Map();
  for (const h of HOTSPOTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sws__pin';
    btn.dataset.pinId = h.id;
    btn.innerHTML = `<span class="sws__pin-ring"></span><span class="sws__pin-icon">${h.icon}</span><span class="sws__pin-label">${esc(h.label)}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (moveMode) return;
      openStation(h.id, true);
    });
    pinsLayer.append(btn);
    pinEls.set(h.id, { cfg: h, el: btn });
  }

  function setActiveCamBtn(id) {
    wrap.querySelectorAll('[data-sws-cam]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.swsCam === id);
    });
  }

  function flyToPreset(preset) {
    if (!room?.model) return;
    sfx.cam();
    setActiveCamBtn(preset);
    if (preset === 'follow') {
      room.setFollowBot(true);
      showToast('🧭 Following BenchBot — drag anytime to orbit');
      return;
    }
    room.setFollowBot(false);
    const box = new THREE.Box3().setFromObject(room.model);
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const r = s.length() / 2;

    if (preset === 'front0') {
      // Exact 0° straight-on front view (azimuth = 0°, low architectural elevation 11°)
      const dist = r / Math.sin(THREE.MathUtils.degToRad(room.camera.fov / 2)) * 0.78;
      const el = THREE.MathUtils.degToRad(11);
      room.flyTo(
        new THREE.Vector3(c.x, c.y + dist * Math.sin(el), c.z + dist * Math.cos(el)),
        c.clone().add(new THREE.Vector3(0, -s.y * 0.04, 0)),
        0.75,
      );
      return;
    }
    if (preset === 'overview') {
      const dist = r / Math.sin(THREE.MathUtils.degToRad(room.camera.fov / 2)) * 0.80;
      const el = THREE.MathUtils.degToRad(36);
      const yaw = THREE.MathUtils.degToRad(40);
      room.flyTo(
        new THREE.Vector3(c.x + dist * Math.cos(el) * Math.sin(yaw), c.y + dist * Math.sin(el), c.z + dist * Math.cos(el) * Math.cos(yaw)),
        c,
        0.75,
      );
      return;
    }
    if (preset === 'arms') {
      const wb1 = room.getStationBounds('workbench-1');
      const target = wb1 ? wb1.center.clone().add(new THREE.Vector3(0, r * 0.05, 0)) : c.clone().add(new THREE.Vector3(0, -s.y * 0.14, -s.z * 0.1));
      room.flyTo(target.clone().add(new THREE.Vector3(r * 0.24, r * 0.34, r * 0.42)), target, 0.8);
      return;
    }
    if (preset === 'blueprints') {
      const wb2 = room.getStationBounds('workbench-2');
      const target = wb2 ? wb2.center.clone().add(new THREE.Vector3(0, r * 0.03, 0)) : c.clone().add(new THREE.Vector3(0, -s.y * 0.14, s.z * 0.12));
      room.flyTo(target.clone().add(new THREE.Vector3(r * 0.22, r * 0.32, r * 0.38)), target, 0.8);
      return;
    }
    if (preset === 'ticket') {
      const tm = room.getStationBounds('golden-ticket-machine');
      const target = tm ? tm.center.clone().add(new THREE.Vector3(0, -r * 0.04, 0)) : c.clone().add(new THREE.Vector3(-s.x * 0.35, 0, -s.z * 0.2));
      room.flyTo(target.clone().add(new THREE.Vector3(r * 0.48, r * 0.16, r * 0.30)), target, 0.8);
      return;
    }
    if (preset === 'lounge') {
      const ch = room.getStationBounds('lounge-side-table') || room.getStationBounds('lounge-chair-a');
      const target = ch ? ch.center.clone().add(new THREE.Vector3(0, r * 0.03, 0)) : c.clone().add(new THREE.Vector3(-s.x * 0.2, -s.y * 0.2, s.z * 0.35));
      room.flyTo(target.clone().add(new THREE.Vector3(r * 0.36, r * 0.28, r * 0.40)), target, 0.8);
      return;
    }
    if (preset === 'board') {
      const led = room.getStationBounds('led-ticker');
      const target = led ? led.center.clone() : c.clone().add(new THREE.Vector3(s.x * 0.15, s.y * 0.12, -s.z * 0.4));
      room.flyTo(target.clone().add(new THREE.Vector3(r * 0.14, r * 0.10, r * 0.68)), target, 0.8);
    }
  }

  function setPositionMode(on) {
    moveMode = Boolean(on);
    room?.setMoveMode?.(moveMode);
    if (room?.moveToolbar) room.moveToolbar.style.display = 'none'; // use our integrated game toolbar instead
    posBtn.classList.toggle('is-on', moveMode);
    posBar.hidden = !moveMode;
    dockWrap.hidden = moveMode;
    pinsLayer.hidden = moveMode || hudHidden || !pinsVisible;
    if (moveMode) {
      closeDrawer();
      showToast('✋ Position Mode ON — click & drag any arm, buildable pedestal/tray, or prop');
    } else {
      room?.selectItem?.(null);
      room?.recomputeArmRigs?.();
      showToast('✓ Layout locked — robot arms synced to new positions');
    }
  }

  function renderDrawer(stationId) {
    const tel = room?.getTelemetry?.() ?? { bot: null, arms: [], basketScrolls: 0 };
    if (stationId === 'arms') {
      const a0 = tel.arms[0];
      const a1 = tel.arms[1];
      drawerBadge.textContent = 'DEDICATED ARMS BENCH';
      drawerTitle.textContent = 'Dual Robotic Assembly Bench';
      drawerDesc.textContent = 'Both 6-axis robot arms and their buildable objects share the rear bench so the front desk stays clear for blueprints.';
      drawerBody.innerHTML = `
        <div class="sws__stats">
          <div><span>Arm 1 · ${a0?.variant === 'hover-drone' ? 'Hover-Drone' : 'Quantum Core'}</span><b>${a0?.totalParts ? `${a0.builtCount}/${a0.totalParts} parts${a0.showcaseActive ? ' · ✨' : ''}` : 'Active'}</b></div>
          <div><span>Arm 2 · ${a1?.variant === 'quantum-core' ? 'Quantum Core' : 'Hover-Drone'}</span><b>${a1?.totalParts ? `${a1.builtCount}/${a1.totalParts} parts${a1.showcaseActive ? ' · ✨' : ''}` : 'Active'}</b></div>
        </div>
        <div class="sws__drawer-acts">
          <button type="button" class="sws__cta sws__cta--primary" data-sws-open-pos>✋ Reposition Arms &amp; Buildables</button>
          <a class="sws__cta" href="#vlt-characters">🧊 Browse Shop 3D Models</a>
        </div>
      `;
      drawerBody.querySelector('[data-sws-open-pos]')?.addEventListener('click', () => setPositionMode(true));
    } else if (stationId === 'blueprints') {
      drawerBadge.textContent = 'DEDICATED BLUEPRINT DESK';
      drawerTitle.textContent = 'Front Blueprint Study Table';
      drawerDesc.textContent = 'Kept completely clear for BenchBot to unfold architect-blue job scrolls printed from the golden ticket press.';
      drawerBody.innerHTML = `
        <div class="sws__drawer-acts">
          <button type="button" class="sws__cta sws__cta--primary" data-sws-bp-study>📜 Unfold Blueprint Now</button>
          <button type="button" class="sws__cta" data-sws-bp-print>🎫 Print Current Job Order</button>
        </div>
      `;
      drawerBody.querySelector('[data-sws-bp-study]')?.addEventListener('click', () => {
        sfx.bot();
        room?.commandBot?.('study');
        showToast('📜 BenchBot is unfolding a blueprint on the dedicated front desk!');
      });
      drawerBody.querySelector('[data-sws-bp-print]')?.addEventListener('click', () => triggerPrintOrder());
    } else if (stationId === 'ticket') {
      drawerBadge.textContent = 'GOLDEN ORDER PRESS';
      drawerTitle.textContent = 'Blueprint Ticket Machine';
      drawerDesc.textContent = 'Select any Studio Job in the payment card beside the workshop and print its real architect-blue scroll into the basket.';
      drawerBody.innerHTML = `
        <div class="sws__drawer-acts">
          <button type="button" class="sws__cta sws__cta--primary" data-sws-drawer-print>🎫 Print Selected Studio Job</button>
        </div>
      `;
      drawerBody.querySelector('[data-sws-drawer-print]')?.addEventListener('click', () => triggerPrintOrder());
    } else if (stationId === 'bot') {
      const st = BOT_STATE_LABELS[tel.bot?.state] || 'On duty';
      drawerBadge.textContent = 'AUTONOMOUS WORKSHOP BOT';
      drawerTitle.textContent = 'AssetBench Bot';
      drawerDesc.textContent = `Currently: ${st}. Command him to study a blueprint on the front desk, take a break in the lounge, or emote.`;
      drawerBody.innerHTML = `
        <div class="sws__cmd-grid">
          <button type="button" class="sws__cmd" data-sws-bot-cmd="study">📜 Study Desk</button>
          <button type="button" class="sws__cmd" data-sws-bot-cmd="sit">🪑 Sit Lounge</button>
          <button type="button" class="sws__cmd" data-sws-bot-cmd="wave">👋 Wave</button>
          <button type="button" class="sws__cmd" data-sws-bot-cmd="patrol">🚶 Patrol</button>
        </div>
        <div class="sws__drawer-acts">
          <button type="button" class="sws__cta sws__cta--primary" data-sws-bot-follow>🧭 Follow Bot Cam</button>
        </div>
      `;
      drawerBody.querySelectorAll('[data-sws-bot-cmd]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sfx.bot();
          room?.commandBot?.(btn.dataset.swsBotCmd);
          showToast(`🤖 BenchBot: ${btn.textContent.trim()}`);
        });
      });
      drawerBody.querySelector('[data-sws-bot-follow]')?.addEventListener('click', () => flyToPreset('follow'));
    } else if (stationId === 'lounge') {
      drawerBadge.textContent = 'CREATOR LOUNGE';
      drawerTitle.textContent = 'Studio Lounge Chairs';
      drawerDesc.textContent = 'Calibrated GLB seating where BenchBot rests between orders.';
      drawerBody.innerHTML = `
        <div class="sws__drawer-acts">
          <button type="button" class="sws__cta sws__cta--primary" data-sws-send-sit>🪑 Send BenchBot to Sit</button>
          <a class="sws__cta" href="/pricing">✦ Full Access · £7.99/mo →</a>
        </div>
      `;
      drawerBody.querySelector('[data-sws-send-sit]')?.addEventListener('click', () => {
        sfx.bot();
        room?.commandBot?.('sit');
        showToast('🪑 BenchBot is heading to the lounge chairs!');
      });
    } else if (stationId === 'board') {
      drawerBadge.textContent = 'LIVE JOBS BOARD';
      drawerTitle.textContent = 'Shop Arrivals LED Ticker';
      drawerDesc.textContent = 'Streams live Studio Production services, Shop 3D models, and active workshop orders.';
      drawerBody.innerHTML = `
        <div class="sws__drawer-acts">
          <a class="sws__cta sws__cta--primary" href="#vlt-characters">🧊 Jump to 3D Models</a>
          <a class="sws__cta" href="#vlt-colouring">🖍 Free Colouring Pages</a>
        </div>
      `;
    }
  }

  function openStation(stationId, fly = true) {
    if (moveMode) return;
    activeStation = stationId;
    sfx.click();
    renderDrawer(stationId);
    drawer.hidden = false;
    wrap.querySelectorAll('.sws__pin').forEach((p) => p.classList.toggle('is-active', p.dataset.pinId === stationId));
    if (fly) {
      const presetMap = { arms: 'arms', blueprints: 'blueprints', ticket: 'ticket', bot: 'follow', lounge: 'lounge', board: 'board' };
      if (presetMap[stationId]) flyToPreset(presetMap[stationId]);
    }
  }

  function closeDrawer() {
    activeStation = null;
    drawer.hidden = true;
    wrap.querySelectorAll('.sws__pin').forEach((p) => p.classList.remove('is-active'));
  }

  let hudAccum = 0;
  const projVec = new THREE.Vector3();
  function onFrame(dt) {
    if (!room?.model) return;

    if (pinsVisible && !hudHidden && !moveMode && room.isWorkshopReady) {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      for (const { cfg, el } of pinEls.values()) {
        const b = room.getStationBounds(cfg.anchorId);
        if (!b || !w || !h) { el.style.opacity = '0'; continue; }
        projVec.set(b.center.x, b.box.max.y + cfg.yLift * 0.5, b.center.z);
        projVec.project(room.camera);
        if (projVec.z > 1 || projVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        const x = (projVec.x * 0.5 + 0.5) * w;
        const y = (-projVec.y * 0.5 + 0.5) * h;
        const inView = x > 28 && x < w - 28 && y > 36 && y < h - 44;
        el.style.opacity = inView ? '1' : '0';
        el.style.pointerEvents = inView ? 'auto' : 'none';
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }

    hudAccum += dt;
    if (hudAccum >= 0.25) {
      hudAccum = 0;
      const tel = room.getTelemetry();
      if (tel.bot && botStateEl) {
        botStateEl.textContent = BOT_STATE_LABELS[tel.bot.state] || 'On duty';
      }
      if (tel.arms[0]?.totalParts && arm0El) {
        const a = tel.arms[0];
        arm0El.textContent = a.showcaseActive ? '✨' : `${a.builtCount}/${a.totalParts}`;
      }
      if (tel.arms[1]?.totalParts && arm1El) {
        const a = tel.arms[1];
        arm1El.textContent = a.showcaseActive ? '✨' : `${a.builtCount}/${a.totalParts}`;
      }
      if (basketEl) {
        const n = tel.basketScrolls + tel.queuedJobs + (tel.printing ? 1 : 0);
        basketEl.textContent = tel.printing ? 'Print…' : String(n);
      }
      if (moveMode && posLabel) {
        const sel = room.selectedItem;
        posLabel.textContent = sel
          ? `✋ Selected: ${sel.id} — drag to move · R to rotate 45°`
          : '✋ Position Mode · Click & drag any arm, buildable pedestal/tray, or prop';
        wrap.querySelectorAll('[data-sws-pick]').forEach((b) => {
          b.classList.toggle('is-on', sel?.id === b.dataset.swsPick);
        });
      }
    }
  }

  room = new LiveRoom(stage, {
    ...WORKSHOP_CONFIG,
    onProgress: ({ pct, label }) => {
      if (disposed) return;
      barEl.style.width = `${Math.max(8, pct)}%`;
      if (label) loaderMsg.textContent = label;
    },
    onReady: (lr) => {
      if (disposed) return;
      barEl.style.width = '100%';
      loaderMsg.textContent = 'Workshop online!';
      lr.board?.setListings?.(tickerFeed);
      setTimeout(() => {
        if (disposed) return;
        loaderEl.classList.add('is-done');
        setTimeout(() => { if (!disposed) loaderEl.hidden = true; }, 420);
      }, 200);
      // Welcome blueprint scroll 2s after boot so visitors see BenchBot use the dedicated front blueprint desk
      lr.later(2.0, () => {
        if (disposed || lr.countBasketScrolls() > 0 || lr.ticketMachine?.job) return;
        const first = STUDIO_JOBS[0];
        lr.receiveJob({
          id: `welcome-${Date.now()}`,
          ts: Date.now(),
          ticket: '#AB-100',
          toolName: first.shortName,
          buyer: 'Studio Live',
          price: `£${first.basePrice}`,
        });
      });
    },
    onFrame,
  });

  wrap.__shopWorkshop = { room, flyToPreset, triggerPrintOrder, openStation, setPositionMode };

  // Direct 3D clicking (only when NOT in Position Mode)
  let downPos = null;
  let lastHoverCheck = 0;
  const stationForItemId = (itemId) => HOTSPOTS.find((h) => h.targetIds.includes(itemId))?.id || null;

  const onCanvasPointerDown = (e) => {
    if (moveMode || e.button !== 0) return;
    downPos = { x: e.clientX, y: e.clientY };
  };
  const onCanvasPointerUp = (e) => {
    if (moveMode || !downPos || e.button !== 0) return;
    const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (dist > 6) return;
    const hitId = room?.pickStation?.(e.clientX, e.clientY);
    if (!hitId) return;
    const stationId = stationForItemId(hitId);
    if (!stationId) return;
    if (hitId === 'golden-ticket-machine') {
      triggerPrintOrder();
      openStation('ticket', false);
    } else {
      openStation(stationId, true);
    }
  };
  const onCanvasPointerMove = (e) => {
    if (moveMode) return;
    const now = performance.now();
    if (now - lastHoverCheck < 90) return;
    lastHoverCheck = now;
    if (!room?.isWorkshopReady) return;
    const hitId = room.pickStation(e.clientX, e.clientY);
    room.canvas.style.cursor = hitId && stationForItemId(hitId) ? 'pointer' : 'grab';
  };
  room.canvas.addEventListener('pointerdown', onCanvasPointerDown);
  room.canvas.addEventListener('pointerup', onCanvasPointerUp);
  room.canvas.addEventListener('pointermove', onCanvasPointerMove);

  // Wire HUD controls
  wrap.querySelectorAll('[data-sws-cam]').forEach((btn) => {
    btn.addEventListener('click', () => flyToPreset(btn.dataset.swsCam));
  });
  wrap.querySelectorAll('[data-sws-focus]').forEach((btn) => {
    btn.addEventListener('click', () => openStation(btn.dataset.swsFocus, true));
  });
  wrap.querySelector('[data-sws-drawer-close]')?.addEventListener('click', closeDrawer);

  posBtn?.addEventListener('click', () => setPositionMode(!moveMode));
  wrap.querySelector('[data-sws-pos-done]')?.addEventListener('click', () => setPositionMode(false));
  wrap.querySelector('[data-sws-pos-rot]')?.addEventListener('click', () => {
    if (!room?.selectedItem) { showToast('Click an arm or buildable object first to rotate it'); return; }
    room.rotateSelected(Math.PI / 4);
    sfx.click();
  });
  wrap.querySelector('[data-sws-pos-save]')?.addEventListener('click', () => {
    room?.saveLayout?.();
    room?.recomputeArmRigs?.();
    sfx.click();
    showToast('💾 Saved custom workshop layout in this browser');
  });
  wrap.querySelector('[data-sws-pos-reset]')?.addEventListener('click', () => {
    room?.resetSavedLayout?.();
    sfx.click();
    showToast('↺ Reset all arms & buildable stations to default spots');
  });
  wrap.querySelectorAll('[data-sws-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = room?.placedItems?.find((it) => it.id === btn.dataset.swsPick);
      if (target) {
        room.selectItem(target);
        sfx.click();
        showToast(`Selected ${btn.textContent} — drag on the table or press R to rotate`);
      }
    });
  });

  wrap.querySelector('[data-sws-mood]')?.addEventListener('click', () => {
    moodIdx = (moodIdx + 1) % LIGHT_MOODS.length;
    const m = LIGHT_MOODS[moodIdx];
    room?.setWallLightMood?.(m);
    const mi = wrap.querySelector('[data-sws-mood-icon]');
    if (mi) mi.textContent = m.icon;
    sfx.click();
    showToast(`${m.icon} Studio lighting: ${m.label}`);
  });

  const pinsBtn = wrap.querySelector('[data-sws-pins-btn]');
  pinsBtn?.addEventListener('click', () => {
    pinsVisible = !pinsVisible;
    pinsBtn.classList.toggle('is-on', pinsVisible);
    pinsLayer.hidden = !pinsVisible || moveMode;
    sfx.click();
  });

  const sfxBtn = wrap.querySelector('[data-sws-sfx]');
  sfxBtn?.addEventListener('click', () => {
    const on = sfx.toggle();
    sfxBtn.classList.toggle('is-on', on);
    wrap.querySelector('[data-sws-sfx-icon]').textContent = on ? '🔊' : '🔇';
  });

  const fsBtn = wrap.querySelector('[data-sws-fs]');
  const toggleFs = () => {
    if (document.fullscreenElement === wrap) document.exitFullscreen?.().catch(() => {});
    else wrap.requestFullscreen?.().catch(() => {});
  };
  fsBtn?.addEventListener('click', toggleFs);
  const onFsChange = () => {
    const isFs = document.fullscreenElement === wrap;
    wrap.classList.toggle('is-fullscreen', isFs);
    fsBtn?.classList.toggle('is-on', isFs);
  };
  document.addEventListener('fullscreenchange', onFsChange);

  const onKeyDown = (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
    const isActive = document.fullscreenElement === wrap || wrap.contains(document.activeElement) || wrap.matches(':hover');
    if (!isActive) return;

    if (e.key === 'Escape') {
      if (moveMode) { setPositionMode(false); return; }
      if (activeStation) { closeDrawer(); return; }
    }
    if (moveMode) return;
    if (e.key === '0') { flyToPreset('front0'); return; }
    if (e.key === '1') { flyToPreset('overview'); return; }
    if (e.key === '2') { flyToPreset('arms'); return; }
    if (e.key === '3') { flyToPreset('blueprints'); return; }
    if (e.key === '4') { flyToPreset('ticket'); return; }
    if (e.key === '5') { flyToPreset('follow'); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFs(); return; }
    if (e.key === 'h' || e.key === 'H') {
      hudHidden = !hudHidden;
      wrap.classList.toggle('is-hud-hidden', hudHidden);
      pinsLayer.hidden = hudHidden || !pinsVisible || moveMode;
    }
  };
  window.addEventListener('keydown', onKeyDown);

  let observer = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      const visible = entries.some((en) => en.isIntersecting);
      room?.setPaused?.(!visible && document.fullscreenElement !== wrap);
    }, { rootMargin: '140px' });
    observer.observe(wrap);
  }

  return () => {
    disposed = true;
    unmountGadget();
    clearTimeout(toastTimer);
    observer?.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('fullscreenchange', onFsChange);
    room?.canvas?.removeEventListener('pointerdown', onCanvasPointerDown);
    room?.canvas?.removeEventListener('pointerup', onCanvasPointerUp);
    room?.canvas?.removeEventListener('pointermove', onCanvasPointerMove);
    room?.dispose?.();
    room = null;
  };
}
