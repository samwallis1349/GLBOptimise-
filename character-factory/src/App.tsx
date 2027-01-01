import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  Film,
  Gamepad2,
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
  const [showTierDetails, setShowTierDetails] = useState<boolean>(false);
  const [copiedImagePrompt, setCopiedImagePrompt] = useState<boolean>(false);
  const [showPromptTip, setShowPromptTip] = useState<boolean>(false);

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

  const recommendedImagePrompt = `Full-body front-facing game character, ${style} style, standing in a clean symmetrical T-pose or A-pose with arms away from body and legs slightly apart, fitted clothing, plain neutral background, even studio lighting, no weapons, no bags or backpacks, no large gowns or long capes.`;

  const handleCopyImagePrompt = async () => {
    try {
      await navigator.clipboard.writeText(recommendedImagePrompt);
      setCopiedImagePrompt(true);
      notify('success', 'Best-results image prompt copied to clipboard.');
      window.setTimeout(() => setCopiedImagePrompt(false), 2200);
    } catch {
      notify('info', 'Select the prompt text and press Ctrl+C to copy.');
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
    { id: 'glb', label: 'GLB', icon: <Box className="w-4 h-4" />, unlocked: hasStarter },
    { id: 'fbx', label: 'FBX', icon: <FileCode2 className="w-4 h-4" />, unlocked: hasGameReady },
    { id: 'pixel', label: 'Pixel\nSprites', icon: <Grid className="w-4 h-4" />, unlocked: hasGameReady },
    { id: 'isometric', label: 'Isometric\nFrames', icon: <Layers className="w-4 h-4" />, unlocked: hasGameReady },
    { id: 'gifs', label: 'GIFs', icon: <Film className="w-4 h-4" />, unlocked: hasGameReady },
    { id: 'zip', label: 'ZIP', icon: <FileArchive className="w-4 h-4" />, unlocked: hasStarter },
  ];

  return (
    <div className="min-h-screen bg-[#070706] text-stone-100 p-2 sm:p-3.5 lg:p-5 flex items-center justify-center">
      {/* Main Luminous Gold-Framed AssetBench Tool Card */}
      <div className="ab-outer-frame w-full max-w-[1440px] rounded-[30px] p-3.5 sm:p-4 lg:p-5 flex flex-col gap-3.5">
        {/* ================================================================
            TOP HEADER BAR (Exact Mockup Structure)
        ================================================================ */}
        <header className="flex flex-wrap items-center justify-between gap-3 px-2 pt-0.5 pb-1">
          {/* Left: AssetBench AB Logo + Divider + Gamepad + Game Character Factory */}
          <div className="flex items-center gap-4 shrink-0">
            <AssetBenchLogo logoUrl={customer.brandLogoUrl} size="md" showTagline />
            <div className="hidden sm:block h-8 w-px bg-white/15" />
            <div className="hidden sm:flex items-center gap-3">
              <Gamepad2 className="w-7 h-7 text-[#ffc53d] drop-shadow-[0_0_10px_rgba(245,184,52,0.45)] shrink-0" />
              <div className="leading-tight">
                <h1 className="font-display text-[17px] font-bold text-stone-50 tracking-tight whitespace-nowrap">
                  Game Character Factory
                </h1>
                <p className="text-[11.5px] text-stone-400 whitespace-nowrap">
                  Create. Animate. Export.
                </p>
              </div>
            </div>
          </div>

          {/* Right: Character Factory Gold Pill + Standard Model Pill + Divider + Purchases + User Avatar */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <nav className="flex items-center gap-2.5" aria-label="Studio modes">
              <button
                type="button"
                onClick={() => setActiveTab('character_factory')}
                className={`px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'character_factory'
                    ? 'ab-amber-btn'
                    : 'bg-[#151412] border border-white/16 text-stone-200 hover:border-amber-400/55'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Character Factory</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('standard_model')}
                className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'standard_model'
                    ? 'ab-amber-btn font-bold'
                    : 'bg-[#151412] border border-white/16 text-stone-200 hover:border-amber-400/55'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>Standard Model</span>
              </button>
            </nav>

            <div className="hidden md:block h-7 w-px bg-white/15 mx-0.5" />

            <button
              type="button"
              onClick={() => setActiveDrawer('purchases')}
              className="px-3.5 py-2 rounded-full bg-[#151412] border border-white/16 hover:border-amber-400/55 text-xs font-semibold text-stone-100 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              title="View Purchase History"
            >
              <Receipt className="w-3.5 h-3.5 text-[#ffc53d]" />
              <span>Purchases{purchases.length > 0 ? `: ${purchases.length}` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer('saved')}
              className="relative w-10 h-10 rounded-full bg-[#171614] border border-white/18 hover:border-amber-400/70 flex items-center justify-center text-stone-100 hover:text-amber-300 transition-colors cursor-pointer shrink-0"
              title={`Studio Account, Brand Logo & Saved Characters (${characters.length})`}
              aria-label="Open Studio Drawer"
            >
              <User className="w-4 h-4 fill-current" />
              {characters.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ffc53d] text-[#11100c] text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                  {characters.length}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Optional Status Toast */}
        {statusToast && (
          <div
            className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-3 border ${
              statusToast.kind === 'error'
                ? 'bg-red-500/12 border-red-400/35 text-red-200'
                : statusToast.kind === 'success'
                  ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                  : 'bg-amber-400/10 border-amber-400/35 text-amber-100'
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

        {activeTab === 'standard_model' ? (
          <StandardModelView
            models={standardModels}
            onModelCreated={(m) => setStandardModels((prev) => [m, ...prev])}
            onModelUpdated={(m) => setStandardModels((prev) => prev.map((x) => (x.id === m.id ? m : x)))}
            onModelDeleted={(id) => setStandardModels((prev) => prev.filter((x) => x.id !== id))}
          />
        ) : (
          <>
            {/* ================================================================
                INNER LUMINOUS GOLD-BORDERED MAIN TOOL CARD SHELL
                Left (3 cols): Image/Text + Dropzone + Style/Type + Physics + Pill CTA
                Center (5 cols): Full-Height Interactive 3D Character Stage
                Right (4 cols): Upgrade Your Character Pack + 5 Pose Cards + Weapon Baker Pill
            ================================================================ */}
            <div className="ab-tool-shell rounded-[26px] p-3.5 sm:p-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* LEFT COLUMN – CLEAN CREATION CARD */}
                <aside className="lg:col-span-3 ab-panel rounded-[22px] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    {/* Rounded-Full Image / Text Pill Toggle */}
                    <div className="grid grid-cols-2 p-1 rounded-full bg-[#100f0d] border border-white/14">
                      <button
                        type="button"
                        onClick={() => setInputMethod('image')}
                        className={`py-2.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                          inputMethod === 'image' ? 'ab-amber-btn' : 'text-stone-300 hover:text-stone-100'
                        }`}
                      >
                        <ImageIcon className="w-4 h-4" />
                        <span>Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMethod('text')}
                        className={`py-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                          inputMethod === 'text' ? 'ab-amber-btn font-bold' : 'text-stone-300 hover:text-stone-100'
                        }`}
                      >
                        <Type className="w-4 h-4" />
                        <span>Text</span>
                      </button>
                    </div>

                    {/* Image Upload / Clipboard Paste OR Text Prompt */}
                    {inputMethod === 'image' ? (
                      <div className="space-y-2">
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
                          className={`relative rounded-2xl border border-dashed transition-colors min-h-[154px] flex flex-col items-center justify-center p-4 text-center ${
                            isDraggingFile
                              ? 'border-amber-400 bg-amber-400/10'
                              : 'border-white/25 bg-[#161513] hover:border-amber-400/55'
                          }`}
                        >
                          {uploadedImageDataUrl ? (
                            <div className="w-full flex flex-col items-center gap-2">
                              <img
                                src={uploadedImageDataUrl}
                                alt="Uploaded character reference"
                                className="w-24 h-24 rounded-xl object-contain bg-black/40 border border-white/10"
                              />
                              <div className="w-full flex items-center justify-between gap-2 px-1">
                                <span className="text-[11px] font-medium text-stone-200 truncate">
                                  {uploadedFileName}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUploadedImageDataUrl(null);
                                    setUploadedServerUrl(null);
                                    setUploadedFileName(null);
                                  }}
                                  className="text-[11px] text-amber-300 hover:text-amber-200 underline shrink-0 cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="w-full flex flex-col items-center gap-2 cursor-pointer">
                              <ImageIcon className="w-10 h-10 text-stone-100 stroke-[1.7]" />
                              <div className="text-sm font-semibold text-stone-100 leading-snug">
                                Drop your image here
                              </div>
                              <div className="text-xs text-stone-400">
                                or click to browse
                              </div>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={(e) => handleImageFile(e.target.files?.[0])}
                              />
                            </label>
                          )}
                        </div>

                        {/* Slim Utility Row: Paste + Best-Results Image Prompt (T/A pose, no weapons/bags/gowns) */}
                        <div className="flex items-center justify-between gap-1.5 px-0.5">
                          <button
                            type="button"
                            onClick={handlePasteFromClipboardButton}
                            className="text-[11px] font-medium text-stone-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="Paste image from clipboard (Ctrl+V / ⌘V)"
                          >
                            <ClipboardPaste className="w-3 h-3 text-amber-400" />
                            <span>Paste (Ctrl+V)</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowPromptTip((v) => !v)}
                              className="text-[11px] font-medium text-stone-400 hover:text-amber-200 cursor-pointer transition-colors"
                            >
                              {showPromptTip ? 'Hide prompt' : 'Image prompt'}
                            </button>
                            <button
                              type="button"
                              onClick={handleCopyImagePrompt}
                              className="px-2 py-0.5 rounded-full bg-amber-400/14 border border-amber-400/40 hover:bg-amber-400/24 text-[10.5px] font-semibold text-amber-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                              title="Copy best-results image prompt (T/A pose, no weapons, bags, or large gowns)"
                            >
                              {copiedImagePrompt ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-300" />
                                  <span className="text-emerald-300">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {showPromptTip && (
                          <div className="rounded-xl bg-[#100f0d] border border-amber-300/25 p-2.5 space-y-1">
                            <p className="text-[10.5px] font-semibold text-amber-200">
                              T-pose or A-pose preferred · No weapons, bags, or large gowns
                            </p>
                            <p className="text-[10.5px] text-stone-400 leading-relaxed select-all">
                              {recommendedImagePrompt}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <textarea
                          value={promptText}
                          onChange={(e) => setPromptText(e.target.value)}
                          rows={4}
                          placeholder="Describe your character (T-pose or A-pose preferred, no weapons, bags, or large gowns)…"
                          className="w-full rounded-2xl bg-[#11100e] border border-white/14 px-3.5 py-2.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70 resize-none"
                        />
                        <p className="text-[10.5px] text-stone-400 leading-snug px-0.5">
                          T-pose or A-pose preferred · No weapons, no bags, no large gowns.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowAdvancedText((v) => !v)}
                          className="text-[11px] text-amber-300/90 hover:text-amber-200 cursor-pointer"
                        >
                          {showAdvancedText ? 'Hide appearance & clothing notes' : '+ Appearance, clothing & notes'}
                        </button>
                        {showAdvancedText && (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={appearanceText}
                              onChange={(e) => setAppearanceText(e.target.value)}
                              placeholder="Appearance (hair, build)…"
                              className="w-full rounded-xl bg-[#11100e] border border-white/14 px-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                            />
                            <input
                              type="text"
                              value={clothingText}
                              onChange={(e) => setClothingText(e.target.value)}
                              placeholder="Clothing & armour…"
                              className="w-full rounded-xl bg-[#11100e] border border-white/14 px-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                            />
                            <input
                              type="text"
                              value={referenceText}
                              onChange={(e) => setReferenceText(e.target.value)}
                              placeholder="Optional reference notes…"
                              className="w-full rounded-xl bg-[#11100e] border border-white/14 px-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Character Style Select (Exact Mockup Pill Styling) */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-stone-100 flex items-center gap-2">
                        <Palette className="w-4 h-4 text-[#ffc53d]" />
                        <span>Character Style</span>
                      </label>
                      <div className="relative">
                        <Sparkles className="w-4 h-4 text-stone-100 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={style}
                          onChange={(e) => setStyle(e.target.value as CharacterStyle)}
                          className="w-full appearance-none rounded-full bg-[#100f0d] border border-white/18 pl-10 pr-9 py-2.5 text-sm font-medium text-stone-100 focus:outline-none focus:border-amber-400/70 cursor-pointer"
                        >
                          {STYLES.map((s) => (
                            <option key={s} value={s} className="bg-[#161512]">
                              {s}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-stone-200 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    {/* Character Type Select (Exact Mockup Pill Styling) */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-stone-100 flex items-center gap-2">
                        <User className="w-4 h-4 text-[#ffc53d] fill-current" />
                        <span>Character Type</span>
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-stone-100 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          value={characterType}
                          onChange={(e) => setCharacterType(e.target.value as CharacterType)}
                          className="w-full appearance-none rounded-full bg-[#100f0d] border border-white/18 pl-10 pr-9 py-2.5 text-sm font-medium text-stone-100 focus:outline-none focus:border-amber-400/70 cursor-pointer"
                        >
                          <option value="Humanoid" className="bg-[#161512]">
                            Humanoid
                          </option>
                          <option value="Quadruped" disabled className="bg-[#161512] text-stone-500">
                            Quadruped (Soon)
                          </option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-stone-200 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    {/* Slim Add Physics (FREE) Pill + Expandable Engine Selector */}
                    <div className="rounded-2xl bg-[#100f0d] border border-white/12 px-3.5 py-2 space-y-2">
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
                          <span className="text-xs font-semibold text-stone-200">Add Physics</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-300 uppercase">
                          Free
                        </span>
                      </label>

                      {physicsEnabled && (
                        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/8">
                          {PHYSICS_ENGINES.map((eng) => {
                            const checked = selectedPhysicsEngines.includes(eng.id);
                            return (
                              <label
                                key={eng.id}
                                title={`${eng.name} (${eng.engineHint})`}
                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] transition-colors cursor-pointer select-none ${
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
                      )}
                    </div>
                  </div>

                  {/* Sleek Satin-Gold Rounded-Full Primary CTA Pill (Exact Mockup) */}
                  <div className="pt-1">
                    <GenerateButton
                      subtitle={
                        inputMethod === 'text' && promptText.trim().length >= 3
                          ? 'Create From Text – £3'
                          : inputMethod === 'image' && uploadedImageDataUrl
                            ? 'Create From Image – £3'
                            : activeCharacter.purchasedTier === 'none'
                              ? 'Create Starter – £3'
                              : 'Create New Character'
                      }
                      isLoading={isGenerating}
                      disabled={isGenerating || isPipelineRunning}
                      onClick={handleGenerateNewCharacter}
                    />
                  </div>
                </aside>

                {/* CENTER COLUMN – FULL-HEIGHT 3D CHARACTER VIEWPORT */}
                <section className="lg:col-span-5 flex flex-col">
                  <CharacterViewport
                    character={activeCharacter}
                    activeAnimation={activeAnimation}
                    onCharacterHandleReady={handleCharacterHandleReady}
                    isGenerating={isGenerating}
                  />
                </section>

                {/* RIGHT COLUMN – UPGRADE YOUR CHARACTER PACK + 5 ANIMATION POSE CARDS + WEAPON BAKER */}
                <aside className="lg:col-span-4 ab-panel rounded-[22px] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3.5">
                    {/* Right Panel Header (Exact Mockup) */}
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-upgrade text-[17px] font-bold text-stone-50 flex items-center gap-2">
                        <Star className="w-4 h-4 text-[#ffc53d] fill-[#ffc53d] shrink-0" />
                        <span>Upgrade Your Character Pack</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectorTab('zip');
                          setInspectorOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-full bg-[#1a1916] border border-white/14 hover:border-amber-400/60 text-[11px] font-semibold text-stone-200 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                        title="Inspect or Download Export Pack"
                      >
                        <Download className="w-3 h-3 text-[#ffc53d]" />
                        <span>{hasStarter ? 'Export' : 'ZIP'}</span>
                      </button>
                    </div>

                    {/* 2 Radiant Capsule Upgrade Rows (Starter £3 & Game Ready +£9 / £12) */}
                    <div className="space-y-3">
                      {PRODUCT_TIERS.map((tier) => {
                        const owned = isTierPurchased(activeCharacter.purchasedTier, tier.id);
                        const quote = canPurchaseTier(activeCharacter.purchasedTier, tier.id);
                        const isHighlighted =
                          (activeCharacter.purchasedTier === 'none' && tier.id === 'starter') ||
                          (activeCharacter.purchasedTier === 'starter' && tier.id === 'game_ready') ||
                          (activeCharacter.purchasedTier === 'game_ready' && tier.id === 'game_ready');

                        return (
                          <div
                            key={tier.id}
                            className={`rounded-2xl px-3.5 py-3 transition-all ${
                              isHighlighted
                                ? 'ab-tier-active'
                                : 'bg-[#161513] border border-white/14 hover:border-amber-400/45'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-12 h-12 rounded-xl bg-black/50 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                                  {heroMiniThumb ? (
                                    <img
                                      src={heroMiniThumb}
                                      alt={`${activeCharacter.name} thumbnail`}
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <User className="w-5 h-5 text-amber-400/70" />
                                  )}
                                </div>

                                <div className="min-w-0">
                                  <div className="font-upgrade text-[17px] font-bold text-stone-50 flex items-center gap-1.5 leading-tight">
                                    <span>{tier.name}</span>
                                    {owned && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                                  </div>
                                  <div className="text-xs text-stone-300 mt-0.5 leading-snug">
                                    {owned ? 'Unlocked for this character' : tier.subtitle}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => openUpgradeCheckout(tier.id)}
                                className={`font-upgrade font-mono-tabular px-5 py-2.5 rounded-full text-base font-bold shrink-0 transition-all cursor-pointer ${
                                  owned
                                    ? 'bg-emerald-500/18 border border-emerald-400/45 text-emerald-300 hover:bg-emerald-500/25'
                                    : quote.canBuy
                                      ? 'ab-amber-btn min-w-[78px]'
                                      : 'ab-amber-btn opacity-85 hover:opacity-100 min-w-[78px]'
                                }`}
                              >
                                {owned
                                  ? 'Open'
                                  : tier.id === 'starter'
                                    ? '£3'
                                    : quote.canBuy
                                      ? '+£9'
                                      : '£12'}
                              </button>
                            </div>

                            {showTierDetails && (
                              <ul className="mt-2.5 pt-2.5 border-t border-white/10 space-y-1">
                                {tier.deliverables.map((item) => (
                                  <li
                                    key={item}
                                    className="flex items-start gap-1.5 text-[11px] text-stone-300/90 leading-snug"
                                  >
                                    <Check className="w-3 h-3 text-[#ffc53d] shrink-0 mt-0.5" />
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between px-1">
                      <button
                        type="button"
                        onClick={() => setShowTierDetails((v) => !v)}
                        className="text-[11px] font-medium text-amber-300/90 hover:text-amber-200 cursor-pointer"
                      >
                        {showTierDetails ? 'Hide package contents' : 'View what’s included in each pack'}
                      </button>
                      <span className="text-[11px] text-stone-400">Starter £3 · Game Ready +£9</span>
                    </div>
                  </div>

                  {/* 5 Tall Dark Animation Pose Cards + Extra Clips + Weapon Baker Pill (Exact Mockup) */}
                  <div className="space-y-3">
                    <div className="grid grid-cols-5 gap-2">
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
                            className={`relative rounded-2xl p-1.5 pb-2 flex flex-col items-center gap-1.5 border transition-all cursor-pointer ${
                              isActive
                                ? 'bg-amber-400/14 border-[#ffc53d] text-amber-100 shadow-[0_0_16px_rgba(245,180,42,0.2)]'
                                : 'bg-[#171614] border-white/12 text-stone-200 hover:border-amber-300/45'
                            }`}
                          >
                            <div className="w-full aspect-[3/4] rounded-xl bg-black/40 overflow-hidden flex items-center justify-center">
                              {thumb ? (
                                <img src={thumb} alt={`${card.label} pose`} className="w-full h-full object-contain" />
                              ) : (
                                <User className="w-5 h-5 text-stone-500" />
                              )}
                            </div>
                            <div className="flex items-center gap-0.5 text-xs font-semibold">
                              {locked && <Lock className="w-2.5 h-2.5 text-amber-300/80 shrink-0" />}
                              <span className="truncate">{card.label}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Slim Extra Game Ready Clips Row */}
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] text-stone-400">More clips:</span>
                      <div className="flex items-center gap-1.5">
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
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium capitalize inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-[#ffc53d] text-[#12100b] font-semibold'
                                  : 'bg-[#161513] border border-white/12 text-stone-300 hover:border-amber-400/50 hover:text-amber-200'
                              }`}
                            >
                              {!hasGameReady && <Lock className="w-2.5 h-2.5 opacity-70" />}
                              <span>{extra}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Exact Bottom Info Pill: Weapons & equipment: use AssetBench Weapon Baker */}
                    <button
                      type="button"
                      onClick={() => setActiveDrawer('weapon_baker')}
                      className="w-full px-4 py-2.5 rounded-full bg-[#161513] border border-white/14 hover:border-amber-400/55 text-xs text-stone-200 hover:text-amber-200 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Info className="w-4 h-4 text-stone-200 shrink-0" />
                      <span className="truncate">Weapons &amp; equipment: use AssetBench Weapon Baker</span>
                    </button>
                  </div>
                </aside>
              </div>
            </div>

            {/* ================================================================
                BOTTOM PRODUCTION PIPELINE & YOUR OUTPUT INCLUDES BAR (Exact Mockup)
            ================================================================ */}
            <div className="ab-pipeline-shell rounded-[24px] px-5 py-3.5 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
              {/* Left: Gear + Production Pipeline + 7 Connected Gold Check Orbs */}
              <div className="flex-1 flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0">
                <div className="flex items-center gap-3 shrink-0">
                  <Settings className={`w-6 h-6 text-[#ffc53d] ${isPipelineRunning ? 'animate-spin' : ''}`} />
                  <div className="leading-tight">
                    <div className="text-xs font-bold text-stone-100 whitespace-nowrap">Production</div>
                    <div className="text-xs font-bold text-stone-100 whitespace-nowrap">Pipeline</div>
                  </div>
                </div>

                <div className="w-full overflow-x-auto pb-0.5 sm:pb-0">
                  <div className="flex items-start min-w-[590px] pt-0.5">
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
                            <span
                              className={`relative inline-flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${
                                completed || running
                                  ? 'ab-step-ring'
                                  : errored
                                    ? 'p-[2px] rounded-full bg-gradient-to-br from-red-400 to-red-600 shadow-[0_0_12px_rgba(239,68,68,0.45)]'
                                    : 'ab-step-ring-incomplete'
                              }`}
                            >
                              <span className="p-[2px] rounded-full bg-[#13110d] flex items-center justify-center">
                                <span
                                  className={`w-6 h-6 rounded-full flex items-center justify-center ${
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
                                    <Check className="w-3.5 h-3.5 stroke-[3.2]" />
                                  ) : running ? (
                                    <RefreshCw className="w-3 h-3 animate-spin" />
                                  ) : errored ? (
                                    <AlertCircle className="w-3 h-3" />
                                  ) : (
                                    <span className="w-3 h-3 rounded-full border-[1.8px] border-[#f2efe8]" />
                                  )}
                                </span>
                              </span>
                            </span>

                            <span
                              className={`text-xs font-medium whitespace-nowrap transition-colors ${
                                completed
                                  ? 'text-stone-100'
                                  : running
                                    ? 'text-amber-200'
                                    : errored
                                      ? 'text-red-300'
                                      : 'text-stone-400 group-hover:text-stone-200'
                              }`}
                            >
                              {step.label}
                            </span>
                          </button>

                          {idx < PIPELINE_STEPS.length - 1 && (
                            <div
                              className={`flex-1 min-w-[16px] -mx-1 mt-[15px] rounded-full ${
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

              <div className="hidden xl:block w-px h-14 bg-white/14 shrink-0" />

              {/* Right: Your Output Includes + 6 Exact Labeled Format Tiles */}
              <div className="shrink-0 flex flex-col gap-1.5">
                <div className="text-xs font-semibold text-stone-100">Your Output Includes:</div>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {outputTiles.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => {
                        setInspectorTab(tile.id);
                        setInspectorOpen(true);
                      }}
                      className={`px-2 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 min-w-[58px] min-h-[54px] transition-colors cursor-pointer shrink-0 ${
                        tile.unlocked
                          ? 'bg-[#1a1916] border-white/18 text-stone-100 hover:border-[#ffc53d]'
                          : 'bg-[#131210] border-white/10 text-stone-300 hover:border-amber-300/45 hover:text-stone-100'
                      }`}
                    >
                      {tile.icon}
                      <span className="text-[10px] leading-[1.15] font-medium text-center whitespace-pre-line">
                        {tile.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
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
