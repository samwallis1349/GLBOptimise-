/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { removeBackground } from './utils/removeBackground';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { zipSync } from 'fflate';
import { Download, KeyRound, Loader2, X } from 'lucide-react';
import {
  ASSETBENCH_APP_ICON,
  ASSETBENCH_BRAND_LOGO,
  BULK_DISCOUNT_RATE,
  BULK_DISCOUNT_THRESHOLD,
  COLOR_SWATCHES,
  INITIAL_DESIGNS,
  OWNER_BRAND_LOGO_STORAGE_KEY,
  OWNER_DESIGNS_STORAGE_KEY,
  OWNER_PASSCODES,
  PRODUCT_MAP,
  PRODUCTS,
} from './data/catalog';
import { BackdropId } from './data/backdrops';
import { DesignAsset, PlacementConfig, ProductId } from './types';
import {
  CameraPreset,
  HoodieViewMode,
  ShadowDepthPreset,
  SinglePhotoViewMode,
  ThreeMockupStageHandle,
  TShirtViewMode,
} from './components/ThreeMockupStage';
import { StudioDockCard } from './components/StudioDockCard';
import { CheckoutOverlay } from './components/CheckoutOverlay';
import { PodOverlay } from './components/PodOverlay';
import { TShirtBatchStudio } from './components/TShirtBatchStudio';

const DEFAULT_PLACEMENT: PlacementConfig = {
  scale: 0.96,
  offsetX: 0,
  offsetY: 0,
  cutout: true,
};

function loadSavedOwnerDesigns(): DesignAsset[] {
  try {
    const raw = localStorage.getItem(OWNER_DESIGNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is DesignAsset =>
        typeof item?.id === 'string' &&
        typeof item?.name === 'string' &&
        typeof item?.src === 'string'
    );
  } catch {
    return [];
  }
}

function saveOwnerDesigns(designs: DesignAsset[]) {
  try {
    const uploadedOnly = designs.filter((d) => d.isUploaded);
    localStorage.setItem(
      OWNER_DESIGNS_STORAGE_KEY,
      JSON.stringify(uploadedOnly)
    );
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

function readFileAsOptimizedDataUrl(
  file: File
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawUrl = String(reader.result);
      const img = new Image();
      img.onerror = () => resolve({ dataUrl: rawUrl, width: 1024, height: 1024 });
      img.onload = () => {
        const maxDim = 960;
        const ratio = Math.min(
          1,
          maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * ratio));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl: rawUrl,
            width: img.naturalWidth,
            height: img.naturalHeight,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const stageRef = useRef<ThreeMockupStageHandle>(null);

  const isTightEmbed = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('embed') === '1';
  }, []);

  const isToolMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'tool' || window.location.pathname.includes('/tshirt-tool');
  }, []);

  const [isExportingAll, setIsExportingAll] = useState(false);
  const [exportAllProgress, setExportAllProgress] = useState<string>('');

  const [designs, setDesigns] = useState<DesignAsset[]>(() => {
    const saved = loadSavedOwnerDesigns();
    return [...saved, ...INITIAL_DESIGNS];
  });
  const [selectedDesignId, setSelectedDesignId] = useState<string>(
    () => designs[0]?.id ?? INITIAL_DESIGNS[0].id
  );
  const [selectedProductId, setSelectedProductId] = useState<ProductId>('tshirt');
  const [selectedSizes, setSelectedSizes] = useState<Record<ProductId, string>>({
    tshirt: 'L',
    hoodie: 'L',
    cap: 'OSFA',
    tote: 'Std 15L',
    mug: '11oz',
    phonecase: 'iPhone 16',
    poster: 'A2',
  });
  const [selectedSwatchId, setSelectedSwatchId] = useState<string>(
    COLOR_SWATCHES[0].id
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [selectedAddons, setSelectedAddons] = useState<ProductId[]>([]);
  const [placement, setPlacement] = useState<PlacementConfig>(() => ({
    ...DEFAULT_PLACEMENT,
    cutout: designs[0]?.preferCutout ?? true,
  }));
  const [activeModal, setActiveModal] = useState<'none' | 'checkout' | 'pod'>('none');

  // 3D Camera, Envato Photo Scene & Turntable Controls
  const [tshirtViewMode, setTshirtViewMode] = useState<TShirtViewMode>('ghost');
  const [hoodieViewMode, setHoodieViewMode] = useState<HoodieViewMode>('ghost');
  const [capViewMode, setCapViewMode] = useState<SinglePhotoViewMode>('ghost');
  const [toteViewMode, setToteViewMode] = useState<SinglePhotoViewMode>('ghost');
  const [shadowDepth, setShadowDepth] = useState<ShadowDepthPreset>('studio');
  const [backdropId, setBackdropId] = useState<BackdropId>('obsidian');
  const [movePrintMode, setMovePrintMode] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const [activeCamera, setActiveCamera] = useState<CameraPreset>('hero');
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [brandLogoSrc, setBrandLogoSrc] = useState<string>(() => {
    try {
      return localStorage.getItem(OWNER_BRAND_LOGO_STORAGE_KEY) || ASSETBENCH_BRAND_LOGO;
    } catch {
      return ASSETBENCH_BRAND_LOGO;
    }
  });

  // Owner-Only Upload Mode (hidden from regular visitors)
  const [isOwnerMode, setIsOwnerMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('owner') === '1' || params.get('admin') === '1') {
      return true;
    }
    return sessionStorage.getItem('assetbench_owner_unlocked') === '1';
  });
  const [showOwnerPinModal, setShowOwnerPinModal] = useState(false);
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [ownerPinError, setOwnerPinError] = useState(false);

  // Secret keyboard shortcut Ctrl+Shift+U / Cmd+Shift+U for owner upload mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        if (isOwnerMode) {
          setIsOwnerMode(false);
          sessionStorage.removeItem('assetbench_owner_unlocked');
        } else {
          setShowOwnerPinModal(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOwnerMode]);

  // Import individual transparent graphics handed off from Alpha Cutout (?import=cutout)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('import') !== 'cutout') return;
    try {
      const raw = localStorage.getItem('ab_alpha_cutout_to_merch_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        items?: Array<{ id?: string; name?: string; dataUrl?: string; width?: number; height?: number }>;
        selectedIndex?: number;
      };
      if (!Array.isArray(parsed?.items) || parsed.items.length === 0) return;

      const imported: DesignAsset[] = parsed.items
        .filter(
          (item): item is { id?: string; name?: string; dataUrl: string; width?: number; height?: number } =>
            typeof item?.dataUrl === 'string' && item.dataUrl.startsWith('data:image/')
        )
        .slice(0, 10)
        .map((item, idx) => ({
          id: typeof item.id === 'string' && item.id.startsWith('cutout-import-')
            ? item.id
            : `cutout-import-${Date.now()}-${idx}`,
          name: (item.name || `Cutout #${idx + 1}`).replace(/[<>]/g, '').slice(0, 40),
          src: item.dataUrl,
          dimensions:
            item.width && item.height ? `${item.width} × ${item.height} px` : 'From SpriteSheet Forge',
          collection: 'SpriteSheet Forge',
          preferCutout: false,
        }));

      if (imported.length === 0) return;
      const selIdx =
        typeof parsed.selectedIndex === 'number' &&
        parsed.selectedIndex >= 0 &&
        parsed.selectedIndex < imported.length
          ? parsed.selectedIndex
          : 0;

      setDesigns((prev) => [
        ...imported,
        ...prev.filter((p) => !p.id.startsWith('cutout-import-')),
      ]);
      setSelectedDesignId(imported[selIdx].id);
      setPlacement((prev) => ({ ...prev, offsetX: 0, offsetY: 0, cutout: false }));
    } catch {
      // Ignore malformed handoff payload
    }
  }, []);

  // 21 Nov: ?art=/vault/<file>.webp&name=<name> opens a picture from the Vault (a character's art, a Vault sprite) as
  // the design - only pictures from this site's /vault/ folder.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const art = q.get('art') || '';
    if (!/^\/vault\/[a-z0-9-]+(\/[a-z0-9-]+)?\.(webp|png)(\?v=\d+)?$/i.test(art)) return;
    const name = (q.get('name') || 'Vault art').replace(/[<>]/g, '').slice(0, 40);
    const linked: DesignAsset = { id: 'vault-link', name, src: art, dimensions: 'From the Vault', collection: 'Vault', preferCutout: false };
    setDesigns((prev) => [linked, ...prev.filter((p) => p.id !== 'vault-link')]);
    setSelectedDesignId('vault-link');
    setPlacement((prev) => ({ ...prev, offsetX: 0, offsetY: 0, cutout: false }));
  }, []);

  // 20 Nov: designs the Vault Artist sent to the site (worker/merch.js) come first; ?design=<id> opens one.
  useEffect(() => {
    let cancelled = false;
    const wanted = new URLSearchParams(window.location.search).get('design');
    fetch('/api/merch/designs')
      .then((r) => (r.ok ? r.json() : { designs: [] }))
      .then((j: { designs?: Array<{ id: string; name: string; src: string; dimensions?: string; collection?: string }> }) => {
        if (cancelled || !Array.isArray(j.designs) || !j.designs.length) return;
        const live: DesignAsset[] = j.designs.map((d) => ({
          id: `va-${d.id}`,
          name: d.name,
          src: d.src,
          dimensions: d.dimensions || 'Transparent PNG',
          collection: d.collection || 'Vault Artist',
          preferCutout: false,
        }));
        // 21 Nov (user: "load into the vault artist what we already have in the tool, let me delete them from in
        // there"): the built-in designs now live on the site with the rest, so the site's list replaces them - delete one
        // in the Vault Artist and it's gone here. The built-in set only comes back if the site has no designs at all.
        const builtIn = new Set(INITIAL_DESIGNS.map((d) => d.id));
        setDesigns((prev) => [
          ...prev.filter((p) => p.id.startsWith('cutout-import-') || p.id === 'vault-link'),
          ...live,
          ...prev.filter((p) => p.isUploaded),
        ]);
        setSelectedDesignId((cur) => (builtIn.has(cur) ? (wanted && live.some((d) => d.id === `va-${wanted}`) ? `va-${wanted}` : live[0].id) : cur));
        const pick = wanted && live.find((d) => d.id === `va-${wanted}`);
        if (pick) {
          setSelectedDesignId(pick.id);
          setPlacement((prev) => ({ ...prev, offsetX: 0, offsetY: 0, cutout: false }));
        }
      })
      .catch(() => { /* offline or no Worker: the built-in designs stand */ });
    return () => { cancelled = true; };
  }, []);

  const activeDesign = useMemo(
    () => designs.find((d) => d.id === selectedDesignId) ?? designs[0],
    [designs, selectedDesignId]
  );

  const activeProduct = PRODUCT_MAP[selectedProductId];
  const activeSwatch =
    COLOR_SWATCHES.find((s) => s.id === selectedSwatchId) ?? COLOR_SWATCHES[0];
  const activeSize = selectedSizes[selectedProductId] ?? activeProduct.defaultSize;

  const upsellProducts = useMemo(() => {
    const order: ProductId[] = ['poster', 'hoodie', 'cap', 'tote', 'mug', 'phonecase', 'tshirt'];
    return order
      .filter((id) => id !== selectedProductId)
      .slice(0, 3)
      .map((id) => PRODUCT_MAP[id]);
  }, [selectedProductId]);

  const activeAddonProducts = useMemo(
    () =>
      selectedAddons
        .filter((id) => id !== selectedProductId)
        .map((id) => PRODUCT_MAP[id]),
    [selectedAddons, selectedProductId]
  );

  const hasBulkDiscount = quantity >= BULK_DISCOUNT_THRESHOLD;
  const baseItemsSubtotal = activeProduct.price * quantity;
  const addonsSubtotal = activeAddonProducts.reduce(
    (sum, item) => sum + item.addonPrice,
    0
  );
  const subtotal = baseItemsSubtotal + addonsSubtotal;
  const discountAmount = hasBulkDiscount ? baseItemsSubtotal * BULK_DISCOUNT_RATE : 0;
  const totalPrice = subtotal - discountAmount;
  const effectiveUnitPrice = hasBulkDiscount
    ? activeProduct.price * (1 - BULK_DISCOUNT_RATE)
    : activeProduct.price;

  const handleSelectProduct = (id: ProductId) => {
    setSelectedProductId(id);
    setActiveCamera('hero');
    setSelectedAddons((prev) => prev.filter((addonId) => addonId !== id));
    setPlacement((prev) => ({
      ...prev,
      offsetX: 0,
      offsetY: 0,
    }));
  };

  const handleUploadFiles = async (fileList: FileList) => {
    const imageFiles = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/')
    );
    if (imageFiles.length === 0) return;

    const added: DesignAsset[] = [];
    for (const file of imageFiles) {
      try {
        const { dataUrl, width, height } = await readFileAsOptimizedDataUrl(file);
        const cleanName = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 26);

        added.push({
          id: `owner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName || 'Custom Asset',
          src: dataUrl,
          dimensions: `${width} × ${height} px`,
          collection: isOwnerMode ? 'Owner Upload' : 'Your upload',
          isUploaded: true,
          preferCutout: true,
        });
      } catch {
        // Skip unreadable file
      }
    }

    if (added.length > 0) {
      setDesigns((prev) => {
        const next = [...added, ...prev];
        saveOwnerDesigns(next);
        return next;
      });
      setSelectedDesignId(added[0].id);
      setPlacement(DEFAULT_PLACEMENT);
    }
  };

  // 3 Dec 2026 (user: "add an upload image feature, include a remove background feature"): one click takes the
  // backdrop off an uploaded picture (utils/removeBackground.ts, in the browser). The design gets a new id so the
  // renderer's artwork cache can't show the old one; the upload as it was is kept for Undo.
  const [bgBusy, setBgBusy] = useState(false);
  const [bgNote, setBgNote] = useState('');
  const handleRemoveBackground = async (id: string, strength = 1) => {
    const d = designs.find((x) => x.id === id);
    if (!d || bgBusy) return;
    setBgBusy(true);
    setBgNote('');
    try {
      const original = d.originalSrc ?? d.src;
      const res = await removeBackground(original, strength);
      if (!res.changed) {
        setBgNote('This image already has a transparent background.');
        return;
      }
      const next: DesignAsset = {
        ...d,
        id: `${d.id.replace(/-nobg\d*$/, '')}-nobg${strength}`,
        src: res.dataUrl,
        originalSrc: original,
        bgRemoved: strength,
        dimensions: `${res.width} × ${res.height} px`,
        preferCutout: false,
      };
      setDesigns((prev) => {
        const list = prev.map((x) => (x.id === id ? next : x));
        saveOwnerDesigns(list);
        return list;
      });
      setSelectedDesignId(next.id);
      setPlacement((p) => ({ ...p, cutout: true }));
      setBgNote(`Background removed (${Math.round(res.removed * 100)}% of the picture).`);
    } catch (e) {
      setBgNote(e instanceof Error ? e.message : 'Could not remove the background.');
    } finally {
      setBgBusy(false);
    }
  };
  const handleRestoreBackground = (id: string) => {
    const d = designs.find((x) => x.id === id);
    if (!d?.originalSrc) return;
    const back: DesignAsset = { ...d, id: d.id.replace(/-nobg\d*$/, ''), src: d.originalSrc, originalSrc: undefined, bgRemoved: undefined, preferCutout: true };
    setDesigns((prev) => {
      const list = prev.map((x) => (x.id === id ? back : x));
      saveOwnerDesigns(list);
      return list;
    });
    setSelectedDesignId(back.id);
    setBgNote('Original image restored.');
  };

  const handleDeleteDesign = (id: string) => {
    setDesigns((prev) => {
      const next = prev.filter((d) => d.id !== id);
      saveOwnerDesigns(next);
      if (selectedDesignId === id && next.length > 0) {
        setSelectedDesignId(next[0].id);
      }
      return next;
    });
  };

  const handleUploadBrandLogo = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    try {
      const { dataUrl } = await readFileAsOptimizedDataUrl(file);
      setBrandLogoSrc(dataUrl);
      try {
        localStorage.setItem(OWNER_BRAND_LOGO_STORAGE_KEY, dataUrl);
      } catch {
        // Ignore storage quota overflow
      }
    } catch {
      // Ignore unreadable file
    }
  };

  const handleToggleAddon = (id: ProductId) => {
    setSelectedAddons((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleChangePlacement = (next: Partial<PlacementConfig>) => {
    setPlacement((prev) => ({ ...prev, ...next }));
  };

  const handleUnlockOwner = (e: React.FormEvent) => {
    e.preventDefault();
    if (OWNER_PASSCODES.includes(ownerPinInput.trim().toLowerCase())) {
      setIsOwnerMode(true);
      sessionStorage.setItem('assetbench_owner_unlocked', '1');
      setShowOwnerPinModal(false);
      setOwnerPinInput('');
      setOwnerPinError(false);
    } else {
      setOwnerPinError(true);
    }
  };

  const handleCameraPreset = (preset: CameraPreset) => {
    setActiveCamera(preset);
    stageRef.current?.setCameraPreset(preset);
  };

  const handleExportSnapshot = () => {
    const dataUrl = stageRef.current?.captureSnapshot();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.download = `assetbench-mockup-${activeProduct.id}-${activeDesign.id}.png`;
    link.href = dataUrl;
    link.click();
  };

  const handleExportAllMockups = async () => {
    if (isExportingAll || !stageRef.current) return;
    setIsExportingAll(true);
    const originalProduct = selectedProductId;
    const originalSpin = autoSpin;
    setAutoSpin(false);
    const files: Record<string, Uint8Array> = {};
    const waitFrame = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    try {
      for (let i = 0; i < PRODUCTS.length; i++) {
        const prod = PRODUCTS[i];
        setExportAllProgress(`${i + 1}/${PRODUCTS.length} · ${prod.shortName}`);
        setSelectedProductId(prod.id);
        await waitFrame();
        await new Promise((r) => window.setTimeout(r, 280));
        await waitFrame();
        const dataUrl = stageRef.current?.captureSnapshot();
        if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
          const b64 = dataUrl.slice('data:image/png;base64,'.length);
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
          const safeDesign = activeDesign.id.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
          files[`${safeDesign}_${prod.id}.png`] = bytes;
        }
      }
      if (Object.keys(files).length > 0) {
        const zipped = zipSync(files, { level: 0 });
        const blob = new Blob([zipped], { type: 'application/zip' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `assetbench-all-mockups-${activeDesign.id.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.zip`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } finally {
      setSelectedProductId(originalProduct);
      setAutoSpin(originalSpin);
      setIsExportingAll(false);
      setExportAllProgress('');
    }
  };

  const handleDownloadAppZip = async () => {
    if (isDownloadingZip) return;
    setIsDownloadingZip(true);
    setZipError(null);
    try {
      const response = await fetch('/api/download-app.zip');
      if (!response.ok) {
        throw new Error(`Archive request failed (${response.status})`);
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'assetbench-merch-studio.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err: unknown) {
      setZipError(
        err instanceof Error ? err.message : 'Unable to download archive.'
      );
    } finally {
      setIsDownloadingZip(false);
    }
  };

  // The local /tools/tshirt-tool/ duplicate is a focused batch colouring-page workflow.
  // The main Merch Studio route keeps the original multi-product experience.
  if (window.location.pathname.includes('/tshirt-tool/')) {
    return <TShirtBatchStudio />;
  }

  return (
    <main
      className={`min-h-screen w-full ab-stage-bg flex flex-col items-center justify-center gap-3.5 ${
        isTightEmbed ? 'p-0' : 'px-3 py-4 sm:px-6 sm:py-6'
      }`}
    >
      {/* ONE SELF-CONTAINED CARD FOR A 2-SLOT OR 3-SLOT EMBED ON ASSETBENCH.CO.UK */}
      <StudioDockCard
        stageRef={stageRef}
        brandLogoSrc={brandLogoSrc}
        onUploadBrandLogo={handleUploadBrandLogo}
        tshirtViewMode={tshirtViewMode}
        onSelectTShirtViewMode={(mode) => {
          setTshirtViewMode(mode);
          setMovePrintMode(false);
        }}
        hoodieViewMode={hoodieViewMode}
        onSelectHoodieViewMode={(mode) => {
          setHoodieViewMode(mode);
          setMovePrintMode(false);
        }}
        capViewMode={capViewMode}
        onSelectCapViewMode={(mode) => {
          setCapViewMode(mode);
          setMovePrintMode(false);
        }}
        toteViewMode={toteViewMode}
        onSelectToteViewMode={(mode) => {
          setToteViewMode(mode);
          setMovePrintMode(false);
        }}
        shadowDepth={shadowDepth}
        onCycleShadowDepth={() =>
          setShadowDepth((prev) =>
            prev === 'studio' ? 'deep' : prev === 'deep' ? 'soft' : 'studio'
          )
        }
        backdropId={backdropId}
        onSelectBackdrop={setBackdropId}
        isTightEmbed={isTightEmbed}
        isToolMode={isToolMode}
        onExportAllMockups={handleExportAllMockups}
        isExportingAll={isExportingAll}
        exportAllProgress={exportAllProgress}
        movePrintMode={movePrintMode}
        onToggleMovePrint={() => setMovePrintMode((v) => !v)}
        activeCamera={activeCamera}
        onSelectCamera={handleCameraPreset}
        autoSpin={autoSpin}
        onToggleSpin={() => setAutoSpin((s) => !s)}
        onExportSnapshot={handleExportSnapshot}
        designs={designs}
        selectedDesignId={activeDesign.id}
        onSelectDesign={(id) => {
          setSelectedDesignId(id);
          const chosen = designs.find((d) => d.id === id);
          setPlacement((prev) => ({
            ...prev,
            offsetX: 0,
            offsetY: 0,
            cutout: chosen?.preferCutout ?? true,
          }));
        }}
        onUploadFiles={handleUploadFiles}
        onDeleteDesign={handleDeleteDesign}
        onRemoveBackground={handleRemoveBackground}
        onRestoreBackground={handleRestoreBackground}
        bgBusy={bgBusy}
        bgNote={bgNote}
        isOwnerMode={isOwnerMode}
        onRequestOwnerUnlock={() => setShowOwnerPinModal(true)}
        onExitOwnerMode={() => {
          setIsOwnerMode(false);
          sessionStorage.removeItem('assetbench_owner_unlocked');
        }}
        selectedProductId={selectedProductId}
        onSelectProduct={handleSelectProduct}
        activeProduct={activeProduct}
        activeSize={activeSize}
        onSelectSize={(size) =>
          setSelectedSizes((prev) => ({ ...prev, [selectedProductId]: size }))
        }
        swatches={COLOR_SWATCHES}
        selectedSwatchId={selectedSwatchId}
        onSelectSwatch={setSelectedSwatchId}
        placement={placement}
        onChangePlacement={handleChangePlacement}
        onResetPlacement={() =>
          setPlacement({
            ...DEFAULT_PLACEMENT,
            cutout: activeDesign.preferCutout ?? true,
          })
        }
        quantity={quantity}
        onChangeQuantity={setQuantity}
        hasBulkDiscount={hasBulkDiscount}
        discountAmount={discountAmount}
        effectiveUnitPrice={effectiveUnitPrice}
        totalPrice={totalPrice}
        upsellProducts={upsellProducts}
        selectedAddons={selectedAddons}
        onToggleAddon={handleToggleAddon}
        onOpenCheckout={() => setActiveModal('checkout')}
      />

      {!isTightEmbed && (
        <div className="ab-three-card-span flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-slate-800/80 bg-[#0A0F1A]/90 px-4 py-2.5 text-[11px] text-slate-400">
          <span>
            Export full source code + assets for{' '}
            <span className="font-semibold text-slate-200">assetbench.co.uk</span>{' '}
            (append <code className="text-amber-400">?embed=1</code> to hide this bar)
          </span>
          <div className="flex items-center gap-2.5">
            {zipError && <span className="text-red-400">{zipError}</span>}
            <button
              type="button"
              onClick={handleDownloadAppZip}
              disabled={isDownloadingZip}
              className="ab-orange-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer disabled:opacity-60"
            >
              {isDownloadingZip ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {isDownloadingZip
                ? 'Packaging .zip...'
                : 'Download App (.zip)'}
            </button>
          </div>
        </div>
      )}

      {/* In-Widget Checkout Overlay */}
      {activeModal === 'checkout' && (
        <CheckoutOverlay
          product={activeProduct}
          design={activeDesign}
          swatch={activeSwatch}
          size={activeSize}
          quantity={quantity}
          addons={activeAddonProducts}
          subtotal={subtotal}
          discountAmount={discountAmount}
          totalPrice={totalPrice}
          onClose={() => setActiveModal('none')}
        />
      )}

      {/* In-Widget Free AI POD Listing & Fulfillment Overlay */}
      {activeModal === 'pod' && (
        <PodOverlay
          product={activeProduct}
          design={activeDesign}
          swatch={activeSwatch}
          size={activeSize}
          placement={placement}
          onApplySwatch={(swatchId) => setSelectedSwatchId(swatchId)}
          onClose={() => setActiveModal('none')}
        />
      )}

      {/* Hidden Owner PIN Unlock Modal (triggered by double-clicking AssetBench logo or Ctrl+Shift+U) */}
      {showOwnerPinModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="AssetBench Owner Access"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070D]/90 p-4"
        >
          <div className="w-full max-w-xs rounded-2xl border border-amber-400/40 bg-[#0B101C] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <img
                  src={ASSETBENCH_APP_ICON}
                  alt="AssetBench"
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 rounded-md shrink-0"
                />
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Owner Upload Access
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowOwnerPinModal(false);
                  setOwnerPinError(false);
                }}
                aria-label="Close owner modal"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleUnlockOwner} className="mt-3.5 flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-[11px] text-slate-300">
                Owner Passcode
                <input
                  type="password"
                  autoFocus
                  value={ownerPinInput}
                  onChange={(e) => {
                    setOwnerPinInput(e.target.value);
                    setOwnerPinError(false);
                  }}
                  placeholder="Enter passcode"
                  className="rounded-lg border border-slate-700 bg-[#060A13] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </label>
              {ownerPinError && (
                <p className="text-[11px] text-red-400">
                  Incorrect passcode. Try &ldquo;assetbench&rdquo; or &ldquo;2026&rdquo;.
                </p>
              )}
              <button
                type="submit"
                className="ab-orange-btn w-full rounded-full py-2 text-xs font-bold text-white cursor-pointer"
              >
                Unlock Upload to Tool
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
