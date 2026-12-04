import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Contrast,
  Download,
  Eye,
  FolderArchive,
  Grid2x2,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Move,
  Pause,
  Plus,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { zipSync } from 'fflate';
import { BACKDROP_MAP, BACKDROP_SCENES, BackdropId } from '../data/backdrops';
import {
  ASSETBENCH_BRAND_LOGO,
  COLOR_SWATCHES,
  PRODUCT_MAP,
} from '../data/catalog';
import { DesignAsset, PlacementConfig } from '../types';
import { FisheyeLensOrb } from './FisheyeLensOrb';
import {
  ShadowDepthPreset,
  ThreeMockupStage,
  ThreeMockupStageHandle,
  TShirtViewMode,
} from './ThreeMockupStage';

type BatchItem = {
  id: string;
  name: string;
  original: DesignAsset;
  result?: string;
  state: 'ready' | 'working' | 'done' | 'error';
  progress: number;
  errorMsg?: string;
};

type LinePresetId = 'fine' | 'clean' | 'bold' | 'kids';

const LINE_PRESETS: Array<{
  id: LinePresetId;
  label: string;
  lineWeight: number;
  edgeAccuracy: number;
  pathSmoothing: number;
}> = [
  { id: 'fine', label: 'Fine', lineWeight: 0.95, edgeAccuracy: 82, pathSmoothing: 68 },
  { id: 'clean', label: 'Clean', lineWeight: 1.45, edgeAccuracy: 78, pathSmoothing: 72 },
  { id: 'bold', label: 'Bold', lineWeight: 2.05, edgeAccuracy: 74, pathSmoothing: 76 },
  { id: 'kids', label: 'Kids', lineWeight: 2.75, edgeAccuracy: 68, pathSmoothing: 82 },
];

const TSHIRT_SCENE_MODES: Array<{ id: TShirtViewMode; label: string }> = [
  { id: 'ghost', label: 'Ghost' },
  { id: 'hanger', label: 'Hanger' },
  { id: 'flat', label: 'Flat' },
  { id: 'orbit3d', label: '360° 3D' },
];

const MAX_PAGES = 10;
const DEFAULT_PLACEMENT: PlacementConfig = {
  scale: 0.94,
  offsetX: 0,
  offsetY: 0,
  cutout: true,
};

// 1x1 transparent PNG so the 3D T-Shirt stage always renders a real photorealistic blank tee before upload
const BLANK_DESIGN: DesignAsset = {
  id: 'blank-tee',
  name: 'Drop your artwork',
  src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  dimensions: 'Ready for PNG, JPG or WebP',
  collection: 'Blank T-Shirt',
  preferCutout: false,
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read this artwork.'));
    image.src = src;
  });
}

async function imageFile(file: File): Promise<{ src: string; width: number; height: number }> {
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read this file.'));
    reader.readAsDataURL(file);
  });
  const image = await loadImage(src);
  const ratio = Math.min(1, 1200 / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  const width = Math.max(1, Math.round((image.naturalWidth || 1024) * ratio));
  const height = Math.max(1, Math.round((image.naturalHeight || 1024) * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image processing is unavailable in this browser.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return { src: canvas.toDataURL('image/png'), width: image.naturalWidth, height: image.naturalHeight };
}

async function convertArtwork(
  src: string,
  title: string,
  preset: (typeof LINE_PRESETS)[number],
  onProgress: (value: number) => void
): Promise<string> {
  const image = await loadImage(src);
  const maxWork = 560;
  const ratio = Math.min(1, maxWork / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  const workWidth = Math.max(1, Math.round((image.naturalWidth || 560) * ratio));
  const workHeight = Math.max(1, Math.round((image.naturalHeight || 560) * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = workWidth;
  canvas.height = workHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Image processing is unavailable in this browser.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, workWidth, workHeight);
  context.drawImage(image, 0, 0, workWidth, workHeight);
  const pixels = context.getImageData(0, 0, workWidth, workHeight).data;
  const outputScale = Math.min(1, 1600 / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
  const outputWidth = Math.max(1, Math.round((image.naturalWidth || 1200) * outputScale));
  const outputHeight = Math.max(1, Math.round((image.naturalHeight || 1200) * outputScale));

  return new Promise((resolve, reject) => {
    const worker = new Worker('/tools/line-studio/colouring-worker.js');
    const jobId = `batch-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    worker.onmessage = (event: MessageEvent) => {
      const data = event.data;
      if (data.jobId !== jobId) return;
      if (data.type === 'progress') onProgress(Number(data.percent) || 0);
      if (data.type === 'done') {
        worker.terminate();
        resolve(data.svg as string);
      }
      if (data.type === 'error') {
        worker.terminate();
        reject(new Error(data.message || 'Line Studio could not convert this artwork.'));
      }
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('Line Studio could not start. Refresh the page and try again.'));
    };
    worker.postMessage({
      jobId,
      title,
      rgba: pixels,
      workWidth,
      workHeight,
      outputWidth,
      outputHeight,
      settings: {
        edgeAccuracy: preset.edgeAccuracy,
        pathSmoothing: preset.pathSmoothing,
        lineWeight: preset.lineWeight,
        backgroundMode: 'remove-white',
        exportBgColor: '#ffffff',
      },
    });
  });
}

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function TShirtBatchStudio() {
  const stageRef = useRef<ThreeMockupStageHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const backdropPickerRef = useRef<HTMLDivElement>(null);

  const isTightEmbed = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('embed') === '1';
  }, []);

  const activeProduct = PRODUCT_MAP.tshirt;

  // User artworks (up to 10)
  const [items, setItems] = useState<BatchItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [compare, setCompare] = useState<'after' | 'before'>('after');
  const [linePresetId, setLinePresetId] = useState<LinePresetId>('clean');
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Exact Merch Studio UI controls
  const [viewMode, setViewMode] = useState<'fisheye' | 'grid'>('fisheye');
  const [gridPopoutOpen, setGridPopoutOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [hoveredDesignId, setHoveredDesignId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [swatchId, setSwatchId] = useState(COLOR_SWATCHES[0].id);
  const [tshirtViewMode, setTshirtViewMode] = useState<TShirtViewMode>('ghost');
  const [shadowDepth, setShadowDepth] = useState<ShadowDepthPreset>('studio');
  const [backdropId, setBackdropId] = useState<BackdropId>('obsidian');
  const [showBackdropPicker, setShowBackdropPicker] = useState(false);
  const [movePrintMode, setMovePrintMode] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const [placement, setPlacement] = useState<PlacementConfig>(DEFAULT_PLACEMENT);

  const activePreset = LINE_PRESETS.find((p) => p.id === linePresetId) ?? LINE_PRESETS[1];
  const activeSwatch = COLOR_SWATCHES.find((s) => s.id === swatchId) ?? COLOR_SWATCHES[0];
  const activeBackdrop = BACKDROP_MAP[backdropId] ?? BACKDROP_SCENES[0];

  const selectedIndex = Math.max(0, items.findIndex((i) => i.id === selectedId));
  const selected = items[selectedIndex] ?? items[0] ?? null;

  // Designs shown inside the Fisheye Orb, Dropdown, and Grid
  const designs: DesignAsset[] = useMemo(
    () =>
      items.map((item) => ({
        ...item.original,
        src: compare === 'before' ? item.original.src : item.result ?? item.original.src,
        thumbBg: item.result && compare !== 'before' ? 'light' : undefined,
        collection:
          item.state === 'done'
            ? 'Colouring Page Ready'
            : item.state === 'working'
              ? `Converting ${Math.round(item.progress)}%`
              : item.state === 'error'
                ? 'Conversion Failed'
                : 'User Artwork',
      })),
    [items, compare]
  );

  const selectedDesign = useMemo(
    () => designs.find((d) => d.id === selected?.id) ?? designs[0] ?? BLANK_DESIGN,
    [designs, selected?.id]
  );

  const hoveredPreviewDesign = useMemo(
    () => designs.find((d) => d.id === hoveredDesignId) ?? selectedDesign,
    [designs, hoveredDesignId, selectedDesign]
  );
  const hoveredPreviewIndex = Math.max(
    0,
    designs.findIndex((d) => d.id === hoveredPreviewDesign.id)
  );

  const filteredDropdownDesigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return designs;
    return designs.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.collection.toLowerCase().includes(q)
    );
  }, [designs, searchQuery]);

  const completed = items.filter((item) => item.state === 'done').length;

  // Close popovers on outside click / Escape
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

  useEffect(() => {
    if (!showBackdropPicker) return;
    const onDown = (e: MouseEvent) => {
      if (backdropPickerRef.current && !backdropPickerRef.current.contains(e.target as Node)) {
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

  useEffect(() => {
    if (!gridPopoutOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGridPopoutOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gridPopoutOpen]);

  const addFiles = async (fileList: FileList | File[]) => {
    setError('');
    const accepted = Array.from(fileList).filter((file) => file.type.startsWith('image/'));
    if (!accepted.length) return;
    const room = MAX_PAGES - items.length;
    if (accepted.length > room) {
      setError(`This batch holds ${MAX_PAGES} artworks. Added the first ${Math.max(0, room)}.`);
    }
    const added: BatchItem[] = [];
    for (const file of accepted.slice(0, Math.max(0, room))) {
      try {
        const image = await imageFile(file);
        const name =
          file.name
            .replace(/\.[^/.]+$/, '')
            .replace(/[_-]+/g, ' ')
            .trim()
            .slice(0, 36) || 'Untitled artwork';
        const id = `art-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        added.push({
          id,
          name,
          original: {
            id,
            name,
            src: image.src,
            dimensions: `${image.width} × ${image.height} px`,
            collection: 'User Artwork',
            isUploaded: true,
            preferCutout: true,
          },
          state: 'ready',
          progress: 0,
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not read an artwork.');
      }
    }
    if (!added.length) return;
    setItems((current) => [...current, ...added]);
    setSelectedId(added[0].id);
    setCompare('after');
  };

  const convertOne = async (id: string, force = false) => {
    const item = items.find((entry) => entry.id === id);
    if (!item || item.state === 'working' || (item.state === 'done' && !force)) return;
    setError('');
    setItems((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, state: 'working', progress: 2, errorMsg: undefined } : entry
      )
    );
    try {
      const svg = await convertArtwork(item.original.src, item.name, activePreset, (progress) => {
        setItems((current) =>
          current.map((entry) => (entry.id === id ? { ...entry, progress } : entry))
        );
      });
      const result = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      setItems((current) =>
        current.map((entry) =>
          entry.id === id ? { ...entry, result, state: 'done', progress: 100 } : entry
        )
      );
      setSelectedId(id);
      setCompare('after');
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : 'Conversion failed.';
      setItems((current) =>
        current.map((entry) =>
          entry.id === id ? { ...entry, state: 'error', progress: 0, errorMsg: msg } : entry
        )
      );
      setError(msg);
    }
  };

  const convertAll = async () => {
    if (busy) return;
    setBusy(true);
    for (const item of items) {
      if (item.state === 'done') continue;
      await convertOne(item.id);
    }
    setBusy(false);
  };

  const downloadBatch = () => {
    const entries = items.filter((item) => item.result);
    if (!entries.length) return;
    const files = Object.fromEntries(
      entries.map((item, index) => {
        const svg = decodeURIComponent(item.result!.split(',').slice(1).join(','));
        const safe =
          item.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || `page-${index + 1}`;
        return [`${String(index + 1).padStart(2, '0')}-${safe}.svg`, new TextEncoder().encode(svg)];
      })
    );
    const blob = new Blob([zipSync(files)], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'assetbench-colouring-pages.zip';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSnapshot = () => {
    const dataUrl = stageRef.current?.captureSnapshot();
    if (!dataUrl) return;
    const link = document.createElement('a');
    const safeName = (selected?.name || 'tshirt-preview')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    link.download = `assetbench-tshirt-${safeName}.png`;
    link.href = dataUrl;
    link.click();
  };

  const removeItem = (id: string) => {
    setItems((current) => {
      const next = current.filter((item) => item.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? '');
      return next;
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
  };

  const hasPending = items.some((item) => item.state !== 'done');

  return (
    <main
      className={`min-h-screen w-full ab-stage-bg flex flex-col items-center justify-center gap-3.5 ${
        isTightEmbed ? 'p-0' : 'px-3 py-4 sm:px-6 sm:py-6'
      }`}
    >
      {/* Hidden shared file input */}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) void addFiles(event.target.files);
          event.target.value = '';
        }}
      />

      {/* ONE SELF-CONTAINED 3-BAY UNIFIED CARD — EXACT MATCH TO ASSETBENCH MERCH STUDIO */}
      <section
        aria-label="AssetBench T-Shirt Colouring Studio"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={handleDrop}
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

        {/* ==================== CARD TOP BAR: ASSETBENCH + T-SHIRT STUDIO + MODE TABS ==================== */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
          <div className="flex min-w-0 max-w-full items-center gap-2.5 sm:gap-3.5 select-none cursor-default">
            <img
              src={ASSETBENCH_BRAND_LOGO}
              alt="AssetBench"
              referrerPolicy="no-referrer"
              className="h-8 sm:h-11 md:h-13 w-auto max-w-[38vw] sm:max-w-[235px] object-contain drop-shadow-[0_0_16px_rgba(255,176,32,0.3)] shrink-0"
            />
            <span className="h-7 sm:h-9 w-px bg-slate-700/80 shrink-0" aria-hidden="true" />
            <div className="flex flex-col leading-none min-w-0">
              <span className="text-[15px] min-[400px]:text-lg sm:text-2xl font-black tracking-[0.02em] sm:tracking-[0.04em] text-white uppercase leading-tight break-words">
                T-Shirt Studio
              </span>
              <span className="mt-1 text-[10px] sm:text-xs font-mono font-semibold tracking-[0.12em] sm:tracking-[0.18em] text-amber-400 uppercase break-all">
                ASSETBENCH.CO.UK · COLOURING BATCH
              </span>
            </div>
          </div>

          {/* Right Pill Bar: Before/After Toggle + Batch Counter + Pop-Out Grid + Add Artwork */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/90 bg-[#060A13] p-1">
            <button
              type="button"
              onClick={() => setCompare('before')}
              disabled={!selected}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                compare === 'before'
                  ? 'ab-teal-active text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              Original
            </button>
            <button
              type="button"
              onClick={() => setCompare('after')}
              disabled={!selected}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                compare === 'after'
                  ? 'ab-teal-active text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              Colouring Page
            </button>
            <span className="h-4 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
            <span className="px-2 font-mono text-[10px] text-amber-300/90 tabular-nums whitespace-nowrap">
              {items.length}/{MAX_PAGES} art · {completed} ready
            </span>
            <button
              type="button"
              onClick={() => setGridPopoutOpen(true)}
              title="Pop out user artwork grid"
              className="flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/12 hover:bg-amber-500/22 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Grid Pop-out</span>
            </button>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={items.length >= MAX_PAGES}
              className="flex items-center gap-1 rounded-lg bg-[#EE3E38] hover:bg-[#F5544E] px-2.5 py-1 text-[11px] font-bold text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Art</span>
            </button>
          </div>
        </header>

        {/* ==================== 3-TOOLCARD-WIDE PANORAMIC BODY ==================== */}
        <div className="grid grid-cols-1 @[680px]:grid-cols-2 @[940px]:grid-cols-[1.18fr_0.98fr_0.84fr] gap-[14px] items-stretch">
          {/* BAY 1: EMBEDDED INTERACTIVE 3D THREE.JS T-SHIRT VIEWPORT */}
          <div className="relative min-h-[300px] @[680px]:min-h-[370px] @[940px]:min-h-[380px] rounded-xl overflow-hidden border border-amber-400/25 bg-[#060A13] shadow-[inset_0_0_28px_rgba(0,0,0,0.72)]">
            {/* Corner Accent Lines */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 z-10 h-[2px] w-20 bg-gradient-to-r from-[#EE3E38] via-amber-500/70 to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 z-10 h-[2px] w-24 bg-gradient-to-l from-amber-300 via-amber-500/65 to-transparent"
            />

            <ThreeMockupStage
              ref={stageRef}
              productId="tshirt"
              tshirtViewMode={tshirtViewMode}
              hoodieViewMode="ghost"
              capViewMode="ghost"
              toteViewMode="ghost"
              shadowDepth={shadowDepth}
              backdropId={backdropId}
              movePrintMode={movePrintMode}
              design={selectedDesign}
              swatch={activeSwatch}
              placement={placement}
              onChangePlacement={(next) => setPlacement((prev) => ({ ...prev, ...next }))}
              autoSpin={autoSpin}
            />

            {/* Top-Left Product Title & Status Overlay */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-lg border border-slate-800/90 bg-[#080D16]/92 px-2.5 py-1.5">
              <p className="text-xs sm:text-sm font-bold text-white leading-tight">
                {selected ? selected.name : activeProduct.displayName}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
                <span className="font-bold text-amber-400">
                  {!selected
                    ? 'Blank Tee'
                    : compare === 'before'
                      ? 'Original Artwork'
                      : selected.state === 'done'
                        ? 'Colouring Page'
                        : selected.state === 'working'
                          ? `Converting ${Math.round(selected.progress)}%`
                          : 'Original Preview'}
                </span>
                <span className="text-slate-400">· {activeSwatch.name}</span>
              </div>
            </div>

            {/* Top-Right Compact Interaction Hint */}
            <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 hidden min-[340px]:block rounded-md border border-amber-400/25 bg-[#080D16]/90 px-2 py-1 text-[9px] font-mono text-amber-200/90">
              {movePrintMode
                ? 'Drag to move art'
                : tshirtViewMode !== 'orbit3d'
                  ? 'Studio Photo · Scroll zoom'
                  : 'Drag to rotate 360° · Scroll zoom'}
            </div>

            {/* Bottom-Center Compact Scene / Camera Controls (identical to Merch Studio) */}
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
                          onClick={() => setBackdropId(scene.id)}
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

              {TSHIRT_SCENE_MODES.map((mode) => {
                const active = tshirtViewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setTshirtViewMode(mode.id);
                      setMovePrintMode(false);
                    }}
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
                    onClick={() => setAutoSpin((s) => !s)}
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
                  <button
                    type="button"
                    onClick={() =>
                      setShadowDepth((prev) =>
                        prev === 'studio' ? 'deep' : prev === 'deep' ? 'soft' : 'studio'
                      )
                    }
                    title="Cycle 3D dynamic fabric shadow overlay depth"
                    className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      shadowDepth === 'deep'
                        ? 'bg-amber-500/22 text-amber-200 border border-amber-400/70'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/75 border border-transparent'
                    }`}
                  >
                    <Contrast className="h-2.5 w-2.5 text-amber-400" />
                    {shadowDepth === 'soft' ? 'Soft' : shadowDepth === 'deep' ? 'Deep' : 'Shadow'}
                  </button>
                </>
              )}

              <span className="h-3.5 w-px bg-slate-800 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setShowBackdropPicker((open) => !open)}
                aria-expanded={showBackdropPicker}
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
                onClick={() => setMovePrintMode((v) => !v)}
                title="Toggle drag mode to move artwork on the T-shirt"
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
                onClick={handleExportSnapshot}
                title="Download studio snapshot PNG"
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:text-amber-200 hover:bg-slate-800/75 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="h-2.5 w-2.5 text-amber-400" />
                PNG
              </button>
            </div>
          </div>

          {/* BAY 2: YOUR ARTWORK — FISHEYE LENS ORB + DROPDOWN + GRID POP-OUT + PRINT PLACEMENT */}
          <div className="flex flex-col justify-between gap-2.5 min-w-0 rounded-xl border border-slate-800/80 bg-[#0A101E]/75 p-3">
            {/* 1. YOUR ARTWORK Header + Dropdown + Lens/Grid + Pop-out */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] font-bold tracking-[0.14em] text-white uppercase whitespace-nowrap">
                  YOUR ARTWORK
                </h2>
                <span className="font-mono text-[10px] text-amber-300/90 tabular-nums whitespace-nowrap">
                  {items.length ? `${selectedIndex + 1}/${items.length}` : `0/${MAX_PAGES}`}
                </span>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {/* Searchable Artwork Dropdown with Live Hover Preview */}
                {items.length > 0 && (
                  <div ref={dropdownRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setDropdownOpen((o) => !o)}
                      aria-expanded={dropdownOpen}
                      aria-label="User artwork dropdown"
                      className="flex h-7 items-center gap-1.5 rounded-lg border border-amber-500/35 bg-[#080D16] px-2 text-[11px] font-medium text-slate-200 hover:border-amber-400/75 transition-colors max-w-[138px] cursor-pointer"
                    >
                      <img
                        src={selectedDesign.src}
                        alt=""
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
                        {/* Left Pane: Live Hover Preview */}
                        <div className="sm:w-[228px] shrink-0 bg-[#070B14] border-b sm:border-b-0 sm:border-r border-slate-800/90 p-2.5 flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-2.5">
                          <div className="hidden sm:flex items-center justify-between gap-2">
                            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-amber-400">
                              {hoveredDesignId && hoveredDesignId !== selected?.id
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
                                {hoveredPreviewDesign.id === selected?.id ? 'Selected' : 'Click to use'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Right Pane: Searchable User Artworks List */}
                        <div className="flex-1 min-w-0 p-2 flex flex-col">
                          <div className="relative mb-1.5">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                            <input
                              type="text"
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              placeholder={`Browse ${designs.length} artwork${designs.length === 1 ? '' : 's'}...`}
                              className="w-full rounded-lg border border-slate-700/80 bg-[#060A13] pl-8 pr-11 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                            />
                            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[9px] text-amber-300/80 tabular-nums">
                              {filteredDropdownDesigns.length}/{designs.length}
                            </span>
                          </div>
                          <div className="max-h-[300px] overflow-y-auto studio-scroll space-y-0.5 pr-1">
                            {filteredDropdownDesigns.map((design) => {
                              const active = design.id === selected?.id;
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
                                      setSelectedId(design.id);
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
                                    {active && <Check className="h-3 w-3 text-amber-400 shrink-0" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeItem(design.id)}
                                    aria-label={`Remove ${design.name}`}
                                    className="p-1 text-slate-400 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Lens / Grid Switch + Grid Pop-out Trigger */}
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
                    title="Inline thumbnail grid"
                    className={`flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-amber-500/22 text-amber-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Grid2x2 className="h-3 w-3" />
                    Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => setGridPopoutOpen(true)}
                    title="Pop out user artwork grid overlay"
                    aria-label="Pop out user artwork grid"
                    className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-amber-300/90 hover:bg-amber-500/18 hover:text-amber-200 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Circular Optical Fisheye Lens Orb OR Inline Grid (or inviting Orb Upload Shell when empty) */}
            {items.length === 0 ? (
              <div className="ab-fisheye-stage relative flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-400/20 px-3 py-3.5 select-none">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="ab-fisheye-orb-shell shrink-0 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  title="Drop or click to load up to 10 user artworks into the fisheye lens"
                >
                  <div className="ab-fisheye-orb flex flex-col items-center justify-center text-center p-4">
                    <span className="mb-2 grid h-11 w-11 place-items-center rounded-full border border-amber-400/40 bg-amber-500/12 text-amber-300 group-hover:scale-105 transition-transform">
                      <Upload className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold text-white leading-tight">
                      Drop Artwork
                    </span>
                    <span className="mt-1 text-[10px] font-mono text-amber-300/85">
                      Up to {MAX_PAGES} images
                    </span>
                    <span className="ab-fisheye-glass" aria-hidden="true" />
                  </div>
                </button>
                <div className="flex items-center justify-between w-full px-1 text-[10px]">
                  <span className="font-semibold text-amber-200/95">Fisheye Artwork Lens</span>
                  <span className="font-mono text-slate-400">PNG · JPG · WebP</span>
                </div>
              </div>
            ) : viewMode === 'fisheye' ? (
              <FisheyeLensOrb
                designs={designs}
                selectedDesignId={selected?.id ?? ''}
                onSelectDesign={(id) => setSelectedId(id)}
              />
            ) : (
              <div className="h-[234px] overflow-y-auto studio-scroll rounded-xl bg-[#060A13] border border-slate-800/80 p-1.5">
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {items.map((item, idx) => {
                    const isSelected = item.id === selected?.id;
                    const src =
                      compare === 'before' ? item.original.src : item.result ?? item.original.src;
                    return (
                      <div key={item.id} className="relative group">
                        <button
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className={`w-full rounded-lg p-1 text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#1A1B24] ring-2 ring-amber-400'
                              : 'bg-[#0B101B] border border-slate-800 hover:border-amber-400/60'
                          }`}
                        >
                          <div
                            className={`relative aspect-square w-full overflow-hidden rounded-md p-1 ${
                              item.result && compare !== 'before' ? 'bg-slate-100' : 'bg-[#090D16]'
                            }`}
                          >
                            <img
                              src={src}
                              alt={item.name}
                              className="h-full w-full object-contain"
                            />
                            <span className="absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[8px] text-amber-300">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            {item.state === 'done' && (
                              <span className="absolute right-1 bottom-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-400 text-[#060A13]">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <p
                            className={`mt-0.5 text-[9px] font-medium truncate ${
                              isSelected ? 'text-amber-200' : 'text-slate-300'
                            }`}
                          >
                            {item.name}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded bg-[#060A13] text-slate-300 hover:text-red-400 border border-slate-700 cursor-pointer"
                        >
                          <Trash2 className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    );
                  })}
                  {items.length < MAX_PAGES && (
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-amber-400/40 bg-amber-500/8 p-2 text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer aspect-square"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="text-[9px] font-semibold">Add</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 3. Print Scale + Cutout/Framed + Reset (identical to Merch Studio) */}
            <div className="rounded-xl border border-slate-800/85 bg-[#080D16] px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <label
                    htmlFor="ab-tshirt-scale"
                    className="text-[10px] text-slate-400 whitespace-nowrap"
                  >
                    Print Scale
                  </label>
                  <input
                    id="ab-tshirt-scale"
                    type="range"
                    min={0.6}
                    max={1.3}
                    step={0.02}
                    value={placement.scale}
                    onChange={(e) =>
                      setPlacement((prev) => ({ ...prev, scale: parseFloat(e.target.value) }))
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
                    onClick={() =>
                      setPlacement((prev) => ({ ...prev, cutout: !prev.cutout }))
                    }
                    title="Toggle background cutout vs framed print"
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
                    onClick={() => setPlacement(DEFAULT_PLACEMENT)}
                    aria-label="Reset artwork placement"
                    title="Reset artwork placement"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-800 bg-[#0B121D] text-slate-400 hover:text-amber-200 hover:border-slate-600 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/70">
                <span className="truncate">
                  {selectedDesign.collection} · {selectedDesign.dimensions}
                </span>
                <span className="font-mono text-amber-300/85 whitespace-nowrap ml-2">
                  {activeBackdrop.label}
                </span>
              </div>
            </div>

            {/* 4. Drag & Drop Upload Bar (always visible — identical to StudioDockCard Tool Mode) */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-2.5 py-2 transition-all ${
                dragging
                  ? 'border-amber-400 bg-amber-500/20'
                  : 'border-amber-400/45 bg-amber-500/10'
              }`}
            >
              <span className="text-[11px] font-semibold text-amber-300 truncate">
                Drop your own artwork ({items.length}/{MAX_PAGES})
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setGridPopoutOpen(true)}
                  className="flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-[10px] font-semibold text-amber-200 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Grid2x2 className="h-3 w-3" />
                  Pop-out
                </button>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={items.length >= MAX_PAGES}
                  className="flex items-center gap-1 rounded-md bg-[#EE3E38] hover:bg-[#F5544E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <Upload className="h-3 w-3" />
                  Upload
                </button>
              </div>
            </div>

            {error && (
              <p
                role="status"
                className="rounded-lg border border-red-400/35 bg-red-500/12 px-2.5 py-1.5 text-[11px] text-red-200"
              >
                {error}
              </p>
            )}
          </div>

          {/* BAY 3: CONFIGURE & CONVERT (EXACT MATCH TO MERCH STUDIO BAY 3) */}
          <div className="flex flex-col gap-2.5 min-w-0 rounded-xl border border-slate-800/80 bg-[#0A101E]/75 p-3 @[680px]:col-span-2 @[940px]:col-span-1">
            {/* Header + Line Weight Preset Row (matching Size pills) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/75">
                <span className="text-[11px] font-bold tracking-[0.14em] text-white uppercase">
                  CONFIGURE &amp; CONVERT
                </span>
                <span className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                  {completed}/{items.length || MAX_PAGES}
                  <span className="text-[10px] font-normal text-slate-400"> ready</span>
                </span>
              </div>

              <div className="flex flex-col gap-1.5 min-w-0">
                <span className="text-[11px] text-slate-400 whitespace-nowrap">
                  Colouring Line Style · {activePreset.lineWeight}px
                </span>
                <div
                  className="flex items-center gap-1 flex-wrap"
                  role="radiogroup"
                  aria-label="Colouring line style"
                >
                  {LINE_PRESETS.map((preset) => {
                    const active = preset.id === linePresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setLinePresetId(preset.id)}
                        className={`min-w-[44px] h-6.5 px-2.5 rounded-md text-[10px] font-mono font-semibold transition-all whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-amber-500/22 text-amber-200 border border-amber-400/80'
                            : 'text-slate-300 border border-slate-800 bg-[#0B111C] hover:border-slate-600 hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Extended Color Swatch Card (identical to Merch Studio) */}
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
                aria-label="T-Shirt Color"
              >
                {COLOR_SWATCHES.map((swatch) => {
                  const isSelected = swatch.id === swatchId;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-label={swatch.name}
                      title={swatch.name}
                      onClick={() => setSwatchId(swatch.id)}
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

            {/* Active Page Quick Actions Card (matching Merch Studio's Quantity/Bundle box) */}
            <div className="rounded-xl border border-slate-800/85 bg-[#080D16] px-2.5 py-2.5 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 truncate">
                  Active: <b className="text-white">{selected?.name ?? 'None selected'}</b>
                </span>
                {selected?.state === 'done' ? (
                  <span className="font-mono text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
                    ✓ SVG Ready
                  </span>
                ) : selected?.state === 'working' ? (
                  <span className="font-mono text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                    {Math.round(selected.progress)}%
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap">
                    {selected ? 'Pending' : 'Empty'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-800/75 text-[10px]">
                <button
                  type="button"
                  disabled={!selected || selected.state === 'working' || busy}
                  onClick={() => selected && void convertOne(selected.id, true)}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/12 hover:bg-amber-500/22 px-2 py-1 font-semibold text-amber-200 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="h-3 w-3" />
                  {selected?.state === 'done' ? 'Re-convert' : 'Convert page'}
                </button>
                <button
                  type="button"
                  disabled={!selected?.result}
                  onClick={() =>
                    selected?.result &&
                    downloadText(
                      `${selected.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-colouring-page.svg`,
                      decodeURIComponent(selected.result.split(',').slice(1).join(','))
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B121D] hover:border-amber-400/60 px-2 py-1 font-semibold text-slate-200 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Download className="h-3 w-3 text-amber-400" />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={handleExportSnapshot}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B121D] hover:border-amber-400/60 px-2 py-1 font-semibold text-slate-200 transition-colors cursor-pointer"
                >
                  <Camera className="h-3 w-3 text-amber-400" />
                  Tee PNG
                </button>
              </div>
            </div>

            {/* Primary Forge-Red CTA + Secondary Batch ZIP CTA */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={!items.length || !hasPending || busy}
                onClick={() => void convertAll()}
                className="ab-orange-btn flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-extrabold tracking-wide text-white active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    <span>CONVERTING BATCH…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>
                      {items.length
                        ? `CONVERT ALL PAGES (${items.filter((i) => i.state !== 'done').length})`
                        : 'UPLOAD ARTWORK TO CONVERT'}
                    </span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!completed}
                onClick={downloadBatch}
                className="flex items-center justify-center gap-2 rounded-full border border-amber-400/55 bg-amber-500/15 hover:bg-amber-500/25 px-4 py-2.5 text-xs font-bold tracking-wide text-amber-200 active:scale-[0.99] transition-all whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <FolderArchive className="h-4 w-4 shrink-0" />
                <span>DOWNLOAD BATCH ZIP ({completed})</span>
              </button>
            </div>
          </div>
        </div>

        {/* ==================== COMPACT TRUST & SPEC FOOTER (exact match to Merch Studio) ==================== */}
        <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[10px] text-slate-300/90">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <Check className="h-3 w-3 text-amber-400 shrink-0" />
              100% browser-local Line Studio engine
            </span>
            <span className="text-slate-700" aria-hidden="true">|</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <Check className="h-3 w-3 text-amber-400 shrink-0" />
              Up to {MAX_PAGES} artworks per batch
            </span>
            <span className="text-slate-700" aria-hidden="true">|</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <Check className="h-3 w-3 text-amber-400 shrink-0" />
              Crisp vector SVG + 3D T-Shirt preview
            </span>
          </div>
          <span className="font-mono text-amber-300/80 whitespace-nowrap">
            {activeProduct.materialSpec} · {activeProduct.printAreaSpec}
          </span>
        </footer>

        {/* Full-card drag overlay */}
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center rounded-[16px] border-2 border-dashed border-amber-400 bg-[#060A13]/85">
            <div className="flex flex-col items-center gap-2 text-center">
              <Upload className="h-8 w-8 text-amber-300" />
              <p className="text-base font-bold text-white">Drop artwork onto the T-Shirt Studio</p>
              <p className="text-xs text-amber-300/90">PNG, JPG, WebP · up to {MAX_PAGES} artworks</p>
            </div>
          </div>
        )}
      </section>

      {/* ==================== USER ARTWORK GRID POP-OUT OVERLAY ==================== */}
      {gridPopoutOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="User Artwork Grid"
          onClick={() => setGridPopoutOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070D]/88 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ab-unified-card relative w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-amber-400/45 p-4 sm:p-5 shadow-[0_28px_80px_rgba(0,0,0,0.95)]"
          >
            <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/85">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-300">
                  <Grid2x2 className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-[0.08em] text-white">
                    Your Artwork Grid
                  </h3>
                  <p className="text-[11px] font-mono text-amber-300/85">
                    {items.length} / {MAX_PAGES} artworks · {completed} colouring page{completed === 1 ? '' : 's'} ready · click any tile to load on T-shirt &amp; fisheye
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-lg border border-slate-700/80 bg-[#060A13] p-0.5">
                  <button
                    type="button"
                    onClick={() => setCompare('before')}
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                      compare === 'before' ? 'bg-amber-500/22 text-amber-200' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Original
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompare('after')}
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                      compare === 'after' ? 'bg-amber-500/22 text-amber-200' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Colouring
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={items.length >= MAX_PAGES}
                  className="flex items-center gap-1 rounded-lg bg-[#EE3E38] hover:bg-[#F5544E] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Art
                </button>
                <button
                  type="button"
                  onClick={() => setGridPopoutOpen(false)}
                  aria-label="Close grid pop-out"
                  className="grid h-8 w-8 place-items-center rounded-lg border border-slate-700 bg-[#080D16] text-slate-300 hover:text-white hover:border-amber-400/60 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            <div className="mt-4 flex-1 overflow-y-auto studio-scroll pr-1">
              {items.length === 0 ? (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex min-h-[260px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-amber-400/40 bg-[#060A13]/80 p-6 text-center hover:bg-amber-500/8 transition-colors cursor-pointer"
                >
                  <Upload className="mb-3 h-8 w-8 text-amber-300" />
                  <p className="text-sm font-bold text-white">Drop or choose up to {MAX_PAGES} artworks</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Each artwork appears here, in the Fisheye Lens Orb, and on the 3D T-Shirt.
                  </p>
                </button>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {items.map((item, idx) => {
                    const active = item.id === selected?.id;
                    const src =
                      compare === 'before' ? item.original.src : item.result ?? item.original.src;
                    return (
                      <div
                        key={item.id}
                        className={`group relative flex flex-col rounded-xl border p-2 transition-all ${
                          active
                            ? 'border-amber-400 bg-[#151D30] ring-1 ring-amber-400/45 shadow-[0_0_20px_rgba(255,176,32,0.18)]'
                            : 'border-slate-800 bg-[#080D16] hover:border-amber-400/55'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                            setGridPopoutOpen(false);
                          }}
                          className="block w-full text-left cursor-pointer"
                        >
                          <div
                            className={`relative aspect-square w-full overflow-hidden rounded-lg p-1.5 ${
                              item.result && compare !== 'before' ? 'bg-slate-100' : 'bg-[#050811]'
                            }`}
                          >
                            <img
                              src={src}
                              alt={item.name}
                              className="h-full w-full object-contain"
                            />
                            <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            {item.state === 'done' && (
                              <span className="absolute right-1.5 bottom-1.5 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-bold text-[#060A13]">
                                SVG ✓
                              </span>
                            )}
                          </div>
                          <p className="mt-2 text-xs font-semibold text-white truncate">
                            {item.name}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400 truncate">
                            {item.state === 'working'
                              ? `Converting ${Math.round(item.progress)}%`
                              : item.state === 'done'
                                ? 'Colouring page ready'
                                : item.state === 'error'
                                  ? 'Try again'
                                  : item.original.dimensions}
                          </p>
                        </button>

                        <div className="mt-2 flex items-center justify-between gap-1 pt-2 border-t border-slate-800/80">
                          {item.result ? (
                            <button
                              type="button"
                              onClick={() =>
                                downloadText(
                                  `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-colouring-page.svg`,
                                  decodeURIComponent(item.result!.split(',').slice(1).join(','))
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B121D] px-2 py-1 text-[10px] font-semibold text-amber-200 hover:border-amber-400 cursor-pointer"
                            >
                              <Download className="h-3 w-3" />
                              SVG
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={item.state === 'working' || busy}
                              onClick={() => void convertOne(item.id)}
                              className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 border border-amber-400/50 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30 cursor-pointer disabled:opacity-40"
                            >
                              <Sparkles className="h-3 w-3" />
                              Convert
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="p-1 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {items.length < MAX_PAGES && (
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-amber-400/45 bg-amber-500/8 p-4 text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer min-h-[180px]"
                    >
                      <Plus className="h-6 w-6" />
                      <span className="text-xs font-bold">Add Artwork</span>
                      <span className="text-[10px] font-mono text-amber-200/75">
                        {MAX_PAGES - items.length} slot{MAX_PAGES - items.length === 1 ? '' : 's'} left
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/85">
              <span className="text-[11px] text-slate-400">
                Click any artwork to preview on the 3D T-Shirt &amp; Fisheye Lens Orb.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!items.length || !hasPending || busy}
                  onClick={() => void convertAll()}
                  className="ab-orange-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Convert All
                </button>
                <button
                  type="button"
                  disabled={!completed}
                  onClick={downloadBatch}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 px-4 py-2 text-xs font-bold text-amber-200 cursor-pointer disabled:opacity-40"
                >
                  <FolderArchive className="h-3.5 w-3.5" />
                  Download ZIP ({completed})
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </main>
  );
}
