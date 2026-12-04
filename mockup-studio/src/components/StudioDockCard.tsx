import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Coffee,
  Contrast,
  Download,
  Eye,
  FolderArchive,
  Frame,
  Grid2x2,
  Image as ImageIcon,
  Loader2,
  Lock,
  Minus,
  Move,
  Pause,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Square,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { BACKDROP_MAP, BACKDROP_SCENES, BackdropId } from '../data/backdrops';
import { PRODUCTS } from '../data/catalog';
import {
  ColorSwatch,
  DesignAsset,
  PlacementConfig,
  ProductId,
  ProductSpec,
} from '../types';
import { FisheyeLensOrb } from './FisheyeLensOrb';
import {
  CameraPreset,
  HoodieViewMode,
  ShadowDepthPreset,
  SinglePhotoViewMode,
  ThreeMockupStage,
  ThreeMockupStageHandle,
  TShirtViewMode,
} from './ThreeMockupStage';

interface StudioDockCardProps {
  stageRef: React.RefObject<ThreeMockupStageHandle | null>;
  brandLogoSrc: string;
  onUploadBrandLogo: (file: File) => void;
  tshirtViewMode: TShirtViewMode;
  onSelectTShirtViewMode: (mode: TShirtViewMode) => void;
  hoodieViewMode: HoodieViewMode;
  onSelectHoodieViewMode: (mode: HoodieViewMode) => void;
  capViewMode: SinglePhotoViewMode;
  onSelectCapViewMode: (mode: SinglePhotoViewMode) => void;
  toteViewMode: SinglePhotoViewMode;
  onSelectToteViewMode: (mode: SinglePhotoViewMode) => void;
  shadowDepth: ShadowDepthPreset;
  onCycleShadowDepth: () => void;
  backdropId: BackdropId;
  onSelectBackdrop: (id: BackdropId) => void;
  isTightEmbed?: boolean;
  isToolMode?: boolean;
  onExportAllMockups?: () => void;
  isExportingAll?: boolean;
  exportAllProgress?: string;
  movePrintMode: boolean;
  onToggleMovePrint: () => void;
  activeCamera: CameraPreset;
  onSelectCamera: (preset: CameraPreset) => void;
  autoSpin: boolean;
  onToggleSpin: () => void;
  onExportSnapshot: () => void;
  designs: DesignAsset[];
  selectedDesignId: string;
  onSelectDesign: (id: string) => void;
  onUploadFiles: (files: FileList) => void;
  onDeleteDesign: (id: string) => void;
  /** Remove background from an uploaded design (strength 1 or 2) / undo it (3 Dec 2026). */
  onRemoveBackground: (id: string, strength?: number) => void;
  onRestoreBackground: (id: string) => void;
  bgBusy: boolean;
  bgNote: string;
  isOwnerMode: boolean;
  onRequestOwnerUnlock: () => void;
  onExitOwnerMode: () => void;
  selectedProductId: ProductId;
  onSelectProduct: (id: ProductId) => void;
  activeProduct: ProductSpec;
  activeSize: string;
  onSelectSize: (size: string) => void;
  swatches: ColorSwatch[];
  selectedSwatchId: string;
  onSelectSwatch: (id: string) => void;
  placement: PlacementConfig;
  onChangePlacement: (next: Partial<PlacementConfig>) => void;
  onResetPlacement: () => void;
  quantity: number;
  onChangeQuantity: (qty: number) => void;
  hasBulkDiscount: boolean;
  discountAmount: number;
  effectiveUnitPrice: number;
  totalPrice: number;
  upsellProducts: ProductSpec[];
  selectedAddons: ProductId[];
  onToggleAddon: (id: ProductId) => void;
  onOpenCheckout: () => void;
}

const CapIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-3.5 w-3.5 shrink-0"
    aria-hidden="true"
  >
    <path d="M4 15a8 8 0 0 1 16 0" />
    <path d="M3 15h14l4 2.2c.5.3.3 1.1-.3 1.2L15 19H5a2 2 0 0 1-2-2v-2Z" />
    <circle cx="12" cy="6.5" r="1" />
  </svg>
);

const PRODUCT_ICONS: Record<ProductId, React.ReactNode> = {
  tshirt: <Shirt className="h-3.5 w-3.5 shrink-0" />,
  hoodie: <Shirt className="h-3.5 w-3.5 shrink-0" />,
  cap: <CapIcon />,
  tote: <ShoppingBag className="h-3.5 w-3.5 shrink-0" />,
  mug: <Coffee className="h-3.5 w-3.5 shrink-0" />,
  phonecase: <Smartphone className="h-3.5 w-3.5 shrink-0" />,
  poster: <Frame className="h-3.5 w-3.5 shrink-0" />,
};

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'hero', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
];

const TSHIRT_SCENE_MODES: Array<{ id: TShirtViewMode; label: string }> = [
  { id: 'ghost', label: 'Ghost' },
  { id: 'hanger', label: 'Hanger' },
  { id: 'flat', label: 'Flat' },
  { id: 'orbit3d', label: '360° 3D' },
];

const HOODIE_SCENE_MODES: Array<{ id: HoodieViewMode; label: string }> = [
  { id: 'ghost', label: 'Ghost' },
  { id: 'hanger', label: 'Hanger' },
  { id: 'orbit3d', label: '360° 3D' },
];

const SINGLE_PHOTO_SCENE_MODES: Array<{ id: SinglePhotoViewMode; label: string }> = [
  { id: 'ghost', label: 'Studio' },
  { id: 'orbit3d', label: '360° 3D' },
];

export const StudioDockCard: React.FC<StudioDockCardProps> = ({
  stageRef,
  brandLogoSrc,
  onUploadBrandLogo,
  tshirtViewMode,
  onSelectTShirtViewMode,
  hoodieViewMode,
  onSelectHoodieViewMode,
  capViewMode,
  onSelectCapViewMode,
  toteViewMode,
  onSelectToteViewMode,
  shadowDepth,
  onCycleShadowDepth,
  backdropId,
  onSelectBackdrop,
  isTightEmbed = false,
  isToolMode = false,
  onExportAllMockups,
  isExportingAll = false,
  exportAllProgress = '',
  movePrintMode,
  onToggleMovePrint,
  activeCamera,
  onSelectCamera,
  autoSpin,
  onToggleSpin,
  onExportSnapshot,
  designs,
  selectedDesignId,
  onSelectDesign,
  onUploadFiles,
  onDeleteDesign,
  onRemoveBackground,
  onRestoreBackground,
  bgBusy,
  bgNote,
  isOwnerMode,
  onRequestOwnerUnlock,
  onExitOwnerMode,
  selectedProductId,
  onSelectProduct,
  activeProduct,
  activeSize,
  onSelectSize,
  swatches,
  selectedSwatchId,
  onSelectSwatch,
  placement,
  onChangePlacement,
  onResetPlacement,
  quantity,
  onChangeQuantity,
  hasBulkDiscount,
  discountAmount,
  effectiveUnitPrice,
  totalPrice,
  upsellProducts,
  selectedAddons,
  onToggleAddon,
  onOpenCheckout,
}) => {
  const [viewMode, setViewMode] = useState<'fisheye' | 'grid'>('fisheye');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [hoveredDesignId, setHoveredDesignId] = useState<string | null>(null);
  const [showBackdropPicker, setShowBackdropPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);

  const selectedIndex = Math.max(
    0,
    designs.findIndex((d) => d.id === selectedDesignId)
  );
  const selectedDesign = designs[selectedIndex] ?? designs[0];
  const hoveredPreviewDesign = useMemo(
    () => designs.find((d) => d.id === hoveredDesignId) ?? selectedDesign,
    [designs, hoveredDesignId, selectedDesign]
  );
  const hoveredPreviewIndex = Math.max(
    0,
    designs.findIndex((d) => d.id === hoveredPreviewDesign.id)
  );

  const dropdownRef = useRef<HTMLDivElement>(null);
  const backdropPickerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const brandLogoInputRef = useRef<HTMLInputElement>(null);

  // Close dropdown on outside click or Escape & clear hover preview state
  useEffect(() => {
    if (!dropdownOpen) {
      setHoveredDesignId(null);
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [dropdownOpen]);

  // Close scene backdrop tray on outside click or Escape
  useEffect(() => {
    if (!showBackdropPicker) return;
    const onDown = (e: MouseEvent) => {
      if (
        backdropPickerRef.current &&
        !backdropPickerRef.current.contains(e.target as Node)
      ) {
        setShowBackdropPicker(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowBackdropPicker(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showBackdropPicker]);

  const filteredDropdownDesigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return designs;
    return designs.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.collection.toLowerCase().includes(q)
    );
  }, [designs, searchQuery]);

  const activeSwatch =
    swatches.find((s) => s.id === selectedSwatchId) ?? swatches[0];

  const activeBackdrop = BACKDROP_MAP[backdropId] ?? BACKDROP_SCENES[0];

  return (
    <section
      aria-label="AssetBench.co.uk 3D Merch Mockup Card"
      className={`@container ab-unified-card relative ${
        isTightEmbed ? 'w-full' : 'ab-three-card-span'
      } rounded-[16px] p-3 sm:p-4 flex flex-col gap-3`}
    >
      {/* Vivid AssetBench Molten-Gold & Forge-Red Perimeter Flares */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-8 h-[2.5px] w-28 rounded-b-full bg-gradient-to-r from-amber-300 via-amber-400 to-transparent shadow-[0_0_16px_rgba(255,176,32,0.85)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-10 h-[2px] w-32 bg-gradient-to-r from-transparent via-[#EE3E38] to-transparent shadow-[0_0_14px_rgba(238,62,56,0.85)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-12 h-[2px] w-28 bg-gradient-to-r from-transparent via-[#EE3E38]/90 to-transparent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-12 h-[2px] w-36 bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_14px_rgba(255,176,32,0.8)]"
      />

      {/* ==================== CARD TOP BAR: ASSETBENCH + OUR MERCHANDISE + 7 PRODUCT TABS ==================== */}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div
          onDoubleClick={() => {
            if (!isOwnerMode) onRequestOwnerUnlock();
          }}
          title="AssetBench.co.uk — Our Merchandise"
          className="flex min-w-0 max-w-full items-center gap-2.5 sm:gap-3.5 select-none cursor-default"
        >
          <img
            src={brandLogoSrc}
            alt="AssetBench"
            referrerPolicy="no-referrer"
            className="h-8 sm:h-11 md:h-13 w-auto max-w-[38vw] sm:max-w-[235px] object-contain drop-shadow-[0_0_16px_rgba(255,176,32,0.3)] shrink-0"
          />
          <span className="h-7 sm:h-9 w-px bg-slate-700/80 shrink-0" aria-hidden="true" />
          <div className="flex flex-col leading-none min-w-0">
            {/* 22 Nov: scales down and may wrap on narrow screens (it was cut off at 390px) */}
            <span className="text-[15px] min-[400px]:text-lg sm:text-2xl font-black tracking-[0.02em] sm:tracking-[0.04em] text-white uppercase leading-tight break-words">
              Our Merchandise
            </span>
            <span className="mt-1 text-[10px] sm:text-xs font-mono font-semibold tracking-[0.12em] sm:tracking-[0.18em] text-amber-400 uppercase break-all">
              ASSETBENCH.CO.UK
            </span>
          </div>
        </div>

        {/* 7-Product Selector Tabs */}
        <div
          role="radiogroup"
          aria-label="Select Merchandise Product"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/90 bg-[#060A13] p-1"
        >
          {PRODUCTS.map((product) => {
            const active = product.id === selectedProductId;
            return (
              <button
                key={product.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectProduct(product.id)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'ab-teal-active text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <span className={active ? 'text-amber-300' : 'text-slate-400'}>
                  {PRODUCT_ICONS[product.id]}
                </span>
                <span>{product.shortName}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* ==================== 3-TOOLCARD-WIDE PANORAMIC BODY (14px assetbench.co.uk bento gap) ==================== */}
      <div className="grid grid-cols-1 @[680px]:grid-cols-2 @[940px]:grid-cols-[1.18fr_0.98fr_0.84fr] gap-[14px] items-stretch">
        {/* BAY 1 (Toolcard 1): EMBEDDED INTERACTIVE 3D THREE.JS VIEWPORT */}
        <div className="relative min-h-[300px] @[680px]:min-h-[370px] @[940px]:min-h-[360px] rounded-xl overflow-hidden border border-amber-400/25 bg-[#060A13] shadow-[inset_0_0_28px_rgba(0,0,0,0.72)]">
          {/* Corner Accent Lines */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-10 h-[2px] w-20 bg-gradient-to-r from-[#EE3E38] via-amber-500/70 to-transparent"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 z-10 h-[2px] w-24 bg-gradient-to-l from-amber-300 via-amber-500/65 to-transparent"
          />

          {/* Three.js Photorealistic Envato Displacement Studio & 3D PBR Stage */}
          <ThreeMockupStage
            ref={stageRef}
            productId={selectedProductId}
            tshirtViewMode={tshirtViewMode}
            hoodieViewMode={hoodieViewMode}
            capViewMode={capViewMode}
            toteViewMode={toteViewMode}
            shadowDepth={shadowDepth}
            backdropId={backdropId}
            movePrintMode={movePrintMode}
            design={selectedDesign}
            swatch={activeSwatch}
            placement={placement}
            onChangePlacement={onChangePlacement}
            autoSpin={autoSpin}
          />

          {/* Top-Left Product Title & Live Price Overlay (solid/rgba, zero backdrop-blur) */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-lg border border-slate-800/90 bg-[#080D16]/92 px-2.5 py-1.5">
            {/* 22 Nov: the selected product's label, not the page heading (the site's name strip says "Merch Studio") */}
            <p className="text-xs sm:text-sm font-bold text-white leading-tight">
              {activeProduct.displayName}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs tabular-nums">
              <span className="font-bold text-amber-400">
                £{effectiveUnitPrice.toFixed(2)}
              </span>
              {hasBulkDiscount && (
                <span className="text-[10px] text-slate-500 line-through">
                  £{activeProduct.price.toFixed(2)}
                </span>
              )}
              <span className="text-[10px] text-slate-400">
                · {activeSize} · {activeSwatch.name}
              </span>
            </div>
          </div>

          {/* Top-Right Compact Interaction Hint (22 Nov: hidden on the narrowest phones, where it covered the product label) */}
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 hidden min-[340px]:block rounded-md border border-amber-400/25 bg-[#080D16]/90 px-2 py-1 text-[9px] font-mono text-amber-200/90">
            {movePrintMode
              ? 'Drag to move art'
              : (selectedProductId === 'tshirt' && tshirtViewMode !== 'orbit3d') ||
                  (selectedProductId === 'hoodie' && hoodieViewMode !== 'orbit3d') ||
                  (selectedProductId === 'cap' && capViewMode !== 'orbit3d') ||
                  (selectedProductId === 'tote' && toteViewMode !== 'orbit3d')
                ? 'Studio Photo · Scroll zoom'
                : 'Drag to rotate 360° · Scroll zoom'}
          </div>

          {/* Bottom-Center Compact Scene / Camera Controls (solid/rgba, zero backdrop-blur) */}
          <div
            ref={backdropPickerRef}
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 max-w-[calc(100%-1rem)] flex flex-wrap items-center justify-center gap-1 rounded-lg border border-amber-400/25 bg-[#080D16]/94 px-1.5 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.82)]"
          >
            {showBackdropPicker && (
              <div
                role="listbox"
                aria-label="Lifestyle background scenes"
                className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-30 w-[332px] max-w-[calc(100vw-3rem)] rounded-xl border border-amber-400/45 bg-[#080D16]/96 p-2 shadow-[0_18px_48px_rgba(0,0,0,0.94)]"
              >
                <div className="mb-1.5 flex items-center justify-between px-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
                    Background Scene
                  </span>
                  <span className="font-mono text-[10px] text-amber-300">
                    {activeBackdrop.label}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {BACKDROP_SCENES.map((scene) => {
                    const active = scene.id === backdropId;
                    return (
                      <button
                        key={scene.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => onSelectBackdrop(scene.id)}
                        title={scene.label}
                        className={`group flex flex-col items-center gap-1 rounded-lg border p-1 transition-all cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-500/18 shadow-[0_0_12px_rgba(255,176,32,0.28)]'
                            : 'border-slate-800 bg-[#060A13] hover:border-slate-600'
                        }`}
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[5px] bg-[#060A13]">
                          {scene.src ? (
                            <img
                              src={scene.src}
                              alt={scene.label}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                            />
                          ) : (
                            <div
                              className="h-full w-full"
                              style={{
                                background:
                                  'radial-gradient(circle at 22% 24%, rgba(255,176,32,0.34), transparent 56%), radial-gradient(circle at 82% 76%, rgba(238,62,56,0.32), transparent 58%), #060A13',
                              }}
                            />
                          )}
                          {active && (
                            <span className="absolute top-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[#060A13]">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <span
                          className={`w-full truncate text-center text-[9px] font-semibold leading-none ${
                            active ? 'text-amber-200' : 'text-slate-300 group-hover:text-white'
                          }`}
                        >
                          {scene.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {selectedProductId === 'tshirt' ? (
              <>
                {TSHIRT_SCENE_MODES.map((mode) => {
                  const active = tshirtViewMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onSelectTShirtViewMode(mode.id)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
                {tshirtViewMode === 'orbit3d' && (
                  <>
                    <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={onToggleSpin}
                      title="Toggle 3D turntable rotation"
                      className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        autoSpin
                          ? 'bg-red-500/25 text-red-200 border border-red-400/65'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {autoSpin ? (
                        <Pause className="h-2.5 w-2.5 text-red-300" />
                      ) : (
                        <RotateCw className="h-2.5 w-2.5 text-amber-400" />
                      )}
                      Spin
                    </button>
                  </>
                )}
              </>
            ) : selectedProductId === 'hoodie' ? (
              <>
                {HOODIE_SCENE_MODES.map((mode) => {
                  const active = hoodieViewMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onSelectHoodieViewMode(mode.id)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
                {hoodieViewMode === 'orbit3d' && (
                  <>
                    <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={onToggleSpin}
                      title="Toggle 3D turntable rotation"
                      className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        autoSpin
                          ? 'bg-red-500/25 text-red-200 border border-red-400/65'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {autoSpin ? (
                        <Pause className="h-2.5 w-2.5 text-red-300" />
                      ) : (
                        <RotateCw className="h-2.5 w-2.5 text-amber-400" />
                      )}
                      Spin
                    </button>
                  </>
                )}
              </>
            ) : selectedProductId === 'cap' || selectedProductId === 'tote' ? (
              <>
                {SINGLE_PHOTO_SCENE_MODES.map((mode) => {
                  const currentMode =
                    selectedProductId === 'cap' ? capViewMode : toteViewMode;
                  const active = currentMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        selectedProductId === 'cap'
                          ? onSelectCapViewMode(mode.id)
                          : onSelectToteViewMode(mode.id)
                      }
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
                {(selectedProductId === 'cap' ? capViewMode : toteViewMode) === 'orbit3d' && (
                  <>
                    <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={onToggleSpin}
                      title="Toggle 3D turntable rotation"
                      className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        autoSpin
                          ? 'bg-red-500/25 text-red-200 border border-red-400/65'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {autoSpin ? (
                        <Pause className="h-2.5 w-2.5 text-red-300" />
                      ) : (
                        <RotateCw className="h-2.5 w-2.5 text-amber-400" />
                      )}
                      Spin
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                {CAMERA_PRESETS.map((preset) => {
                  const active = activeCamera === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectCamera(preset.id)}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  onClick={onToggleSpin}
                  title="Toggle 3D turntable rotation"
                  className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    autoSpin
                      ? 'bg-red-500/25 text-red-200 border border-red-400/65'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                  }`}
                >
                  {autoSpin ? (
                    <Pause className="h-2.5 w-2.5 text-red-300" />
                  ) : (
                    <RotateCw className="h-2.5 w-2.5 text-amber-400" />
                  )}
                  Spin
                </button>
              </>
            )}
            {((selectedProductId === 'tshirt' && tshirtViewMode === 'orbit3d') ||
              (selectedProductId === 'hoodie' && hoodieViewMode === 'orbit3d') ||
              (selectedProductId === 'cap' && capViewMode === 'orbit3d') ||
              (selectedProductId === 'tote' && toteViewMode === 'orbit3d') ||
              selectedProductId === 'mug' ||
              selectedProductId === 'phonecase' ||
              selectedProductId === 'poster') && (
              <>
                <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  onClick={onCycleShadowDepth}
                  title="Cycle 3D dynamic fabric shadow overlay depth (Soft · Studio · Deep)"
                  className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    shadowDepth === 'deep'
                      ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                  }`}
                >
                  <Contrast className="h-2.5 w-2.5 text-amber-400" />
                  {shadowDepth === 'soft'
                    ? 'Soft'
                    : shadowDepth === 'deep'
                      ? 'Deep'
                      : 'Shadow'}
                </button>
              </>
            )}
            <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
            {/* Lifestyle Background Scene Switcher */}
            <button
              type="button"
              onClick={() => setShowBackdropPicker((open) => !open)}
              aria-expanded={showBackdropPicker}
              aria-label="Choose lifestyle background scene"
              title={`Background scene: ${activeBackdrop.label}`}
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                showBackdropPicker || backdropId !== 'obsidian'
                  ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
              }`}
            >
              <ImageIcon className="h-2.5 w-2.5 text-amber-400" />
              <span>{backdropId === 'obsidian' ? 'Scene' : activeBackdrop.shortLabel}</span>
            </button>
            <button
              type="button"
              onClick={onToggleMovePrint}
              title="Toggle drag mode to move artwork on the product"
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                movePrintMode
                  ? 'bg-red-500/25 text-red-200 border border-red-400/65'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
              }`}
            >
              <Move className="h-2.5 w-2.5" />
              Move art
            </button>
            <button
              type="button"
              onClick={onExportSnapshot}
              title="Download studio snapshot PNG"
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:text-amber-200 hover:bg-slate-800/75 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Camera className="h-2.5 w-2.5 text-amber-400" />
              PNG
            </button>
          </div>
        </div>

        {/* BAY 2 (Toolcard 2): FISHEYE DESIGN LIBRARY + PRINT PLACEMENT */}
        <div className="flex flex-col justify-between gap-2.5 min-w-0 rounded-xl border border-slate-800/80 bg-[#0A101E]/75 p-3">
          {/* 1. YOUR DESIGNS Header + Dropdown + Fisheye/Grid + Step Arrows */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[11px] font-bold tracking-[0.14em] text-white uppercase whitespace-nowrap">
                YOUR DESIGNS
              </h2>
              <span className="font-mono text-[10px] text-amber-300/90 tabular-nums whitespace-nowrap">
                {selectedIndex + 1}/{designs.length}
              </span>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {/* Searchable Design Dropdown */}
              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  onClick={() => setDropdownOpen((o) => !o)}
                  aria-expanded={dropdownOpen}
                  aria-label="Design catalog dropdown"
                  className="flex h-7 items-center gap-1.5 rounded-lg border border-amber-500/35 bg-[#080D16] px-2 text-[11px] font-medium text-slate-200 hover:border-amber-400/75 transition-colors max-w-[144px] cursor-pointer"
                >
                  <img
                    src={selectedDesign.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={`h-4 w-4 rounded-xs object-contain p-[1px] shrink-0 ${
                      selectedDesign.thumbBg === 'light' ? 'bg-slate-200' : 'bg-[#090D16]'
                    }`}
                  />
                  <span className="truncate">{selectedDesign.name}</span>
                  <ChevronDown
                    className={`h-3 w-3 text-amber-400 shrink-0 transition-transform duration-150 ${
                      dropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {dropdownOpen && (
                  <div
                    onMouseLeave={() => setHoveredDesignId(null)}
                    className="absolute right-0 mt-1.5 z-50 w-[min(92vw,492px)] rounded-xl border border-amber-400/50 bg-[#0B101C] shadow-[0_22px_56px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col sm:flex-row"
                  >
                    {/* Live Hover Preview Box (left pane on desktop/tablet, compact top card on mobile) */}
                    <div className="sm:w-[228px] shrink-0 bg-[#070B14] border-b sm:border-b-0 sm:border-r border-slate-800/90 p-2.5 flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-2.5">
                      <div className="hidden sm:flex items-center justify-between gap-2">
                        <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-amber-400">
                          {hoveredDesignId && hoveredDesignId !== selectedDesignId
                            ? 'Hover Preview'
                            : 'Active Artwork'}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {String(hoveredPreviewIndex + 1).padStart(2, '0')} /{' '}
                          {String(designs.length).padStart(2, '0')}
                        </span>
                      </div>

                      <div
                        className={`relative h-20 w-20 sm:h-auto sm:w-full sm:aspect-square shrink-0 overflow-hidden rounded-lg border border-amber-400/25 p-1.5 shadow-[inset_0_0_24px_rgba(0,0,0,0.65)] ${
                          hoveredPreviewDesign.thumbBg === 'light'
                            ? 'bg-slate-100'
                            : 'bg-[#050811]'
                        }`}
                      >
                        <img
                          src={hoveredPreviewDesign.src}
                          alt={hoveredPreviewDesign.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain rounded-[4px]"
                        />
                      </div>

                      <div className="min-w-0 flex-1 sm:flex-initial space-y-1">
                        <p className="text-xs font-bold text-white leading-snug truncate">
                          {hoveredPreviewDesign.name}
                        </p>
                        <p className="text-[10px] text-amber-300/90 truncate">
                          {hoveredPreviewDesign.collection}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[9px] font-mono text-slate-400">
                          <span className="truncate">{hoveredPreviewDesign.dimensions}</span>
                          <span className="text-amber-400/90 whitespace-nowrap">
                            {hoveredPreviewDesign.id === selectedDesignId ? 'Selected' : 'Click to use'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Pane: Searchable 10-20+ Artwork Listings */}
                    <div className="flex-1 min-w-0 p-2 flex flex-col">
                      <div className="relative mb-1.5">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={`Browse ${designs.length} designs...`}
                          className="w-full rounded-lg border border-slate-700/80 bg-[#060A13] pl-8 pr-11 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                        />
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[9px] text-amber-300/80 tabular-nums">
                          {filteredDropdownDesigns.length}/{designs.length}
                        </span>
                      </div>

                      <div className="max-h-[340px] overflow-y-auto studio-scroll space-y-0.5 pr-1">
                        {filteredDropdownDesigns.map((design) => {
                          const active = design.id === selectedDesignId;
                          const hovered = design.id === hoveredDesignId;
                          const itemIndex = designs.findIndex((d) => d.id === design.id) + 1;
                          return (
                            <div
                              key={design.id}
                              onMouseEnter={() => setHoveredDesignId(design.id)}
                              className={`flex items-center justify-between gap-1.5 rounded-lg px-1.5 py-1 transition-colors ${
                                active
                                  ? 'bg-amber-500/20 border border-amber-400/60'
                                  : hovered
                                    ? 'bg-slate-800/90 border border-amber-400/35'
                                    : 'hover:bg-slate-800/75 border border-transparent'
                              }`}
                            >
                              <button
                                type="button"
                                onFocus={() => setHoveredDesignId(design.id)}
                                onClick={() => {
                                  onSelectDesign(design.id);
                                  setDropdownOpen(false);
                                }}
                                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <span className="font-mono text-[9px] text-slate-500 w-4 text-right shrink-0 tabular-nums">
                                  {String(itemIndex).padStart(2, '0')}
                                </span>
                                <img
                                  src={design.src}
                                  alt={design.name}
                                  referrerPolicy="no-referrer"
                                  className={`h-7 w-7 rounded-md object-contain p-0.5 shrink-0 ${
                                    design.thumbBg === 'light' ? 'bg-slate-200' : 'bg-[#060A13]'
                                  }`}
                                />
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`text-[11px] font-medium leading-tight truncate ${
                                      active || hovered ? 'text-amber-200' : 'text-slate-200'
                                    }`}
                                  >
                                    {design.name}
                                  </p>
                                  <p className="text-[9px] text-slate-400 truncate">
                                    {design.collection}
                                  </p>
                                </div>
                                {active && (
                                  <Check className="h-3 w-3 text-amber-400 shrink-0" />
                                )}
                              </button>
                              {design.isUploaded && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteDesign(design.id)}
                                  aria-label={`Remove ${design.name}`}
                                  className="p-1 text-slate-400 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {filteredDropdownDesigns.length === 0 && (
                          <p className="py-6 text-center text-[11px] text-slate-400">
                            No designs match &ldquo;{searchQuery}&rdquo;
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Fisheye Lens / Grid Switch */}
              <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#080D16] p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('fisheye')}
                  title="Circular optical fisheye lens browser"
                  className={`flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'fisheye'
                      ? 'bg-amber-500/22 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  Lens
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Thumbnail grid preview"
                  className={`flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-amber-500/22 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Grid2x2 className="h-3 w-3" />
                  Grid
                </button>
              </div>
            </div>
          </div>

          {/* 2. Circular Optical Fisheye Lens Orb (matching assetbench.co.uk homepage) OR Thumbnail Grid */}
          {viewMode === 'fisheye' ? (
            <FisheyeLensOrb
              designs={designs}
              selectedDesignId={selectedDesignId}
              onSelectDesign={onSelectDesign}
            />
          ) : (
            <div className="h-[224px] overflow-y-auto studio-scroll rounded-xl bg-[#060A13] border border-slate-800/80 p-1.5">
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {designs.map((design) => {
                  const isSelected = design.id === selectedDesignId;
                  return (
                    <div key={design.id} className="relative group">
                      <button
                        type="button"
                        onClick={() => onSelectDesign(design.id)}
                        className={`w-full rounded-lg p-1 text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#1A1B24] ring-2 ring-amber-400'
                            : 'bg-[#0B101B] border border-slate-800 hover:border-amber-400/60'
                        }`}
                      >
                        <div
                          className={`aspect-square w-full overflow-hidden rounded-md p-1 ${
                            design.thumbBg === 'light' ? 'bg-slate-200' : 'bg-[#090D16]'
                          }`}
                        >
                          <img
                            src={design.src}
                            alt={design.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <p
                          className={`mt-0.5 text-[9px] font-medium truncate ${
                            isSelected ? 'text-amber-200' : 'text-slate-300'
                          }`}
                        >
                          {design.name}
                        </p>
                      </button>
                      {design.isUploaded && (
                        <button
                          type="button"
                          onClick={() => onDeleteDesign(design.id)}
                          aria-label={`Delete ${design.name}`}
                          className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded bg-[#060A13] text-slate-300 hover:text-red-400 border border-slate-700 cursor-pointer"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Print Scale + Cutout + Reset (lives directly beneath Fisheye Lens in Bay 2) */}
          <div className="rounded-xl border border-slate-800/85 bg-[#080D16] px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <label
                  htmlFor="ab-slot-scale"
                  className="text-[10px] text-slate-400 whitespace-nowrap"
                >
                  Print Scale
                </label>
                <input
                  id="ab-slot-scale"
                  type="range"
                  min={0.6}
                  max={1.3}
                  step={0.02}
                  value={placement.scale}
                  onChange={(e) =>
                    onChangePlacement({ scale: parseFloat(e.target.value) })
                  }
                  className="studio-slider flex-1 min-w-[54px]"
                />
                <span className="font-mono text-[10px] text-amber-300 tabular-nums w-8 text-right">
                  {Math.round(placement.scale * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangePlacement({ cutout: !placement.cutout })}
                  title="Toggle background cutout vs native/framed artwork"
                  className="flex h-6 items-center gap-1 rounded-md border border-slate-700/80 bg-[#0B121D] px-1.5 text-[10px] font-medium text-amber-200 hover:border-amber-400/70 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {placement.cutout ? (
                    <>
                      <Scissors className="h-3 w-3" />
                      Cutout
                    </>
                  ) : (
                    <>
                      <Square className="h-3 w-3" />
                      Framed
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onResetPlacement}
                  aria-label="Reset artwork placement"
                  title="Reset artwork placement"
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-800 bg-[#0B121D] text-slate-400 hover:text-amber-200 hover:border-slate-600 transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/70">
              <span className="truncate">{selectedDesign.collection} · {selectedDesign.dimensions}</span>
              <span className="font-mono text-amber-300/85 whitespace-nowrap ml-2">
                {activeBackdrop.label}
              </span>
            </div>
          </div>

          {/* Upload Bar: visible to everyone since 3 Dec 2026 (user: "add an upload image feature"); the image stays in
              the visitor's browser. Logo + lock stay owner-only. */}
          {true && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingUpload(true);
              }}
              onDragLeave={() => setIsDraggingUpload(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingUpload(false);
                if (e.dataTransfer.files?.length) {
                  onUploadFiles(e.dataTransfer.files);
                }
              }}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-2.5 py-2 transition-all ${
                isDraggingUpload
                  ? 'border-amber-400 bg-amber-500/18'
                  : 'border-amber-400/45 bg-amber-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-amber-300 truncate">
                {isOwnerMode && !isToolMode ? 'Owner Mode · Drop PNG/JPG' : 'Drop your own image (PNG / JPG / SVG)'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {isOwnerMode && !isToolMode && (
                  <button
                    type="button"
                    onClick={() => brandLogoInputRef.current?.click()}
                    title="Upload custom AssetBench promo-pack brand logo"
                    className="flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-[10px] font-semibold text-amber-200 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="h-3 w-3" />
                    Logo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1 rounded-md bg-[#EE3E38] hover:bg-[#F5544E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  Upload Image
                </button>
                {isOwnerMode && !isToolMode && (
                  <button
                    type="button"
                    onClick={onExitOwnerMode}
                    title="Lock owner upload mode"
                    className="flex items-center gap-1 rounded-md border border-slate-700 bg-[#0A1019] px-1.5 py-1 text-[10px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Lock className="h-3 w-3 text-amber-400" />
                  </button>
                )}
              </div>
              <input
                ref={brandLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadBrandLogo(file);
                  e.target.value = '';
                }}
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    onUploadFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              {selectedDesign?.isUploaded && (
                <div className="flex w-full flex-wrap items-center gap-1.5 pt-1.5 border-t border-amber-400/20">
                  <span className="text-[10.5px] text-slate-300 truncate mr-auto">
                    {bgBusy ? 'Removing background…' : bgNote || `${selectedDesign.name}: take the background off?`}
                  </span>
                  {!selectedDesign.bgRemoved ? (
                    <button
                      type="button"
                      disabled={bgBusy}
                      onClick={() => onRemoveBackground(selectedDesign.id, 1)}
                      className="flex items-center gap-1 border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-[10.5px] font-semibold text-amber-200 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Scissors className="h-3 w-3" />
                      Remove background
                    </button>
                  ) : (
                    <>
                      {selectedDesign.bgRemoved < 2 && (
                        <button
                          type="button"
                          disabled={bgBusy}
                          onClick={() => onRemoveBackground(selectedDesign.id, 2)}
                          title="Takes more of the background - for gradients or noisy photos"
                          className="flex items-center gap-1 border border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-[10.5px] font-semibold text-amber-200 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <Scissors className="h-3 w-3" />
                          Stronger
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={bgBusy}
                        onClick={() => onRestoreBackground(selectedDesign.id)}
                        className="flex items-center gap-1 border border-slate-600 bg-[#0A1019] px-2 py-1 text-[10.5px] font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Undo
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* BAY 3 (Toolcard 3): VARIANTS, BUNDLES & CHECKOUT */}
        <div className="flex flex-col gap-2.5 min-w-0 rounded-xl border border-slate-800/80 bg-[#0A101E]/75 p-3 @[680px]:col-span-2 @[940px]:col-span-1">
          {/* Header + Sizes */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/75">
              <span className="text-[11px] font-bold tracking-[0.14em] text-white uppercase">
                CONFIGURE &amp; ORDER
              </span>
              <span className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                £{effectiveUnitPrice.toFixed(2)}
                <span className="text-[10px] font-normal text-slate-400"> /ea</span>
              </span>
            </div>

            {/* Sizes */}
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="text-[11px] text-slate-400 whitespace-nowrap">
                {activeProduct.sizeLabel}
              </span>
              <div
                className="flex items-center gap-1 flex-wrap"
                role="radiogroup"
                aria-label={activeProduct.sizeLabel}
              >
                {activeProduct.sizes.map((size) => {
                  const active = activeSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSelectSize(size)}
                      className={`min-w-[30px] h-6.5 px-2 rounded-md text-[10px] font-mono font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-500/22 text-amber-200 border border-amber-400/80'
                          : 'text-slate-300 border border-slate-800 bg-[#0B111C] hover:border-slate-600 hover:text-white'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Extended Color Choice Card (fills vertical balance cleanly above Quantity & BUY NOW) */}
          <div className="flex-1 flex flex-col justify-between gap-2.5 min-w-0 rounded-xl border border-slate-800/85 bg-[#080D16] p-3">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] text-slate-400 truncate">
                Color · <span className="text-white font-semibold">{activeSwatch.name}</span>
              </span>
              <span className="font-mono text-[10px] text-amber-300/90 uppercase shrink-0">
                {activeSwatch.hex}
              </span>
            </div>

            <div
              className="flex flex-wrap items-center gap-2.5 py-1 px-0.5"
              role="radiogroup"
              aria-label="Product Color"
            >
              {swatches.map((swatch) => {
                const isSelected = swatch.id === selectedSwatchId;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={swatch.name}
                    title={swatch.name}
                    onClick={() => onSelectSwatch(swatch.id)}
                    className={`h-6 w-6 shrink-0 rounded-full transition-transform cursor-pointer ${
                      isSelected
                        ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#080D16] scale-105'
                        : 'ring-1 ring-slate-600 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-800/75 flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className="truncate">{activeProduct.materialSpec}</span>
              <span className="font-mono text-slate-500 whitespace-nowrap shrink-0">
                {activeProduct.skuPrefix}
              </span>
            </div>
          </div>

          {/* Quantity + Bulk Savings + Bundle Add-ons (Merch Card only) */}
          {!isToolMode && (
            <div className="rounded-xl border border-slate-800/85 bg-[#080D16] px-2.5 py-2.5 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#060A13] h-7">
                <button
                  type="button"
                  onClick={() => onChangeQuantity(Math.max(1, quantity - 1))}
                  aria-label="Decrease quantity"
                  className="flex h-full w-6 items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="w-6 text-center font-mono text-xs font-bold text-white tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeQuantity(Math.min(99, quantity + 1))}
                  aria-label="Increase quantity"
                  className="flex h-full w-6 items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <span
                className={`font-semibold whitespace-nowrap ${
                  hasBulkDiscount ? 'text-emerald-300' : 'text-amber-300/95'
                }`}
              >
                {hasBulkDiscount
                  ? `15% off (−£${discountAmount.toFixed(2)})`
                  : 'Buy 5+ save 15%'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pt-1.5 border-t border-slate-800/75 text-[10px]">
              <span className="text-slate-400">Bundle:</span>
              {upsellProducts.map((item, idx) => {
                const isAdded = selectedAddons.includes(item.id);
                return (
                  <React.Fragment key={item.id}>
                    {idx > 0 && (
                      <span className="text-slate-700" aria-hidden="true">
                        |
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleAddon(item.id)}
                      className={`inline-flex items-center gap-0.5 font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        isAdded
                          ? 'text-amber-300 underline underline-offset-2'
                          : 'text-slate-300 hover:text-amber-300'
                      }`}
                    >
                      {isAdded && <Check className="h-3 w-3 text-amber-400" />}
                      <span>{item.shortName}</span>
                      <span className="font-mono tabular-nums text-amber-400">
                        +£{item.addonPrice}
                      </span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
          )}

          {/* Primary CTA: Download PNG + Export All Mockups in Tool Mode, Buy Now in Merch Card */}
          <div className="flex flex-col gap-2">
            {isToolMode ? (
              <>
                <button
                  type="button"
                  onClick={onExportSnapshot}
                  disabled={isExportingAll}
                  className="ab-orange-btn flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-extrabold tracking-wide text-white active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>DOWNLOAD MOCKUP PNG</span>
                </button>
                <button
                  type="button"
                  onClick={onExportAllMockups}
                  disabled={isExportingAll}
                  className="flex items-center justify-center gap-2 rounded-full border border-amber-400/55 bg-amber-500/15 hover:bg-amber-500/25 px-4 py-2.5 text-xs font-bold tracking-wide text-amber-200 active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {isExportingAll ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  ) : (
                    <FolderArchive className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {isExportingAll
                      ? `EXPORTING ${exportAllProgress || 'ALL MOCKUPS…'}`
                      : `EXPORT ALL ${PRODUCTS.length} MOCKUPS (.ZIP)`}
                  </span>
                </button>
              </>
            ) : selectedDesign?.isUploaded ? (
              // 3 Dec 2026: a visitor's own upload never leaves their browser, so it can't be printed from an order
              // (the order would only carry its id). They get the mockup PNG instead.
              <>
                <button
                  type="button"
                  onClick={onExportSnapshot}
                  className="ab-orange-btn flex items-center justify-center gap-2 rounded-full px-4 py-3.5 text-sm font-extrabold tracking-wide text-white active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>DOWNLOAD MOCKUP PNG</span>
                </button>
                <p className="text-[10.5px] text-slate-400 text-center leading-snug">
                  Your own images are for mockups. To order merch, pick one of our designs.
                </p>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenCheckout}
                className="ab-orange-btn flex items-center justify-center gap-2 rounded-full px-4 py-3.5 text-sm font-extrabold tracking-wide text-white active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer"
              >
                <ShoppingCart className="h-4 w-4 shrink-0" />
                <span className="font-mono tabular-nums">
                  BUY NOW — £{totalPrice.toFixed(2)}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ==================== VISIBLE SHIPPING POLICY BAR (Merch Card only) ==================== */}
      {!isToolMode && (
      <section
        aria-label="Shipping Policy"
        className="rounded-xl border border-slate-800/85 bg-[#080D16]/95 px-3.5 py-2.5 flex flex-col @[780px]:flex-row @[780px]:items-center justify-between gap-3"
      >
        <div className="min-w-0 @[780px]:max-w-[44%] space-y-1">
          <div className="flex items-center gap-1.5">
            <Truck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-white">
              Shipping Policy
            </h3>
            <span className="font-mono text-[9px] text-amber-300/90 uppercase tracking-wider">
              · Stripe Managed
            </span>
          </div>
          <p className="text-[11px] leading-snug text-slate-300/90">
            Postage rates are configured directly in our linked Stripe checkout and applied when
            you enter your delivery address. All item prices include UK VAT.
          </p>
        </div>

        <div className="flex-1 min-w-0 @[780px]:max-w-[54%] overflow-x-auto rounded-lg border border-slate-800/90 bg-[#060A13]">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-slate-800 text-[9px] font-mono uppercase tracking-wider text-slate-400">
                <th className="py-1.5 px-2.5 font-semibold">Shipping Tier</th>
                <th className="py-1.5 px-2.5 font-semibold">Estimated Delivery</th>
                <th className="py-1.5 px-2.5 font-semibold text-right">Postage Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              <tr>
                <td className="py-1.5 px-2.5 font-medium text-white whitespace-nowrap">
                  UK Standard Tracked
                </td>
                <td className="py-1.5 px-2.5 font-mono text-[10px] text-slate-300 whitespace-nowrap">
                  3–5 business days
                </td>
                <td className="py-1.5 px-2.5 font-mono font-bold text-amber-300 text-right tabular-nums whitespace-nowrap">
                  £3.99
                </td>
              </tr>
              <tr>
                <td className="py-1.5 px-2.5 font-medium text-white whitespace-nowrap">
                  International Tracked
                </td>
                <td className="py-1.5 px-2.5 font-mono text-[10px] text-slate-300 whitespace-nowrap">
                  5–10 business days
                </td>
                <td className="py-1.5 px-2.5 font-mono font-bold text-amber-300 text-right tabular-nums whitespace-nowrap">
                  £8.99
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* ==================== COMPACT TRUST & SPEC FOOTER ==================== */}
      {!isToolMode && (
      <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[10px] text-slate-300/90">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Check className="h-3 w-3 text-amber-400 shrink-0" />
            Printed &amp; shipped in 3–5 days
          </span>
          <span className="text-slate-700" aria-hidden="true">
            |
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Check className="h-3 w-3 text-amber-400 shrink-0" />
            Live Stripe checkout · Incl. VAT
          </span>
          <span className="text-slate-700" aria-hidden="true">
            |
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Check className="h-3 w-3 text-amber-400 shrink-0" />
            4.9/5 from creators
          </span>
        </div>
        <span className="font-mono text-amber-300/80 whitespace-nowrap">
          {activeProduct.materialSpec} · {activeProduct.printAreaSpec}
        </span>
      </footer>
      )}
    </section>
  );
};
