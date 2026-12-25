import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Check,
  ChevronDown,
  ClipboardPaste,
  Download,
  FileArchive,
  FileCode2,
  Film,
  Grid,
  Image as ImageIcon,
  Info,
  Layers,
  Lock,
  Palette,
  Receipt,
  RefreshCw,
  Settings,
  Sparkles,
  Star,
  Type,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  AnimationName,
  BootstrapPayload,
  CharacterProject,
  CharacterStyle,
  CharacterType,
  DirectionMode,
  InputMethod,
  PhysicsEngineId,
  PipelineStageId,
  ProductTier,
  PurchaseRecord,
  StandardModelProject,
} from './factory/types';
import {
  derivePaletteFromPrompt,
  extractPaletteFromImage,
  type RiggedCharacterHandle,
} from './factory/generation/characterBuilder';
import {
  renderAnimationCardThumbnails,
  renderCompleteSpritePacks,
  type CompleteSpriteBundle,
} from './factory/isometric/isometricRenderer';
import {
  PHYSICS_ENGINES,
  PRODUCT_TIERS,
  canPurchaseTier,
  confirmTierCheckout,
  isTierPurchased,
  verifyServerDownloadEntitlement,
} from './factory/payments/pricing';
import { runIncrementalPipeline } from './factory/pipeline/pipelineOrchestrator';
import {
  buildVerifiedCharacterZip,
  exportObjectToFbxAscii,
  exportObjectToGlb,
  triggerBlobDownload,
} from './factory/export/zipPackager';
import { CharacterViewport } from './components/CharacterViewport';
import { OutputPreviewModal, type InspectorTab } from './components/OutputPreviewModal';
import { CheckoutModal } from './components/CheckoutModal';
import { StandardModelView } from './components/StandardModelView';
import { StudioDrawers, type DrawerKind } from './components/StudioDrawers';
import { GenerateButton } from './components/GenerateButton';
import { AssetBenchLogo } from './components/AssetBenchLogo';

const STYLES: CharacterStyle[] = [
  'Stylised 3D',
  'Realistic',
  'Cartoon',
  'Low-poly',
  'Fantasy',
  'Sci-fi',
];

const PIPELINE_STEPS: Array<{ id: PipelineStageId; label: string }> = [
  { id: 'generate', label: 'Generate' },
  { id: 'validate', label: 'Validate' },
  { id: 'remesh', label: 'Remesh' },
  { id: 'rig', label: 'Rig' },
  { id: 'animate', label: 'Animate' },
  { id: 'render_sprites', label: 'Render Sprites' },
  { id: 'package', label: 'Package' },
];

const FIVE_ANIM_CARDS: Array<{ id: AnimationName; label: string; requiresGameReady: boolean }> = [
  { id: 'idle', label: 'Idle', requiresGameReady: false },
  { id: 'walk', label: 'Walk', requiresGameReady: false },
  { id: 'run', label: 'Run', requiresGameReady: false },
  { id: 'attack', label: 'Attack', requiresGameReady: true },
  { id: 'hit', label: 'Hit', requiresGameReady: true },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<'character_factory' | 'standard_model'>('character_factory');
  const [loading, setLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const [customer, setCustomer] = useState<BootstrapPayload['customer']>({
    id: 'cust_studio_01',
    name: 'Studio Creator',
    email: 'creator@assetbench.studio',
    planLabel: 'Studio Pay-As-You-Go',
  });
  const [meshyConfigured, setMeshyConfigured] = useState(false);
  const [weaponBakerUrl, setWeaponBakerUrl] = useState('https://assetbench.dev/weapon-baker');
  const [characters, setCharacters] = useState<CharacterProject[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState<string>('');
  const [standardModels, setStandardModels] = useState<StandardModelProject[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);

  // Input panel state
  const [inputMethod, setInputMethod] = useState<InputMethod>('image');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState<string | null>(null);
  const [uploadedServerUrl, setUploadedServerUrl] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [promptText, setPromptText] = useState('');
  const [appearanceText, setAppearanceText] = useState('');
  const [clothingText, setClothingText] = useState('');
  const [referenceText, setReferenceText] = useState('');
  const [showAdvancedText, setShowAdvancedText] = useState(false);
  const [style, setStyle] = useState<CharacterStyle>('Stylised 3D');
  const [characterType, setCharacterType] = useState<CharacterType>('Humanoid');
  const [physicsEnabled, setPhysicsEnabled] = useState<boolean>(false);
  const [selectedPhysicsEngines, setSelectedPhysicsEngines] = useState<PhysicsEngineId[]>(['physx']);

  // Active viewport & pipeline state
  const [activeAnimation, setActiveAnimation] = useState<AnimationName>('idle');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPipelineRunning, setIsPipelineRunning] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isRenderingSprites, setIsRenderingSprites] = useState(false);
  const [statusToast, setStatusToast] = useState<{ kind: 'info' | 'error' | 'success'; text: string } | null>(null);

  const [spriteBundles, setSpriteBundles] = useState<Record<string, CompleteSpriteBundle>>({});
  const [cardThumbs, setCardThumbs] = useState<Record<string, { heroThumb: string; cards: Partial<Record<AnimationName, string>> }>>({});

  // Modals & Drawers
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('zip');
  const [checkoutTargetTier, setCheckoutTargetTier] = useState<Exclude<ProductTier, 'none'> | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind>(null);

  const characterHandleRef = useRef<RiggedCharacterHandle | null>(null);
  const activeCharacter = characters.find((c) => c.id === activeCharacterId) || characters[0];

  const notify = (kind: 'info' | 'error' | 'success', text: string) => {
    setStatusToast({ kind, text });
    window.setTimeout(() => {
      setStatusToast((prev) => (prev?.text === text ? null : prev));
    }, 5200);
  };

  // Bootstrap from server store
  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/bootstrap');
        if (!res.ok) throw new Error('Unable to reach AssetBench studio server.');
        const data = (await res.json()) as BootstrapPayload;
        setCustomer(data.customer);
        setMeshyConfigured(data.meshyConfigured);
        setWeaponBakerUrl(data.weaponBakerUrl);
        setCharacters(data.characters);
        const firstChar = data.characters[0];
        setActiveCharacterId(firstChar?.id || '');
        if (firstChar?.physics) {
          setPhysicsEnabled(Boolean(firstChar.physics.enabled));
          setSelectedPhysicsEngines(
            firstChar.physics.engines?.length ? firstChar.physics.engines : ['physx'],
          );
        }
        setStandardModels(data.standardModels);
        setPurchases(data.purchases);
      } catch (e) {
        setBootstrapError(e instanceof Error ? e.message : 'Failed to initialize AssetBench.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Capture crisp pose thumbnails when a 3D character mounts in the viewport
  const handleCharacterHandleReady = useCallback(
    (handle: RiggedCharacterHandle) => {
      characterHandleRef.current = handle;
      if (!activeCharacter) return;
      const charId = activeCharacter.id;

      // Defer snapshot slightly so initial mount renders instantaneously
      window.setTimeout(() => {
        if (characterHandleRef.current !== handle) return;
        try {
          const thumbs = renderAnimationCardThumbnails(handle, ['idle', 'walk', 'run', 'attack', 'hit']);
          setCardThumbs((prev) => ({ ...prev, [charId]: thumbs }));

          // If character already owns Game Ready and sprites aren't cached yet in memory, render them
          if (activeCharacter.purchasedTier === 'game_ready' && !spriteBundles[charId]) {
            const bundle = renderCompleteSpritePacks(handle, {
              tier: activeCharacter.purchasedTier,
              pixelSize: activeCharacter.spriteResolution,
              directionMode: activeCharacter.directionMode,
              frameCount: 8,
            });
            setSpriteBundles((prev) => ({ ...prev, [charId]: bundle }));
          }
        } catch {
          // Graceful fallback if context busy
        }
      }, 120);
    },
    [activeCharacter?.id, activeCharacter?.purchasedTier, activeCharacter?.spriteResolution, activeCharacter?.directionMode],
  );

  const handleImageFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Please upload a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      notify('error', 'Image exceeds 10MB upload limit.');
      return;
    }

    const safeName = file.name && file.name.trim() ? file.name : `pasted-character.${file.type.split('/')[1] || 'png'}`;
    setUploadedFileName(safeName);
    const reader = new FileReader();
    reader.onload = () => setUploadedImageDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);

    // Upload to server endpoint for validation & persistence
    const fd = new FormData();
    fd.append('image', file, safeName);
    try {
      const res = await fetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setUploadedServerUrl(data.url);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Image upload failed.');
    }
  }, [notify]);

  const handlePasteFromClipboardButton = async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      notify('info', 'Press Ctrl+V (or ⌘V) anywhere on the page to paste an image.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => ['image/png', 'image/jpeg', 'image/webp'].includes(t));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType === 'image/jpeg' ? 'jpg' : imgType === 'image/webp' ? 'webp' : 'png';
          const file = new File([blob], `pasted-character.${ext}`, { type: imgType });
          setInputMethod('image');
          await handleImageFile(file);
          notify('success', 'Character image pasted from clipboard.');
          return;
        }
      }
      notify('error', 'No PNG, JPG, or WEBP image found in clipboard. Copy an image first or press Ctrl+V.');
    } catch {
      notify('info', 'Browser clipboard access requires keyboard paste — press Ctrl+V (or ⌘V) anywhere here.');
    }
  };

  // Global Ctrl+V / Cmd+V image paste support on Character Factory tab
  useEffect(() => {
    if (activeTab !== 'character_factory') return;
    const onWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          const mime = ['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)
            ? blob.type
            : 'image/png';
          const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
          const pastedFile = new File([blob], blob.name || `pasted-character.${ext}`, { type: mime });
          setInputMethod('image');
          void handleImageFile(pastedFile);
          notify('success', 'Character image pasted from clipboard.');
          return;
        }
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [activeTab, handleImageFile, notify]);

  const handleGenerateNewCharacter = async () => {
    if (characterType !== 'Humanoid') {
      notify('error', 'Quadruped support is planned as an upcoming extension. Select Humanoid.');
      return;
    }
    if (inputMethod === 'text' && promptText.trim().length < 3) {
      notify('error', 'Enter a character description before generating.');
      return;
    }
    if (inputMethod === 'image' && !uploadedImageDataUrl) {
      // Allow clicking Create Starter on the already-loaded studio character to open Starter checkout directly!
      if (activeCharacter && activeCharacter.purchasedTier === 'none') {
        setCheckoutError(null);
        setCheckoutTargetTier('starter');
        return;
      }
      notify('error', 'Drop a PNG, JPG, or WEBP reference image or switch to Text mode.');
      return;
    }

    setIsGenerating(true);
    try {
      const palette =
        inputMethod === 'image' && uploadedImageDataUrl
          ? await extractPaletteFromImage(uploadedImageDataUrl)
          : derivePaletteFromPrompt(`${promptText} ${appearanceText} ${clothingText}`, style);

      const res = await fetch('/api/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputMethod,
          prompt:
            inputMethod === 'text'
              ? promptText.trim()
              : `${style} humanoid character inspired by ${uploadedFileName || 'reference image'}`,
          appearance: appearanceText.trim(),
          clothingDetails: clothingText.trim(),
          referenceNotes: referenceText.trim(),
          sourceImageUrl: uploadedServerUrl || undefined,
          sourceImageDataUrl: uploadedImageDataUrl || undefined,
          style,
          characterType,
          palette,
          physics: {
            enabled: physicsEnabled,
            engines: selectedPhysicsEngines,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Character generation failed.');

      const created = data.character as CharacterProject;
      setCharacters((prev) => [created, ...prev]);
      setActiveCharacterId(created.id);
      setActiveAnimation('idle');

      // Wait briefly for viewport handle to mount, then run Starter preview pipeline
      window.setTimeout(async () => {
        if (!characterHandleRef.current) return;
        setIsPipelineRunning(true);
        try {
          await runIncrementalPipeline(created, characterHandleRef.current, 'starter', {
            onStageUpdate: (stages, patch) => {
              setCharacters((prev) =>
                prev.map((c) => (c.id === created.id ? { ...c, ...patch, stages } : c)),
              );
            },
            onSpritesReady: (bundle) => {
              setSpriteBundles((prev) => ({ ...prev, [created.id]: bundle }));
            },
          });
          notify('success', `${created.name} generated & rigged. Unlock Starter (£3) to export.`);
        } catch (pipeErr) {
          notify('error', pipeErr instanceof Error ? pipeErr.message : 'Pipeline error.');
        } finally {
          setIsPipelineRunning(false);
        }
      }, 260);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to generate character.');
    } finally {
      setIsGenerating(false);
    }
  };

  const openUpgradeCheckout = (targetTier: Exclude<ProductTier, 'none'>) => {
    if (!activeCharacter) return;
    const quote = canPurchaseTier(activeCharacter.purchasedTier, targetTier);
    if (!quote.canBuy) {
      if (isTierPurchased(activeCharacter.purchasedTier, targetTier)) {
        setInspectorTab(targetTier === 'game_ready' ? 'isometric' : 'zip');
        setInspectorOpen(true);
      } else {
        notify('info', quote.reason || 'Purchase previous tier first.');
      }
      return;
    }
    setCheckoutError(null);
    setCheckoutTargetTier(targetTier);
  };

  const handleConfirmCheckout = async () => {
    if (!activeCharacter || !checkoutTargetTier) return;
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const result = await confirmTierCheckout({
        characterId: activeCharacter.id,
        targetTier: checkoutTargetTier,
        paymentMethod: 'card_verified',
      });

      const updatedChar = result.character;
      setCustomer(result.customer);
      setPurchases((prev) => [result.purchase, ...prev]);
      setCharacters((prev) => prev.map((c) => (c.id === updatedChar.id ? updatedChar : c)));
      setCheckoutTargetTier(null);

      // Run ONLY the incremental pipeline stages needed for this newly unlocked tier!
      if (characterHandleRef.current) {
        setIsPipelineRunning(true);
        try {
          await runIncrementalPipeline(updatedChar, characterHandleRef.current, checkoutTargetTier, {
            onStageUpdate: (stages, patch) => {
              setCharacters((prev) =>
                prev.map((c) => (c.id === updatedChar.id ? { ...c, ...patch, stages } : c)),
              );
            },
            onSpritesReady: (bundle) => {
              setSpriteBundles((prev) => ({ ...prev, [updatedChar.id]: bundle }));
            },
          });
          notify(
            'success',
            `${checkoutTargetTier.replace('_', ' ').toUpperCase()} unlocked (£${updatedChar.totalSpentGbp} total). Deliverables ready!`,
          );
        } finally {
          setIsPipelineRunning(false);
        }
      }
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Payment confirmation failed.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleUpdateSpriteSettings = async (res: 32 | 48 | 64 | 96, dirMode: DirectionMode) => {
    if (!activeCharacter || !characterHandleRef.current) return;
    if (activeCharacter.purchasedTier === 'none' || activeCharacter.purchasedTier === 'starter') return;

    setIsRenderingSprites(true);
    try {
      const patchRes = await fetch(`/api/characters/${encodeURIComponent(activeCharacter.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spriteResolution: res, directionMode: dirMode }),
      });
      if (patchRes.ok) {
        const data = await patchRes.json();
        setCharacters((prev) => prev.map((c) => (c.id === activeCharacter.id ? data.character : c)));
      }
      const bundle = renderCompleteSpritePacks(characterHandleRef.current, {
        tier: activeCharacter.purchasedTier,
        pixelSize: res,
        directionMode: dirMode,
        frameCount: 8,
      });
      setSpriteBundles((prev) => ({ ...prev, [activeCharacter.id]: bundle }));
      notify('success', `Re-rendered sprites (${res}px · ${dirMode}).`);
    } finally {
      setIsRenderingSprites(false);
    }
  };

  const handleVerifiedZipDownload = async () => {
    if (!activeCharacter || !characterHandleRef.current) return;
    setIsExportingZip(true);
    try {
      // Strictly verify server-side payment entitlement before unlocking download!
      await verifyServerDownloadEntitlement(activeCharacter.id);

      let bundle = spriteBundles[activeCharacter.id] || null;
      if (!bundle && activeCharacter.purchasedTier === 'game_ready') {
        bundle = renderCompleteSpritePacks(characterHandleRef.current, {
          tier: activeCharacter.purchasedTier,
          pixelSize: activeCharacter.spriteResolution,
          directionMode: activeCharacter.directionMode,
          frameCount: 8,
        });
        setSpriteBundles((prev) => ({ ...prev, [activeCharacter.id]: bundle! }));
      }

      const { blob, filename, qcReport } = await buildVerifiedCharacterZip(
        activeCharacter,
        characterHandleRef.current.root,
        bundle,
      );

      if (!qcReport.passed) {
        notify('error', `Quality control check flagged an issue: ${qcReport.warnings.join(', ')}`);
        return;
      }

      // Persist verified QC report
      await fetch(`/api/characters/${encodeURIComponent(activeCharacter.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qcReport }),
      });
      setCharacters((prev) =>
        prev.map((c) => (c.id === activeCharacter.id ? { ...c, qcReport } : c)),
      );

      triggerBlobDownload(blob, filename);
      notify('success', `Downloaded ${filename} (${qcReport.fileCount} verified files).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download verification failed.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleSingleGlbDownload = async () => {
    if (!activeCharacter || !characterHandleRef.current) return;
    try {
      await verifyServerDownloadEntitlement(activeCharacter.id);
      const buf = await exportObjectToGlb(characterHandleRef.current.root);
      triggerBlobDownload(new Blob([buf], { type: 'model/gltf-binary' }), `${activeCharacter.name}.glb`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Purchase Starter (£3) to unlock GLB download.');
    }
  };

  const handleSingleFbxDownload = async () => {
    if (!activeCharacter || !characterHandleRef.current) return;
    if (activeCharacter.purchasedTier !== 'game_ready') {
      notify('info', 'Upgrade to Game Ready (+£9) to unlock FBX export.');
      return;
    }
    try {
      await verifyServerDownloadEntitlement(activeCharacter.id);
      const fbx = exportObjectToFbxAscii(
        characterHandleRef.current.root,
        activeCharacter.name,
        activeCharacter.rigReport?.boneNames || [],
      );
      triggerBlobDownload(new Blob([fbx], { type: 'text/plain' }), `${activeCharacter.name}.fbx`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'FBX export requires Game Ready entitlement.');
    }
  };

  const handleBrandLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Please upload a PNG, JPG, or WEBP logo.');
      return;
    }
    const fd = new FormData();
    fd.append('image', file);
    try {
      const upRes = await fetch('/api/uploads', { method: 'POST', body: fd });
      const upData = await upRes.json();
      if (!upRes.ok) throw new Error(upData.error || 'Logo upload failed.');

      const brandRes = await fetch('/api/brand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandLogoUrl: upData.url }),
      });
      const brandData = await brandRes.json();
      if (!brandRes.ok) throw new Error(brandData.error || 'Failed to save logo.');
      setCustomer(brandData.customer);
      notify('success', 'Business logo applied across the studio.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update logo.');
    }
  };

  const handleBrandLogoReset = async () => {
    const res = await fetch('/api/brand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brandLogoUrl: null }),
    });
    if (res.ok) {
      const data = await res.json();
      setCustomer(data.customer);
      notify('info', 'Restored default AssetBench emblem.');
    }
  };

  const handleDeleteCharacter = async (id: string) => {
    await fetch(`/api/characters/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setCharacters((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeCharacterId === id && next[0]) setActiveCharacterId(next[0].id);
      return next;
    });
  };

  const handleRetryStage = async () => {
    if (!activeCharacter || !characterHandleRef.current) return;
    const tier = activeCharacter.purchasedTier === 'none' ? 'starter' : activeCharacter.purchasedTier;
    setIsPipelineRunning(true);
    try {
      await runIncrementalPipeline(activeCharacter, characterHandleRef.current, tier, {
        onStageUpdate: (stages, patch) => {
          setCharacters((prev) =>
            prev.map((c) => (c.id === activeCharacter.id ? { ...c, ...patch, stages } : c)),
          );
        },
        onSpritesReady: (bundle) => {
          setSpriteBundles((prev) => ({ ...prev, [activeCharacter.id]: bundle }));
        },
      });
      notify('success', 'Pipeline resumed and completed cleanly.');
    } catch (e) {
      notify('error', e instanceof Error ? e.message : 'Retry failed.');
    } finally {
      setIsPipelineRunning(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0b09] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
          <p className="text-sm text-amber-200 font-medium">Loading AssetBench Studio…</p>
        </div>
      </div>
    );
  }

  if (bootstrapError || !activeCharacter) {
    return (
      <div className="min-h-screen bg-[#0b0b09] flex items-center justify-center p-6 text-center">
        <div className="ab-outer-frame rounded-3xl p-8 max-w-md space-y-3">
          <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
          <h1 className="text-lg font-semibold text-stone-100">Studio Connection Error</h1>
          <p className="text-xs text-stone-400">{bootstrapError || 'No active character loaded.'}</p>
        </div>
      </div>
    );
  }

  const persistActivePhysics = (nextEnabled: boolean, nextEngines: PhysicsEngineId[]) => {
    setPhysicsEnabled(nextEnabled);
    setSelectedPhysicsEngines(nextEngines);
    if (!activeCharacter) return;
    const nextPhysics = { enabled: nextEnabled, engines: nextEngines };
    setCharacters((prev) =>
      prev.map((c) => (c.id === activeCharacter.id ? { ...c, physics: nextPhysics } : c)),
    );
    void fetch(`/api/characters/${encodeURIComponent(activeCharacter.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ physics: nextPhysics }),
    });
  };

  const togglePhysicsEngine = (engineId: PhysicsEngineId) => {
    const exists = selectedPhysicsEngines.includes(engineId);
    const nextEngines = exists
      ? selectedPhysicsEngines.filter((id) => id !== engineId)
      : [...selectedPhysicsEngines, engineId];
    const safeEngines = nextEngines.length > 0 ? nextEngines : [engineId];
    persistActivePhysics(true, safeEngines);
  };

  const activeThumbs = cardThumbs[activeCharacter.id];
  const heroMiniThumb = activeThumbs?.heroThumb || activeCharacter.thumbnailDataUrl;
  const hasStarter = activeCharacter.purchasedTier !== 'none';
  const hasGameReady = activeCharacter.purchasedTier === 'game_ready';

  const outputTiles: Array<{ id: InspectorTab; label: string; icon: React.ReactNode; unlocked: boolean }> = [
    { id: 'glb', label: 'GLB', icon: <Box className="w-3.5 h-3.5" />, unlocked: hasStarter },
    { id: 'fbx', label: 'FBX', icon: <FileCode2 className="w-3.5 h-3.5" />, unlocked: hasGameReady },
    { id: 'pixel', label: 'Pixel', icon: <Grid className="w-3.5 h-3.5" />, unlocked: hasGameReady },
    { id: 'isometric', label: 'Iso', icon: <Layers className="w-3.5 h-3.5" />, unlocked: hasGameReady },
    { id: 'gifs', label: 'GIFs', icon: <Film className="w-3.5 h-3.5" />, unlocked: hasGameReady },
    { id: 'zip', label: 'ZIP', icon: <FileArchive className="w-3.5 h-3.5" />, unlocked: hasStarter },
  ];

  return (
    <div className="min-h-screen bg-[#0b0b09] px-2.5 py-2.5 sm:px-4 sm:py-3.5 flex items-start lg:items-center justify-center">
      {/* Compact Above-the-Fold Site Hero Frame */}
      <div className="w-full max-w-[1400px] rounded-[24px] ab-outer-frame px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-col gap-3">
        {/* ================================================================
            SLIM SITE HERO TOP BAR (3-Zone Contract)
        ================================================================ */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-amber-300/16">
          {/* Zone 1: Clean Single-Line Brand Mark */}
          <div className="flex items-center shrink-0">
            <AssetBenchLogo logoUrl={customer.brandLogoUrl} size="sm" showTagline={false} />
          </div>

          {/* Zone 2: Primary Mode Navigation */}
          <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Workspace mode">
            <button
              type="button"
              onClick={() => setActiveTab('character_factory')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'character_factory'
                  ? 'ab-amber-btn'
                  : 'bg-[#1a1916] border border-white/12 text-stone-300 hover:border-amber-400/40'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Character Factory</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('standard_model')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'standard_model'
                  ? 'ab-amber-btn font-semibold'
                  : 'bg-[#1a1916] border border-white/12 text-stone-300 hover:border-amber-400/40'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>Standard Model</span>
            </button>
          </nav>

          {/* Zone 3: Purchases & Account Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveDrawer('purchases')}
              className="px-3 py-1.5 rounded-full bg-[#1a1916] border border-amber-300/25 hover:border-amber-400/60 text-xs font-medium text-stone-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              title="View Purchase History"
            >
              <Receipt className="w-3.5 h-3.5 text-amber-400" />
              <span>Purchases</span>
              {purchases.length > 0 && (
                <span className="font-mono-tabular text-[11px] text-amber-300">({purchases.length})</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer('saved')}
              className="w-8 h-8 rounded-full bg-[#1d1c19] border border-white/15 hover:border-amber-400/60 flex items-center justify-center text-stone-200 hover:text-amber-300 transition-colors shrink-0 cursor-pointer"
              title="Account, Brand Logo & Saved Characters"
              aria-label="Account and Saved Characters"
            >
              <User className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Optional Status Toast */}
        {statusToast && (
          <div
            className={`px-3.5 py-2 rounded-full text-xs font-medium flex items-center justify-between gap-3 border ${
              statusToast.kind === 'error'
                ? 'bg-red-500/15 border-red-400/40 text-red-200'
                : statusToast.kind === 'success'
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-amber-400/12 border-amber-400/35 text-amber-100'
            }`}
          >
            <span>{statusToast.text}</span>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ================================================================
            MAIN HERO STAGE (Character Factory OR Standard Model)
        ================================================================ */}
        {activeTab === 'standard_model' ? (
          <StandardModelView
            models={standardModels}
            onModelCreated={(m) => setStandardModels((prev) => [m, ...prev])}
            onModelUpdated={(m) => setStandardModels((prev) => prev.map((x) => (x.id === m.id ? m : x)))}
            onModelDeleted={(id) => setStandardModels((prev) => prev.filter((x) => x.id !== id))}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
              {/* ==========================================================
                  LEFT HERO COLUMN – HEADLINE + COMPACT CREATION CONTROLS
              ========================================================== */}
              <section className="lg:col-span-4 ab-panel rounded-[20px] p-4 flex flex-col justify-between gap-3">
                {/* Site Hero Proposition */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-amber-300/90 tracking-wide">
                    Game Character Factory · Create · Animate · Export
                  </div>
                  <h1 className="font-display text-[22px] xl:text-[26px] font-bold leading-[1.12] tracking-tight text-stone-50 [text-wrap:balance]">
                    Game-ready 3D characters from one prompt or sketch.
                  </h1>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Auto-rigged GLB, FBX, pixel sprites &amp; isometric sheets from £3 per character.
                  </p>
                </div>

                {/* Compact Creation Inputs */}
                <div className="space-y-2.5">
                  {/* Segmented Pill: Image | Text */}
                  <div className="grid grid-cols-2 p-0.5 rounded-full bg-[#11100e] border border-white/10">
                    <button
                      type="button"
                      onClick={() => setInputMethod('image')}
                      className={`py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        inputMethod === 'image' ? 'ab-amber-btn' : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Image</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMethod('text')}
                      className={`py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        inputMethod === 'text' ? 'ab-amber-btn' : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      <Type className="w-3.5 h-3.5" />
                      <span>Text</span>
                    </button>
                  </div>

                  {/* Compact Input Area */}
                  {inputMethod === 'image' ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={() => setIsDraggingFile(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(false);
                        handleImageFile(e.dataTransfer.files?.[0]);
                      }}
                      className={`relative rounded-[16px] border border-dashed transition-colors min-h-[82px] flex items-center justify-center px-3.5 py-2.5 ${
                        isDraggingFile
                          ? 'border-amber-400 bg-amber-400/10'
                          : 'border-white/20 bg-[#12110f] hover:border-amber-400/45'
                      }`}
                    >
                      {uploadedImageDataUrl ? (
                        <div className="w-full flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={uploadedImageDataUrl}
                              alt="Uploaded character reference"
                              className="w-14 h-14 rounded-xl object-contain bg-black/40 border border-white/10 shrink-0"
                            />
                            <div className="min-w-0 text-left">
                              <div className="text-xs font-medium text-stone-200 truncate">{uploadedFileName}</div>
                              <div className="text-[11px] text-stone-400">Reference ready</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setUploadedImageDataUrl(null);
                              setUploadedServerUrl(null);
                              setUploadedFileName(null);
                            }}
                            className="text-xs text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div className="w-full flex items-center justify-between gap-2.5">
                          <label className="flex-1 min-w-0 flex items-center gap-2.5 cursor-pointer py-1">
                            <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                              <Upload className="w-4 h-4 text-amber-300" />
                            </div>
                            <div className="text-left min-w-0">
                              <div className="text-xs font-semibold text-stone-200 truncate">
                                Drop, browse, or paste (Ctrl+V)
                              </div>
                              <div className="text-[11px] text-stone-400 truncate">
                                PNG, JPG, WEBP · T-pose ideal
                              </div>
                            </div>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => handleImageFile(e.target.files?.[0])}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={handlePasteFromClipboardButton}
                            className="px-2.5 py-1.5 rounded-full bg-amber-400/14 border border-amber-400/45 hover:bg-amber-400/24 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                            title="Paste image from clipboard (Ctrl+V / ⌘V)"
                          >
                            <ClipboardPaste className="w-3.5 h-3.5" />
                            <span>Paste</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <textarea
                        value={promptText}
                        onChange={(e) => setPromptText(e.target.value)}
                        rows={2}
                        placeholder="Describe your character (e.g., Agile elven ranger hero in neutral T-pose)…"
                        className="w-full rounded-2xl bg-[#11100e] border border-white/12 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70 resize-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdvancedText((v) => !v)}
                        className="text-[11px] text-amber-300/90 hover:text-amber-200 cursor-pointer"
                      >
                        {showAdvancedText ? 'Hide appearance & clothing notes' : '+ Add appearance, clothing & reference notes'}
                      </button>
                      {showAdvancedText && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                          <input
                            type="text"
                            value={appearanceText}
                            onChange={(e) => setAppearanceText(e.target.value)}
                            placeholder="Appearance (hair, build)…"
                            className="w-full rounded-full bg-[#11100e] border border-white/12 px-3 py-1.5 text-[11px] text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                          />
                          <input
                            type="text"
                            value={clothingText}
                            onChange={(e) => setClothingText(e.target.value)}
                            placeholder="Clothing & armour…"
                            className="w-full rounded-full bg-[#11100e] border border-white/12 px-3 py-1.5 text-[11px] text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                          />
                          <input
                            type="text"
                            value={referenceText}
                            onChange={(e) => setReferenceText(e.target.value)}
                            placeholder="Optional reference notes…"
                            className="sm:col-span-2 w-full rounded-full bg-[#11100e] border border-white/12 px-3 py-1.5 text-[11px] text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inline 2-Column Style + Type Selectors */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-stone-400 flex items-center gap-1">
                        <Palette className="w-3 h-3 text-amber-400" />
                        <span>Style</span>
                      </label>
                      <div className="relative">
                        <Sparkles className="w-3 h-3 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={style}
                          onChange={(e) => setStyle(e.target.value as CharacterStyle)}
                          className="w-full appearance-none rounded-full bg-[#12110f] border border-white/15 pl-8 pr-7 py-2 text-xs font-medium text-stone-100 focus:outline-none focus:border-amber-400/70 cursor-pointer"
                        >
                          {STYLES.map((s) => (
                            <option key={s} value={s} className="bg-[#161512]">
                              {s}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-stone-400 flex items-center gap-1">
                        <User className="w-3 h-3 text-amber-400" />
                        <span>Rig Type</span>
                      </label>
                      <div className="relative">
                        <select
                          value={characterType}
                          onChange={(e) => setCharacterType(e.target.value as CharacterType)}
                          className="w-full appearance-none rounded-full bg-[#12110f] border border-white/15 pl-3 pr-7 py-2 text-xs font-medium text-stone-100 focus:outline-none focus:border-amber-400/70 cursor-pointer"
                        >
                          <option value="Humanoid" className="bg-[#161512]">
                            Humanoid
                          </option>
                          <option value="Quadruped" disabled className="bg-[#161512] text-stone-500">
                            Quadruped (Soon)
                          </option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {/* Add Physics (FREE) Checkbox & Physics Engine Selector */}
                  <div className="rounded-2xl bg-[#12110f] border border-white/12 px-3 py-2 space-y-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={physicsEnabled}
                          onChange={(e) =>
                            persistActivePhysics(
                              e.target.checked,
                              selectedPhysicsEngines.length > 0 ? selectedPhysicsEngines : ['physx'],
                            )
                          }
                          className="w-3.5 h-3.5 rounded accent-amber-400 cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-stone-100">Add Physics</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 px-1.5 py-0.5 rounded-md">
                          Free
                        </span>
                      </span>
                      <span className="text-[10px] text-amber-200/80">
                        You only need one engine
                      </span>
                    </label>

                    {physicsEnabled && (
                      <div className="space-y-1.5 pt-1 border-t border-white/8">
                        <div className="grid grid-cols-3 gap-1.5">
                          {PHYSICS_ENGINES.map((eng) => {
                            const checked = selectedPhysicsEngines.includes(eng.id);
                            return (
                              <label
                                key={eng.id}
                                title={`${eng.name} (${eng.engineHint})`}
                                className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer select-none ${
                                  checked
                                    ? 'bg-amber-400/15 border-amber-400/60 text-amber-100'
                                    : 'bg-[#171613] border-white/8 text-stone-400 hover:border-white/20 hover:text-stone-200'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePhysicsEngine(eng.id)}
                                  className="w-3 h-3 accent-amber-400 cursor-pointer shrink-0"
                                />
                                <span className="font-medium truncate">{eng.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Primary Hero CTA: Chamfered Metallic Gold GENERATE Button */}
                <div className="space-y-1.5 pt-0.5">
                  <GenerateButton
                    title="GENERATE"
                    subtitle={
                      inputMethod === 'text' && promptText.trim().length >= 3
                        ? 'FROM TEXT PROMPT — £3'
                        : inputMethod === 'image' && uploadedImageDataUrl
                          ? 'FROM IMAGE — £3'
                          : activeCharacter.purchasedTier === 'none'
                            ? 'CREATE STARTER — £3'
                            : 'NEW CHARACTER'
                    }
                    isLoading={isGenerating}
                    disabled={isGenerating || isPipelineRunning}
                    onClick={handleGenerateNewCharacter}
                  />

                  {characters.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setActiveDrawer('saved')}
                      className="w-full text-center text-[11px] text-stone-400 hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      Switch Saved Character ({characters.length})
                    </button>
                  )}
                </div>
              </section>

              {/* ==========================================================
                  CENTRE HERO SPOTLIGHT – 3D CHARACTER VIEWPORT
              ========================================================== */}
              <section className="lg:col-span-4 flex flex-col">
                <CharacterViewport
                  character={activeCharacter}
                  activeAnimation={activeAnimation}
                  onCharacterHandleReady={handleCharacterHandleReady}
                  isGenerating={isGenerating}
                />
              </section>

              {/* ==========================================================
                  RIGHT HERO COLUMN – COMPACT UPGRADE PACKS & POSE STRIP
              ========================================================== */}
              <section className="lg:col-span-4 ab-panel rounded-[20px] p-4 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-upgrade text-sm font-bold tracking-wide text-amber-100 flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                    <span>Upgrade Your Character Pack</span>
                  </h2>
                  {activeCharacter.totalSpentGbp > 0 && (
                    <span className="font-upgrade text-[11px] font-semibold font-mono-tabular text-amber-300">
                      Spent: £{activeCharacter.totalSpentGbp}
                    </span>
                  )}
                </div>

                {/* TWO CLEAR PRODUCT TIER CARDS: STARTER (£3) & GAME READY (+£9 / £12) */}
                <div className="space-y-2">
                  {PRODUCT_TIERS.map((tier) => {
                    const owned = isTierPurchased(activeCharacter.purchasedTier, tier.id);
                    const quote = canPurchaseTier(activeCharacter.purchasedTier, tier.id);
                    const isHighlighted =
                      (activeCharacter.purchasedTier === 'none' && tier.id === 'starter') ||
                      (activeCharacter.purchasedTier === 'starter' && tier.id === 'game_ready') ||
                      (activeCharacter.purchasedTier === 'game_ready' && tier.id === 'game_ready');

                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => openUpgradeCheckout(tier.id)}
                        className={`w-full rounded-[15px] px-2.5 py-2 flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer ${
                          isHighlighted
                            ? 'ab-tier-active'
                            : 'bg-[#171613] border border-white/10 hover:border-amber-400/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-black/45 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                            {heroMiniThumb ? (
                              <img
                                src={heroMiniThumb}
                                alt={`${activeCharacter.name} thumbnail`}
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <User className="w-4 h-4 text-amber-400/70" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-upgrade text-sm font-bold tracking-wide text-stone-100 flex items-center gap-1.5 leading-tight">
                              <span>{tier.name}</span>
                              {owned && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                            </div>
                            <div className="font-upgrade text-[11px] text-stone-300/90 truncate mt-0.5">
                              {owned ? 'Unlocked · Ready to export' : tier.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-1.5">
                          {!owned && tier.id !== 'starter' && (
                            <span className="font-upgrade text-[10px] text-stone-400 font-mono-tabular whitespace-nowrap">
                              +£{tier.incrementalGbp}
                            </span>
                          )}
                          <span
                            className={`font-upgrade px-3 py-1 rounded-full text-xs font-bold font-mono-tabular whitespace-nowrap ${
                              owned
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : quote.canBuy
                                  ? 'ab-amber-btn'
                                  : 'bg-[#2a2720] text-amber-200/80 border border-amber-300/20'
                            }`}
                          >
                            {owned ? 'Owned' : tier.badgeText}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Compact Five Animation Preview Strip */}
                <div className="grid grid-cols-5 gap-1.5">
                  {FIVE_ANIM_CARDS.map((card) => {
                    const isActive = activeAnimation === card.id;
                    const locked = card.requiresGameReady && !hasGameReady;
                    const thumb = activeThumbs?.cards[card.id];
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setActiveAnimation(card.id);
                          if (locked) {
                            notify('info', `Previewing ${card.label} clip. Upgrade to Game Ready (+£9) to include in export.`);
                          }
                        }}
                        className={`relative rounded-xl p-1 flex flex-col items-center gap-0.5 border transition-all cursor-pointer ${
                          isActive
                            ? 'bg-amber-400/15 border-amber-400/80 shadow-[0_0_12px_rgba(245,184,52,0.22)]'
                            : 'bg-[#141310] border-white/10 hover:border-amber-300/40'
                        }`}
                      >
                        {locked && (
                          <span
                            className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-black/75 flex items-center justify-center text-amber-300/85"
                            title="Included in Game Ready (+£9)"
                          >
                            <Lock className="w-2 h-2" />
                          </span>
                        )}
                        <div className="w-full aspect-square rounded-lg bg-black/35 overflow-hidden flex items-center justify-center">
                          {thumb ? (
                            <img src={thumb} alt={`${card.label} pose`} className="w-full h-full object-contain" />
                          ) : (
                            <User className="w-4 h-4 text-stone-500" />
                          )}
                        </div>
                        <span className={`text-[10px] font-medium ${isActive ? 'text-amber-200' : 'text-stone-300'}`}>
                          {card.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Extra Game Ready Animation Previews (always clickable to preview live in 3D) */}
                <div className="flex items-center justify-between gap-1.5 text-[11px]">
                  <span className="text-stone-400 shrink-0">More clips:</span>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {(['jump', 'victory', 'dodge'] as AnimationName[]).map((extra) => {
                      const isActive = activeAnimation === extra;
                      return (
                        <button
                          key={extra}
                          type="button"
                          onClick={() => {
                            setActiveAnimation(extra);
                            if (!hasGameReady) {
                              notify('info', `Previewing ${extra} clip. Upgrade to Game Ready (+£9) to include in export.`);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full capitalize inline-flex items-center gap-1 transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-amber-400 text-[#12100b] font-semibold'
                              : 'bg-white/6 border border-white/10 text-stone-300 hover:border-amber-400/45 hover:text-amber-200'
                          }`}
                        >
                          {!hasGameReady && <Lock className="w-2.5 h-2.5 opacity-75" />}
                          <span>{extra}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Bottom Row: Deliverables + Weapon Baker */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab('zip');
                      setInspectorOpen(true);
                    }}
                    className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      hasStarter
                        ? 'bg-amber-400/18 border border-amber-400/65 text-amber-200 hover:bg-amber-400/28'
                        : 'bg-[#1c1b18] border border-white/12 text-stone-200 hover:border-amber-400/45'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{hasStarter ? 'Download Pack' : 'Preview ZIP'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDrawer('weapon_baker')}
                    className="py-2 px-3 rounded-full bg-[#151412] border border-white/12 hover:border-amber-400/50 text-xs text-stone-300 hover:text-amber-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    title="Attach weapons & shields in AssetBench Weapon Baker"
                  >
                    <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">Weapon Baker</span>
                  </button>
                </div>
              </section>
            </div>

            {/* ================================================================
                SLIM HERO BOTTOM DOCK – 7 GOLDEN PROGRESS ORBS + OUTPUT FORMATS
            ================================================================ */}
            <section className="ab-panel rounded-[18px] px-3.5 py-2.5 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
              {/* Left: Production Pipeline 7 Connected Glowing Orbs */}
              <div className="flex-1 flex flex-col sm:flex-row items-start sm:items-center gap-3 min-w-0">
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-7 h-7 rounded-full bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-400">
                    <Settings className={`w-3.5 h-3.5 ${isPipelineRunning ? 'animate-spin' : ''}`} />
                  </div>
                  <div className="text-xs font-semibold text-stone-200 whitespace-nowrap">Pipeline</div>
                </div>

                <div className="w-full overflow-x-auto pb-0.5 sm:pb-0">
                  <div className="flex items-start min-w-[580px] pt-0.5">
                    {PIPELINE_STEPS.map((step, idx) => {
                      const st = activeCharacter.stages[step.id];
                      const completed = st?.status === 'completed';
                      const running = st?.status === 'running';
                      const errored = st?.status === 'error';

                      return (
                        <React.Fragment key={step.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (errored) {
                                handleRetryStage();
                              } else {
                                const tabMap: Record<PipelineStageId, InspectorTab> = {
                                  generate: 'glb',
                                  validate: 'glb',
                                  remesh: 'fbx',
                                  rig: 'glb',
                                  animate: 'gifs',
                                  render_sprites: 'pixel',
                                  package: 'zip',
                                };
                                setInspectorTab(tabMap[step.id]);
                                setInspectorOpen(true);
                              }
                            }}
                            title={st?.message || step.label}
                            className="flex flex-col items-center gap-1.5 group shrink-0 cursor-pointer"
                          >
                            {/* Double-ringed glowing golden orb */}
                            <span
                              className={`relative inline-flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${
                                completed || running
                                  ? 'ab-step-ring'
                                  : errored
                                    ? 'p-[2.5px] rounded-full bg-gradient-to-br from-red-400 to-red-600 shadow-[0_0_12px_rgba(239,68,68,0.45)]'
                                    : 'ab-step-ring-incomplete'
                              }`}
                            >
                              {completed && (
                                <svg
                                  viewBox="0 0 18 18"
                                  className="pointer-events-none absolute -top-1 -left-1 w-3.5 h-3.5 z-10 drop-shadow-[0_0_4px_#fff7cc]"
                                  fill="none"
                                  aria-hidden="true"
                                >
                                  <path
                                    d="M9 0.5L10.4 7.6L17.5 9L10.4 10.4L9 17.5L7.6 10.4L0.5 9L7.6 7.6L9 0.5Z"
                                    fill="#FFFDF0"
                                  />
                                </svg>
                              )}
                              <span className="p-[2px] rounded-full bg-[#13110d] flex items-center justify-center">
                                <span
                                  className={`w-7 h-7 rounded-full flex items-center justify-center ${
                                    completed
                                      ? 'ab-step-core-complete text-[#1a1308]'
                                      : running
                                        ? 'ab-step-core-incomplete text-amber-300'
                                        : errored
                                          ? 'bg-[#211212] text-red-300'
                                          : 'ab-step-core-incomplete'
                                  }`}
                                >
                                  {completed ? (
                                    <Check className="w-4 h-4 stroke-[3.2]" />
                                  ) : running ? (
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  ) : errored ? (
                                    <AlertCircle className="w-3.5 h-3.5" />
                                  ) : (
                                    <span className="w-[14px] h-[14px] rounded-full border-[2px] border-[#f2efe8]" />
                                  )}
                                </span>
                              </span>
                            </span>

                            {/* Compact dark pill label capsule */}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap transition-colors ${
                                completed
                                  ? 'bg-[#12110e] border border-[#f6b834]/80 text-stone-100 shadow-[0_0_8px_rgba(245,184,52,0.18)]'
                                  : running
                                    ? 'bg-[#171510] border border-amber-400 text-amber-200'
                                    : errored
                                      ? 'bg-[#1d1111] border border-red-400/70 text-red-200'
                                      : 'bg-[#12110e] border border-white/18 text-stone-300 group-hover:border-amber-400/50'
                              }`}
                            >
                              {step.label}
                            </span>
                          </button>

                          {idx < PIPELINE_STEPS.length - 1 && (
                            <div
                              className={`flex-1 min-w-[14px] -mx-1 mt-[17px] rounded-full ${
                                completed
                                  ? 'ab-step-connector-complete'
                                  : 'ab-step-connector-incomplete'
                              }`}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="hidden xl:block w-px h-10 bg-white/10 shrink-0" />

              {/* Right: Compact 6 Interactive Format Tiles */}
              <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto">
                {outputTiles.map((tile) => (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      setInspectorTab(tile.id);
                      setInspectorOpen(true);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 min-w-[54px] transition-colors cursor-pointer shrink-0 ${
                      tile.unlocked
                        ? 'bg-[#201e19] border-amber-300/35 text-amber-200 hover:border-amber-400'
                        : 'bg-[#141311] border-white/10 text-stone-400 hover:border-amber-300/35 hover:text-stone-200'
                    }`}
                  >
                    {tile.icon}
                    <span className="text-[10px] leading-tight font-medium">{tile.label}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Modals & Drawers */}
      <OutputPreviewModal
        open={inspectorOpen}
        initialTab={inspectorTab}
        character={activeCharacter}
        brandLogoUrl={customer.brandLogoUrl}
        spriteBundle={spriteBundles[activeCharacter.id] || null}
        isExporting={isExportingZip}
        isRenderingSprites={isRenderingSprites}
        onClose={() => setInspectorOpen(false)}
        onDownloadZip={handleVerifiedZipDownload}
        onExportSingleGlb={handleSingleGlbDownload}
        onExportSingleFbx={handleSingleFbxDownload}
        onUpdateSpriteSettings={handleUpdateSpriteSettings}
        onRequestUpgrade={(tier) => {
          setInspectorOpen(false);
          openUpgradeCheckout(tier);
        }}
      />

      <CheckoutModal
        open={Boolean(checkoutTargetTier)}
        character={activeCharacter}
        targetTier={checkoutTargetTier}
        customer={customer}
        isProcessing={checkoutBusy}
        error={checkoutError}
        onClose={() => setCheckoutTargetTier(null)}
        onConfirm={handleConfirmCheckout}
      />

      <StudioDrawers
        activeDrawer={activeDrawer}
        customer={customer}
        characters={characters}
        activeCharacterId={activeCharacter.id}
        purchases={purchases}
        weaponBakerUrl={weaponBakerUrl}
        meshyConfigured={meshyConfigured}
        onClose={() => setActiveDrawer(null)}
        onSelectCharacter={(id) => {
          setActiveCharacterId(id);
          setActiveAnimation('idle');
          const picked = characters.find((c) => c.id === id);
          if (picked?.physics) {
            setPhysicsEnabled(Boolean(picked.physics.enabled));
            setSelectedPhysicsEngines(
              picked.physics.engines?.length ? picked.physics.engines : ['physx'],
            );
          } else {
            setPhysicsEnabled(false);
            setSelectedPhysicsEngines(['physx']);
          }
        }}
        onDeleteCharacter={handleDeleteCharacter}
        onBrandLogoUpload={handleBrandLogoUpload}
        onBrandLogoReset={handleBrandLogoReset}
      />
    </div>
  );
}
