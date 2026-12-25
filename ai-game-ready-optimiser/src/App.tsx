import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type * as THREE from 'three';
import {
  AlertTriangle,
  ArrowRight,
  Bone,
  Check,
  CheckCircle2,
  Circle,
  Download,
  FileText,
  FolderArchive,
  Info,
  Layers,
  Loader2,
  Lock,
  Play,
  Pause,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Unlock,
  Upload,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AIAdviceResponse,
  CustomLimits,
  LoadedAsset,
  OptimizationStepLog,
  PipelineRunResult,
  PresetId,
  StepKind,
} from './types/optimiser';
import {
  formatBytes,
  formatCompactNumber,
  loadSavedCustomLimits,
  loadSavedPreset,
  PRESET_ORDER,
  resolveEffectivePreset,
  saveCustomLimits,
  savePreset,
  TARGET_PRESETS,
} from './shared/config/presets';
import {
  canDownload,
  consumeDownload,
  getDownloadGateState,
  getFreeDownloadsRemaining,
  hasFullAccess,
  upgradeTier,
  type DownloadGateState,
  type PlanTier,
} from './shared/services/downloadGate';
import {
  buildLoadedAssetFromScene,
  cloneSceneDeep,
  disposeObject3D,
  loadModelFromFiles,
  loadModelFromUrl,
} from './shared/glb/loaderAndAnalyser';
import { inspectModelRig } from './shared/glb/rigInspector';
import {
  assessCharacterReadiness,
  faceForward,
  groundOnly,
  reposeCharacter,
  setHeight,
} from './shared/glb/characterReadiness';
import { CharacterReadinessCard, type ReadinessFix } from './components/CharacterReadinessCard';
import {
  createSampleModel,
  SAMPLE_MODELS,
  type SampleModelId,
} from './shared/glb/modelFactory';
import { fetchOptimiserAdvice } from './shared/services/aiAdviceClient';
import {
  detectBudgetViolations,
  runAutoOptimisePipeline,
} from './tools/ai-optimiser/pipeline';
import {
  downloadLodPackZip,
  downloadOptimisedGLB,
  downloadOptimizationReport,
} from './tools/ai-optimiser/exporters';
import { useAssetBenchScheme, VIEWPORT_PALETTES } from './shared/theme';
import { Viewport3D } from './components/Viewport3D';
import { BeforeAfterCompare } from './components/BeforeAfterCompare';
import { BatchModal } from './components/BatchModal';
import { InfoModal, PricingModal } from './components/Modals';

const IS_EMBEDDED =
  typeof window !== 'undefined' &&
  (window.parent !== window || new URLSearchParams(window.location.search).get('embed') === '1');

const BENCHBOT_URLS = [
  '/vault/models/opt/benchbot.glb?v=20261211',
  '/vault/models/benchbot.glb?v=20261211',
];

const PHYSICS_ENGINE_OPTIONS = [
  { id: 'unreal-ucx', label: 'Unreal (UCX_)', short: 'Unreal' },
  { id: 'unity-collider', label: 'Unity Colliders', short: 'Unity' },
  { id: 'godot-colonly', label: 'Godot (-colonly)', short: 'Godot' },
  { id: 'gltf-khr', label: 'Web / glTF KHR', short: 'Web / glTF' },
] as const;

type PhysicsEngineId = (typeof PHYSICS_ENGINE_OPTIONS)[number]['id'];

export default function App() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);
  const sourceRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef<HTMLDivElement | null>(null);
  const stepsRef = useRef<HTMLElement | null>(null);
  const rightRailRef = useRef<HTMLElement | null>(null);
  const dragDepthRef = useRef(0);
  const processFilesRef = useRef<(files: File[], bypassWarning?: boolean) => Promise<void>>(async () => {});

  // Live Asset Bench colour scheme sync (Classic, Ember, Light, Royal, Ocean, Mono)
  const scheme = useAssetBenchScheme();
  const viewportPalette = VIEWPORT_PALETTES[scheme];

  // Asset state
  const [asset, setAsset] = useState<LoadedAsset | null>(null);
  const [activeSample, setActiveSample] = useState<SampleModelId | null>('robot');
  const [loadingAsset, setLoadingAsset] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [largeFilePending, setLargeFilePending] = useState<File[] | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Viewport state
  const [viewMode, setViewMode] = useState<'textured' | 'wireframe'>('textured');
  const [playAnimation, setPlayAnimation] = useState(false);
  const [stageView, setStageView] = useState<'model' | 'compare'>('model');

  // Target & options state (remembered in localStorage)
  const [presetId, setPresetId] = useState<PresetId>(() => loadSavedPreset());
  const [customLimits, setCustomLimits] = useState<CustomLimits>(() => loadSavedCustomLimits());
  const [keepRigAndAnim, setKeepRigAndAnim] = useState(true);
  const [generateLods, setGenerateLods] = useState(true);
  const [aiTextureCheck, setAiTextureCheck] = useState(false);
  const [offlineAiMode, setOfflineAiMode] = useState(false);
  const [lockedOffSteps, setLockedOffSteps] = useState<Set<StepKind>>(new Set());

  // Next stage: 1-click Simple Physics engine tickboxes
  const [physicsEngines, setPhysicsEngines] = useState<PhysicsEngineId[]>(['unreal-ucx']);
  const [autoFitPhysics, setAutoFitPhysics] = useState(true);

  // AI advice state
  const [aiAdvice, setAiAdvice] = useState<AIAdviceResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Pipeline state
  const [isOptimising, setIsOptimising] = useState(false);
  const [progressInfo, setProgressInfo] = useState<{
    currentStepIndex: number;
    totalSteps: number;
    progressPct: number;
    steps: OptimizationStepLog[];
    activeLabel: string;
  } | null>(null);
  const [runResult, setRunResult] = useState<PipelineRunResult | null>(null);
  const [activeHistoryIndex, setActiveHistoryIndex] = useState<number | null>(null);

  // DownloadGate & Modals (when embedded, synced with Asset Bench's real DownloadGate via run-beacon.js)
  const [gate, setGate] = useState<DownloadGateState>(() => getDownloadGateState());
  const [parentUsesLeft, setParentUsesLeft] = useState<number | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [infoModal, setInfoModal] = useState<'privacy' | 'tools' | 'guides' | 'tests' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const effectivePreset = useMemo(
    () => resolveEffectivePreset(presetId, customLimits),
    [presetId, customLimits],
  );

  // Sync embedded height & parent Asset Bench DownloadGate uses
  useEffect(() => {
    if (!IS_EMBEDDED) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'assetbench:uses' && typeof e.data.left === 'number') {
        setParentUsesLeft(e.data.left);
      }
    };
    window.addEventListener('message', onMessage);
    try {
      window.parent.postMessage({ type: 'assetbench:uses?' }, '*');
    } catch {
      // ignore
    }

    const el = rootRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      const postHeight = () => {
        const h = Math.ceil(el.scrollHeight);
        try {
          window.parent.postMessage({ type: 'assetbench:height', height: h }, '*');
        } catch {
          // ignore
        }
      };
      ro = new ResizeObserver(postHeight);
      ro.observe(el);
      postHeight();
    }
    return () => {
      window.removeEventListener('message', onMessage);
      ro?.disconnect();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const disposePreviousRun = useCallback((prev: PipelineRunResult | null) => {
    if (!prev) return;
    prev.history.forEach((snap) => disposeObject3D(snap.scene));
  }, []);

  // Set once the visitor's own model is on its way, so the opening sample can't land on top of it
  const ownModelRef = useRef(false);

  // Load initial sample model (real Asset Bench BenchBot GLB, with procedural fallback if offline)
  const loadSample = useCallback(
    async (sampleId: SampleModelId) => {
      ownModelRef.current = false;
      setLoadingAsset(true);
      setLoadError(null);
      setActiveSample(sampleId);
      setRunResult((prev) => {
        disposePreviousRun(prev);
        return null;
      });
      setProgressInfo(null);
      setActiveHistoryIndex(null);

      try {
        let loaded: LoadedAsset | null = null;
        if (sampleId === 'robot') {
          for (const url of BENCHBOT_URLS) {
            try {
              loaded = await loadModelFromUrl(url, 'benchbot.glb');
              break;
            } catch {
              // try next URL / procedural fallback
            }
          }
        }
        if (!loaded) {
          const { scene, animations, fileName } = createSampleModel(sampleId);
          loaded = await buildLoadedAssetFromScene(scene, animations, fileName, 'GLB');
        }
        if (ownModelRef.current) {
          disposeObject3D(loaded.scene);
          return;
        }
        setAsset((prev) => {
          if (prev) disposeObject3D(prev.scene);
          return loaded;
        });
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load sample model.');
      } finally {
        if (!ownModelRef.current) setLoadingAsset(false);
      }
    },
    [disposePreviousRun],
  );

  useEffect(() => {
    loadSample('robot');
    return () => {
      abortRef.current?.abort();
    };
  }, [loadSample]);

  // Persist preset & custom limits
  useEffect(() => {
    savePreset(presetId);
    setGenerateLods(TARGET_PRESETS[presetId].defaultGenerateLods);
  }, [presetId]);

  useEffect(() => {
    saveCustomLimits(customLimits);
  }, [customLimits]);

  // Fetch AI explanation & plan whenever asset, preset, or texture-check toggle changes
  useEffect(() => {
    if (!asset) return;
    let cancelled = false;
    setAiLoading(true);

    fetchOptimiserAdvice(asset.stats, effectivePreset, {
      includeTextureCheck: aiTextureCheck,
      scene: asset.scene,
      offlineMode: offlineAiMode,
    })
      .then((advice) => {
        if (!cancelled) setAiAdvice(advice);
      })
      .finally(() => {
        if (!cancelled) setAiLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [asset, effectivePreset, aiTextureCheck, offlineAiMode]);

  // File drop & file picker handler (with >150MB mobile / >500MB desktop guard)
  const processUploadedFiles = useCallback(
    async (files: File[], bypassWarning = false) => {
      if (!files.length) return;
      const totalSize = files.reduce((acc, f) => acc + f.size, 0);
      const isMobileViewport = window.innerWidth < 768;
      const thresholdBytes = (isMobileViewport ? 150 : 500) * 1024 * 1024;

      if (!bypassWarning && totalSize > thresholdBytes) {
        setLargeFilePending(files);
        return;
      }

      ownModelRef.current = true;
      setLargeFilePending(null);
      setLoadingAsset(true);
      setLoadError(null);
      setActiveSample(null);
      setRunResult((prev) => {
        disposePreviousRun(prev);
        return null;
      });
      setProgressInfo(null);
      setActiveHistoryIndex(null);

      try {
        const loaded = await loadModelFromFiles(files);
        setAsset((prev) => {
          if (prev) disposeObject3D(prev.scene);
          return loaded;
        });
        showToast(`Loaded ${loaded.fileName} (${formatBytes(loaded.stats.fileSizeBytes)})`);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Unable to parse 3D model file.');
      } finally {
        setLoadingAsset(false);
      }
    },
    [disposePreviousRun, showToast],
  );

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length) {
      void processUploadedFiles(dropped);
    }
  };

  processFilesRef.current = processUploadedFiles;

  // A model handed over by another tool on the page around this frame
  useEffect(() => {
    if (!IS_EMBEDDED) return;
    const onHandOff = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.type !== 'assetbench:load-model' || !e.data.glbBytes) return;
      const file = new File([e.data.glbBytes], e.data.fileName || 'model.glb', { type: 'model/gltf-binary' });
      void processFilesRef.current?.([file]);
    };
    window.addEventListener('message', onHandOff);
    window.parent.postMessage({ type: 'assetbench:model-ready' }, '*');
    return () => window.removeEventListener('message', onHandOff);
  }, []);

  // Bulletproof window-wide drag & drop + native input change bridge (handles ToolDropAnywhere drops & paste)
  useEffect(() => {
    const hasFiles = (e: globalThis.DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onWinDragEnter = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    };
    const onWinDragOver = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      setIsDragging(true);
    };
    const onWinDragLeave = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDragging(false);
    };
    const onWinDrop = (e: globalThis.DragEvent) => {
      dragDepthRef.current = 0;
      setIsDragging(false);
      if (e.defaultPrevented || !hasFiles(e)) return;
      e.preventDefault();
      const dropped = Array.from(e.dataTransfer?.files ?? []);
      if (dropped.length) {
        void processFilesRef.current(dropped);
      }
    };

    // Native DOM change listener so programmatic DataTransfer drops from parent ToolDropAnywhere always fire in React 19
    const input = fileInputRef.current;
    const onNativeInputChange = () => {
      if (input?.files && input.files.length > 0) {
        const picked = Array.from(input.files);
        input.value = '';
        void processFilesRef.current(picked);
      }
    };

    window.addEventListener('dragenter', onWinDragEnter);
    window.addEventListener('dragover', onWinDragOver);
    window.addEventListener('dragleave', onWinDragLeave);
    window.addEventListener('drop', onWinDrop);
    input?.addEventListener('change', onNativeInputChange);

    return () => {
      window.removeEventListener('dragenter', onWinDragEnter);
      window.removeEventListener('dragover', onWinDragOver);
      window.removeEventListener('dragleave', onWinDragLeave);
      window.removeEventListener('drop', onWinDrop);
      input?.removeEventListener('change', onNativeInputChange);
    };
  }, []);

  // Run the goal-seeking auto-optimisation pipeline
  const handleRunOptimise = async (overridePresetId?: PresetId, overrideLocked?: Set<StepKind>) => {
    if (!asset || isOptimising) return;
    const targetPreset = overridePresetId
      ? resolveEffectivePreset(overridePresetId, customLimits)
      : effectivePreset;
    const locked = overrideLocked ?? lockedOffSteps;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsOptimising(true);
    setRunResult((prev) => {
      disposePreviousRun(prev);
      return null;
    });
    setActiveHistoryIndex(null);

    try {
      const result = await runAutoOptimisePipeline(asset, {
        preset: targetPreset,
        keepAnimations: keepRigAndAnim,
        keepRig: keepRigAndAnim,
        generateLods,
        lockedOffSteps: locked,
        aiAdvice,
        signal: controller.signal,
        onProgress: (info) => {
          setProgressInfo(info);
        },
      });
      setRunResult(result);
      const bestIdx = result.history.indexOf(result.bestCandidate);
      setActiveHistoryIndex(bestIdx >= 0 ? bestIdx : result.history.length - 1);
      window.setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    } finally {
      setIsOptimising(false);
    }
  };

  const handleCancelRun = () => {
    abortRef.current?.abort();
  };

  const handleToggleLockStep = (kind: StepKind) => {
    const next = new Set(lockedOffSteps);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    setLockedOffSteps(next);
  };

  const handleUndoLastStep = () => {
    if (!runResult || activeHistoryIndex === null || activeHistoryIndex <= 0) return;
    setActiveHistoryIndex(activeHistoryIndex - 1);
    showToast(`Reverted to "${runResult.history[activeHistoryIndex - 1].stepLabel}"`);
  };

  const openPricingOrPaywall = () => {
    if (IS_EMBEDDED) {
      try {
        window.parent.postMessage({ type: 'assetbench:locked' }, '*');
        return;
      } catch {
        // fallback below
      }
    }
    setPricingOpen(true);
  };

  // Gated download handler — when embedded, Asset Bench's run-beacon.js intercepts the anchor click
  // and runs the real site DownloadGate, UsesService, and Paywall without double-counting.
  const guardAndRunDownload = (action: () => void | Promise<void>) => {
    if (IS_EMBEDDED) {
      if (parentUsesLeft === 0) {
        openPricingOrPaywall();
        return;
      }
      void action();
      return;
    }
    if (!canDownload(gate)) {
      setPricingOpen(true);
      return;
    }
    const nextGate = consumeDownload(gate);
    setGate(nextGate);
    void action();
  };

  const handleUpgrade = (tier: PlanTier) => {
    const next = upgradeTier(tier);
    setGate(next);
    showToast(`Unlocked ${tier.replace('-', ' ')} plan.`);
  };

  const activeCandidate = useMemo(() => {
    if (!runResult) return null;
    if (activeHistoryIndex !== null && runResult.history[activeHistoryIndex]) {
      return runResult.history[activeHistoryIndex];
    }
    return runResult.bestCandidate;
  }, [runResult, activeHistoryIndex]);

  // A finished run shows itself: before/after on the stage, downloads at the top of the right rail
  useEffect(() => {
    setStageView(runResult ? 'compare' : 'model');
    if (runResult) rightRailRef.current?.scrollTo({ top: 0 });
  }, [runResult]);
  const showCompare = stageView === 'compare' && Boolean(activeCandidate);

  // Same height as the other workbenches (studio-workbench.css), measured on the page around this frame:
  // 100vh in here is the frame's own height, which follows its content.
  useEffect(() => {
    let host: Window = window;
    try {
      if (window.parent.innerHeight) host = window.parent;
    } catch {
      // Cross-origin parent: use our own window
    }
    const fit = () => {
      const h = Math.min(940, Math.max(720, host.innerHeight - 96));
      document.documentElement.style.setProperty('--agro-h', `${h}px`);
      see();
    };
    // The part of this frame that is on screen, so dialogs and messages open where the reader is looking
    const see = () => {
      const frame = host === window ? null : window.frameElement;
      if (!frame) return;
      const r = frame.getBoundingClientRect();
      const top = Math.max(0, -r.top);
      const height = Math.max(320, Math.min(r.bottom, host.innerHeight) - Math.max(r.top, 0));
      document.documentElement.style.setProperty('--agro-view-top', `${top}px`);
      document.documentElement.style.setProperty('--agro-view-h', `${height}px`);
    };
    fit();
    host.addEventListener('resize', fit);
    host.addEventListener('scroll', see, { passive: true });
    return () => {
      host.removeEventListener('resize', fit);
      host.removeEventListener('scroll', see);
    };
  }, []);

  const budget = useMemo(
    () => (asset ? detectBudgetViolations(asset.stats, effectivePreset) : null),
    [asset, effectivePreset],
  );

  const rigInfo = useMemo(
    () => (asset ? inspectModelRig(asset.scene, asset.animations) : null),
    [asset],
  );

  // Character readiness (user, 23 Dec 2026: "it isn't game ready if it isn't in a T-pose or rigged"): pose, rig,
  // facing, height and origin, with fixes that swap in a fixed copy and keep the one before it for Undo.
  const [forceCharacter, setForceCharacter] = useState(false);
  const [readinessUndo, setReadinessUndo] = useState<LoadedAsset | null>(null);
  const readinessIdsRef = useRef(new Set<string>());
  const readiness = useMemo(
    () => (asset ? assessCharacterReadiness(asset.scene, { forceCharacter }) : null),
    [asset, forceCharacter],
  );
  useEffect(() => {
    // a model loaded some other way (not one of our fixes): forget the undo copy and the "it's a character" tick
    if (!asset || readinessIdsRef.current.has(asset.id)) return;
    readinessIdsRef.current.clear();
    setForceCharacter(false);
    setReadinessUndo((prev) => {
      if (prev) disposeObject3D(prev.scene);
      return null;
    });
  }, [asset]);

  const swapInFixedAsset = (next: LoadedAsset) => {
    readinessIdsRef.current.add(next.id);
    setRunResult((prev) => {
      disposePreviousRun(prev);
      return null;
    });
    setProgressInfo(null);
    setActiveHistoryIndex(null);
    // keep only the model as it was before the first fix, for Undo; fixes in between are let go
    if (!readinessUndo) setReadinessUndo(asset);
    else if (asset && asset !== readinessUndo) disposeObject3D(asset.scene);
    setAsset(next);
  };

  const handleReadinessFix = async (fix: ReadinessFix) => {
    if (!asset || !readiness) return;
    const copy = cloneSceneDeep(asset.scene);
    let note = '';
    if (fix.kind === 'repose') {
      const res = reposeCharacter(copy, { target: fix.target, straightenLegs: fix.straightenLegs });
      note = `Now in a ${fix.target}-pose (${res.changed.join(', ')}), bound there as the rest pose`;
    } else if (fix.kind === 'face-forward') {
      faceForward(copy, readiness.facing);
      note = 'Turned to face +Z';
    } else if (fix.kind === 'height') {
      setHeight(copy, fix.metres);
      note = `Scaled to ${fix.metres.toFixed(2)} m tall`;
    } else {
      groundOnly(copy);
      note = 'Standing on the ground, origin between the feet';
    }
    const next = await buildLoadedAssetFromScene(copy, asset.animations, asset.fileName, asset.sourceFormat);
    swapInFixedAsset(next);
    showToast(note);
  };

  const handleReadinessUndo = () => {
    if (!readinessUndo) return;
    const back = readinessUndo;
    readinessIdsRef.current.add(back.id);
    setRunResult((prev) => {
      disposePreviousRun(prev);
      return null;
    });
    setProgressInfo(null);
    setActiveHistoryIndex(null);
    setReadinessUndo(null);
    setAsset((prev) => {
      if (prev && prev !== back) disposeObject3D(prev.scene);
      return back;
    });
    showToast('Back to the model as it was');
  };

  const handleAutoRigged = async (rigged: ArrayBuffer, animations: { label: string; bytes: ArrayBuffer }[]) => {
    if (!asset) return;
    const base = asset.fileName.replace(/\.[^/.]+$/, '');
    const loaded = await loadModelFromFiles([new File([rigged], `${base}_rigged.glb`)]);
    const clips: THREE.AnimationClip[] = [...loaded.animations];
    for (const a of animations) {
      try {
        const anim = await loadModelFromFiles([new File([a.bytes], `${base}_${a.label}.glb`)]);
        anim.animations.forEach((clip, i) => {
          clip.name = anim.animations.length > 1 ? `${a.label} ${i + 1}` : a.label;
          clips.push(clip);
        });
        disposeObject3D(anim.scene);
      } catch {
        /* skip an animation that won't load */
      }
    }
    const next = await buildLoadedAssetFromScene(loaded.scene, clips, `${base}_rigged.glb`, 'GLB');
    swapInFixedAsset(next);
  };

  // Share model & rig context with the parent page's AI Tool Suggestion strip
  useEffect(() => {
    if (!IS_EMBEDDED || !asset || !rigInfo) return;
    try {
      window.parent.postMessage(
        {
          type: 'assetbench:model-context',
          fileName: asset.fileName,
          isRigged: rigInfo.isRigged,
          rigStandard: rigInfo.standard,
          boneCount: rigInfo.boneCount,
          animationCount: rigInfo.animationCount,
          optimised: Boolean(runResult),
          preset: effectivePreset.name,
        },
        '*',
      );
    } catch {
      // ignore
    }
  }, [asset, rigInfo, runResult, effectivePreset.name]);

  const togglePhysicsEngine = (id: PhysicsEngineId) => {
    setPhysicsEngines((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((e) => e !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleChainToTool = (toolId: string, opts?: { withPhysics?: boolean }) => {
    if (!asset) return;
    const candidate = activeCandidate;
    const bytes = candidate ? candidate.glbBytes : asset.glbBytes;
    const baseName = asset.fileName.replace(/\.[^/.]+$/, '');
    const outName = candidate ? `${baseName}-${effectivePreset.id}.glb` : `${baseName}.glb`;
    const engines = opts?.withPhysics ? physicsEngines : [];
    const copyBuf = bytes.slice().buffer;

    if (IS_EMBEDDED) {
      try {
        window.parent.postMessage(
          {
            type: 'assetbench:chain-tool',
            toolId,
            fileName: outName,
            glbBytes: copyBuf,
            isRigged: rigInfo?.isRigged ?? asset.stats.isRigged,
            rigStandard: rigInfo?.standard ?? '',
            engines,
            autoFitPhysics: opts?.withPhysics ? autoFitPhysics : false,
          },
          '*',
          [copyBuf],
        );
        showToast(
          opts?.withPhysics
            ? `Sending ${outName} → Simple Physics (${engines.map((e) => PHYSICS_ENGINE_OPTIONS.find((x) => x.id === e)?.short || e).join(', ')})`
            : `Opening ${outName} in next tool below…`,
        );
        return;
      } catch {
        // fallback below
      }
    }
    window.open(`/${toolId}`, '_blank', 'noopener');
  };

  const freeRemaining = IS_EMBEDDED
    ? parentUsesLeft === null
      ? 3
      : parentUsesLeft === -1
        ? Infinity
        : parentUsesLeft
    : getFreeDownloadsRemaining(gate);
  const isUnlimited = IS_EMBEDDED ? parentUsesLeft === -1 : gate.tier !== 'free';
  const fullAccess = IS_EMBEDDED ? parentUsesLeft === -1 : hasFullAccess(gate);

  const reveal = (ref: { current: HTMLElement | null }) => () =>
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const workSteps: { label: string; go: (() => void) | null }[] = [
    { label: 'Source', go: reveal(sourceRef) },
    { label: 'Target', go: reveal(targetRef) },
    { label: 'Optimise', go: progressInfo || runResult ? reveal(stepsRef) : null },
    { label: 'Compare', go: activeCandidate ? () => { setStageView('compare'); reveal(resultsRef)(); } : null },
    { label: 'Export', go: activeCandidate ? () => rightRailRef.current?.scrollTo({ top: 0, behavior: 'smooth' }) : null },
  ];
  const activeStep = isOptimising ? 2 : activeCandidate ? (showCompare ? 3 : 4) : asset ? 1 : 0;

  const nextTighterPresetId: PresetId =
    presetId === 'web' ? 'mobile' : presetId === 'mobile' ? 'vr' : 'web';

  return (
    <div
      ref={rootRef}
      className={`${IS_EMBEDDED ? '' : 'min-h-screen'} bg-[var(--ab-canvas)] text-[var(--ab-ink)] flex flex-col`}
    >
      {/* Standalone Top Bar (hidden when embedded inside Asset Bench's real site shell) */}
      {!IS_EMBEDDED && (
        <header className="sticky top-0 z-30 bg-[var(--ab-header,var(--ab-surface))]/95 border-b border-[var(--ab-divider)]">
          <div className="px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
            <a
              href="#top"
              className="inline-flex items-center gap-2.5 text-[var(--ab-ink)] font-bold tracking-tight whitespace-nowrap shrink-0"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z"
                  fill="var(--ab-accent)"
                  stroke="var(--ab-hi)"
                  strokeWidth="1.6"
                />
                <path d="M12 2.5V12M12 12L20.5 7.25M12 12L3.5 7.25" stroke="var(--ab-accent-ink)" strokeWidth="1.4" />
              </svg>
              <span className="font-[var(--font-display)] text-base font-extrabold tracking-tight">
                <span className="text-[#f8fafc]">ASSET</span>{' '}
                <span className="text-[#f43f5e]">BENCH</span>
              </span>
            </a>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--ab-ink-2)]"
            >
              <button
                type="button"
                onClick={() => setInfoModal('tools')}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Tools
              </button>
              <button
                type="button"
                onClick={() => setBatchOpen(true)}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Batch
              </button>
              <button
                type="button"
                onClick={() => setInfoModal('guides')}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Guides
              </button>
              <button
                type="button"
                onClick={openPricingOrPaywall}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Pricing
              </button>
            </nav>

            <button
              type="button"
              onClick={openPricingOrPaywall}
              className="px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-[var(--ab-hi)] bg-[var(--ab-accent-soft)] hover:bg-[var(--ab-accent-soft-hover)] border border-[var(--ab-accent-border)] transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              {!isUnlimited
                ? `${freeRemaining} of ${gate.freeLimit} free downloads left`
                : 'Unlimited access'}
            </button>
          </div>
        </header>
      )}

      <div
        id="top"
        className={IS_EMBEDDED ? 'w-full' : 'flex-1 w-full px-3 sm:px-5 py-5 space-y-5'}
      >
        {!IS_EMBEDDED && (
          <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--ab-hi)] mb-2">
                <span>3D</span>
                <span aria-hidden="true">·</span>
                <span>AI-Assisted</span>
                <span aria-hidden="true">·</span>
                <span>Runs in your browser</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--ab-ink)]">
                AI Game-Ready Optimiser
              </h1>
              <p className="mt-2.5 text-sm sm:text-[15px] text-[var(--ab-ink-2)] leading-relaxed">
                Drop a model, pick a target, press one button. The optimiser runs each tool in turn,
                checks the result after every step, and keeps the best-looking version that fits.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setInfoModal('privacy')}
              className={`self-start lg:self-end inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                aiTextureCheck
                  ? 'bg-[var(--ab-warn-bg)] border-[var(--ab-warn-border)] text-[var(--ab-warn-ink)] hover:bg-[var(--ab-warn-bg-hover)]'
                  : 'bg-[var(--ab-surface)] border-[var(--ab-border)] text-[var(--ab-ink-2)] hover:border-[var(--ab-border-strong)] hover:text-[var(--ab-ink)]'
              }`}
            >
              {aiTextureCheck ? (
                <>
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>Stats + 256 px thumbnails sent to AI</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0 text-[var(--ab-ok-ink)]" />
                  <span>Stays on this device unless you send it</span>
                </>
              )}
            </button>
          </section>
        )}

        {/* Large file warning banner (>150MB mobile / >500MB desktop) */}
        {largeFilePending && (
          <div className="bg-[var(--ab-warn-bg)] border border-[var(--ab-warn-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-[var(--ab-warn-ink)]">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                Large asset detected ({formatBytes(largeFilePending.reduce((a, f) => a + f.size, 0))}).
                Processing very large 3D files locally may take extra memory on this device.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLargeFilePending(null)}
                className="px-3.5 py-2 min-h-[44px] rounded-lg border border-[var(--ab-border-strong)] bg-[var(--ab-surface)] text-xs font-medium text-[var(--ab-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => processUploadedFiles(largeFilePending, true)}
                className="px-3.5 py-2 min-h-[44px] rounded-lg bg-[var(--ab-accent)] hover:bg-[var(--ab-accent-hover)] text-xs font-semibold text-[var(--ab-accent-ink)]"
              >
                Continue anyway
              </button>
            </div>
          </div>
        )}

        {loadError && (
          <div className="bg-[var(--ab-err-bg)] border border-[var(--ab-err-border)] p-4 flex items-center justify-between gap-3 text-sm text-[var(--ab-err-ink)]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => setLoadError(null)}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* The shared Asset Bench workbench (src/styles/studio-workbench.css): header, steps, rails and stage, as in the other tools */}
        <section className="ab-wb agro-wb" aria-label="AI Game-Ready Optimiser workbench">
          <header className="ab-wb__header">
            <div className="ab-wb__brand">
              <span className="ab-wb__logo">
                <span className="ab-wb__logo-icon"><Sparkles /></span>
                <span className="ab-wb__wordmark">ASSET <b>BENCH</b></span>
              </span>
              <span className="ab-wb__divider" />
              <div className="ab-wb__titles">
                <h2 className="ab-wb__title">AI Game-Ready Optimiser</h2>
                <span className="ab-wb__subtitle">assetbench.co.uk · target · optimise · compare · LODs · export</span>
              </div>
            </div>
            <div className="ab-wb__header-right">
              <button type="button" className="ab-wb__btn agro-privacy" onClick={() => setInfoModal('privacy')}>
                {aiTextureCheck ? <Info /> : <Lock className="text-[var(--ab-ok-ink)]" />}
                <span>{aiTextureCheck ? 'Stats + 256 px thumbnails sent to AI' : 'Stays on this device unless you send it'}</span>
              </button>
              <button type="button" className="ab-wb__btn agro-secondary" onClick={() => setInfoModal('tests')}><Wrench /><span>Checks</span></button>
              <button type="button" className="ab-wb__btn agro-secondary" onClick={() => setBatchOpen(true)}><FolderArchive /><span>Batch folder</span></button>
              <button
                type="button"
                disabled={!asset || !runResult || !activeCandidate}
                onClick={() =>
                  guardAndRunDownload(() => {
                    downloadOptimisedGLB(
                      activeCandidate!.glbBytes,
                      asset!.fileName,
                      effectivePreset.id,
                    );
                    showToast('Exported optimised GLB file.');
                  })
                }
                className="ab-wb__btn ab-wb__btn--amber"
              >
                Export GLB
              </button>
            </div>
          </header>

          <nav className="ab-wb__pipeline" aria-label="Steps">
            {workSteps.map((step, i) => (
              <span key={step.label} className="ab-wb__step-wrap">
                {i > 0 && <span className="ab-wb__arrow" aria-hidden="true">→</span>}
                <button
                  type="button"
                  disabled={!step.go}
                  aria-current={i === activeStep ? 'step' : undefined}
                  className={`ab-wb__step ${i === activeStep ? 'is-active' : ''}`}
                  onClick={() => step.go?.()}
                >
                  <span className="ab-wb__step-num">{i + 1}</span>
                  {step.label}
                  {i < activeStep && <Check className="ab-wb__step-check" />}
                </button>
              </span>
            ))}
          </nav>

          <div className="ab-wb__body">
            <aside className="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
              <div ref={sourceRef} className="ab-wb__card agro-source">
                <h2 className="ab-wb__card-title"><Upload /> Source model</h2>
                {asset && (
                  <div className="ab-wb__file-meta">
                    <span className="ab-wb__file-name">{asset.fileName}</span>
                    <span className="ab-wb__file-sub">
                      {asset.stats.isRigged ? 'Rigged' : `${asset.stats.meshes} meshes`}
                      {asset.stats.animations > 0 ? ` · ${asset.stats.animations} animation${asset.stats.animations === 1 ? '' : 's'}` : ' · Static'}
                    </span>
                  </div>
                )}
                <button type="button" className="agro-drop" onClick={() => fileInputRef.current?.click()}>
                  <span className="agro-drop__title">Drag &amp; drop your own model</span>
                  <span className="agro-drop__sub">GLB, glTF, FBX, OBJ, STL or ZIP</span>
                  <span className="ab-wb__btn ab-wb__btn--block"><Upload /> Choose 3D file</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".glb,.gltf,.fbx,.obj,.mtl,.stl,.zip"
                  className="hidden"
                />
                <div className="ab-wb__grid-3" role="group" aria-label="Sample models">
                  {SAMPLE_MODELS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      aria-pressed={activeSample === sample.id}
                      onClick={() => loadSample(sample.id)}
                      className={`ab-wb__chip ${activeSample === sample.id ? 'selected' : ''}`}
                    >
                      {sample.id === 'robot' ? 'BenchBot' : sample.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* "What makes it big" Stacked Bar */}
            {asset && (
              <div className="ab-wb__card ">
                <div className="flex items-center justify-between gap-2 ">
                  <h2 className="ab-wb__card-title">What makes it big</h2>
                  <span className="text-xs font-mono tabular-nums text-[var(--ab-ink-2)]">
                    {formatBytes(asset.stats.fileSizeBytes)}
                  </span>
                </div>

                <div className="h-3 w-full rounded-full overflow-hidden bg-[var(--ab-surface-subtle)] flex">
                  {(
                    [
                      ['texturesBytes', 'var(--ab-seg-tex)'],
                      ['geometryBytes', 'var(--ab-seg-geo)'],
                      ['animationBytes', 'var(--ab-seg-anim)'],
                      ['otherBytes', 'var(--ab-seg-other)'],
                    ] as const
                  ).map(([key, color]) => {
                    const bytes = asset.stats.breakdown[key];
                    const pct = Math.max(
                      bytes > 0 ? 2 : 0,
                      (bytes / Math.max(1, asset.stats.fileSizeBytes)) * 100,
                    );
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={key}
                        style={{ width: `${pct}%`, backgroundColor: color }}
                        className="h-full"
                      />
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-[var(--ab-ink-2)] tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[var(--ab-seg-tex)]" />
                    Textures {formatBytes(asset.stats.breakdown.texturesBytes)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[var(--ab-seg-geo)]" />
                    Geometry {formatBytes(asset.stats.breakdown.geometryBytes)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[var(--ab-seg-anim)]" />
                    Animation {formatBytes(asset.stats.breakdown.animationBytes)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[var(--ab-seg-other)]" />
                    Other {formatBytes(asset.stats.breakdown.otherBytes)}
                  </span>
                </div>
              </div>
            )}

              {/* Small Rig Inspector ("What rig?") */}
            {asset && rigInfo && (
              <div className="ab-wb__card ">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bone className="w-4 h-4 text-[var(--ab-hi)] shrink-0" />
                    <h2 className="ab-wb__card-title">Rig</h2>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                        rigInfo.isRigged
                          ? 'bg-[var(--ab-ok-bg)] border-[var(--ab-ok-border)] text-[var(--ab-ok-ink)]'
                          : 'bg-[var(--ab-surface-subtle)] border-[var(--ab-border)] text-[var(--ab-ink-2)]'
                      }`}
                    >
                      {rigInfo.standard}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleChainToTool('rig-inspector')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ab-hi)] hover:underline underline-offset-2 whitespace-nowrap"
                  >
                    <span>Full inspector</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                <p className="text-xs text-[var(--ab-ink-2)] leading-relaxed">{rigInfo.summary}</p>

                {rigInfo.isRigged && (
                  <>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono tabular-nums text-[var(--ab-ink-2)]">
                      <span>
                        Bones: <strong className="text-[var(--ab-ink)]">{rigInfo.boneCount}</strong>
                      </span>
                      <span>
                        Skinned meshes: <strong className="text-[var(--ab-ink)]">{rigInfo.skinnedMeshCount}</strong>
                      </span>
                      {rigInfo.rootBoneName && (
                        <span>
                          Root/Hips: <strong className="text-[var(--ab-ink)]">{rigInfo.rootBoneName}</strong>
                        </span>
                      )}
                      <span>
                        Clips: <strong className="text-[var(--ab-ink)]">{rigInfo.animationCount}</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['Hips', rigInfo.regions.hips],
                          ['Spine', rigInfo.regions.spine],
                          ['Head', rigInfo.regions.head],
                          ['Arms', rigInfo.regions.arms],
                          ['Legs', rigInfo.regions.legs],
                          ['Hands', rigInfo.regions.hands],
                          ['Fingers', rigInfo.regions.fingers],
                        ] as const
                      ).map(([label, ok]) => (
                        <span
                          key={label}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                            ok
                              ? 'bg-[var(--ab-ok-bg)] border-[var(--ab-ok-border)] text-[var(--ab-ok-ink)]'
                              : 'bg-[var(--ab-surface-subtle)] border-[var(--ab-divider)] text-[var(--ab-ink-muted)]'
                          }`}
                        >
                          {ok ? '✓' : '·'} {label}
                        </span>
                      ))}
                    </div>

                    {rigInfo.animationNames.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--ab-divider)]">
                        <span className="text-[11px] text-[var(--ab-ink-muted)]">Clips:</span>
                        {rigInfo.animationNames.slice(0, 5).map((clip) => (
                          <span
                            key={clip}
                            className="px-2 py-0.5 rounded bg-[var(--ab-surface-subtle)] border border-[var(--ab-border)] text-[11px] font-mono text-[var(--ab-ink-2)]"
                          >
                            {clip}
                          </span>
                        ))}
                        {rigInfo.animationNames.length > 5 && (
                          <span className="text-[11px] text-[var(--ab-ink-muted)]">
                            +{rigInfo.animationNames.length - 5} more
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {asset && readiness && (
              <CharacterReadinessCard
                asset={asset}
                readiness={readiness}
                forceCharacter={forceCharacter}
                onForceCharacter={setForceCharacter}
                onFix={handleReadinessFix}
                canUndo={!!readinessUndo}
                onUndo={handleReadinessUndo}
                onAutoRigged={handleAutoRigged}
                onLoadFiles={(files) => processUploadedFiles(files)}
                onChainToTool={(id) => handleChainToTool(id)}
                showToast={showToast}
              />
            )}
            </aside>

            <main
              ref={resultsRef}
              className={`ab-wb__stage agro-stage ${isDragging ? 'is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                setIsDragging(true);
              }}
              onDrop={handleDrop}
            >
              <div className="agro-stage__view">
                {showCompare && asset && activeCandidate ? (
                  <BeforeAfterCompare
                    beforeScene={asset.scene}
                    afterScene={activeCandidate.scene}
                    beforeAnimations={asset.animations}
                    afterAnimations={activeCandidate.animations}
                    beforeBytes={asset.stats.fileSizeBytes}
                    afterBytes={activeCandidate.stats.fileSizeBytes}
                    beforeTris={asset.stats.triangles}
                    afterTris={activeCandidate.stats.triangles}
                    viewportPalette={viewportPalette}
                    viewMode={viewMode}
                    playAnimation={playAnimation}
                  />
                ) : (
                  <Viewport3D
                    modelScene={asset?.scene ?? null}
                    animations={asset?.animations ?? []}
                    viewMode={viewMode}
                    playAnimation={playAnimation}
                    heightClass="h-full"
                    backgroundHex={viewportPalette.bg}
                    gridPrimary={viewportPalette.gridPrimary}
                    gridSecondary={viewportPalette.gridSecondary}
                    ariaLabel={asset ? `3D preview of ${asset.fileName}` : '3D model drop zone'}
                  />
                )}

                <div className="agro-vbar">
                  {activeCandidate && (
                    <div className="agro-seg" role="group" aria-label="Stage view">
                      <button type="button" aria-pressed={!showCompare} className="agro-vbtn" onClick={() => setStageView('model')}>Original</button>
                      <button type="button" aria-pressed={showCompare} className="agro-vbtn" onClick={() => setStageView('compare')}>Before / after</button>
                    </div>
                  )}
                  <div className="agro-seg" role="group" aria-label="3D shading mode">
                    <button type="button" aria-pressed={viewMode === 'textured'} className="agro-vbtn" onClick={() => setViewMode('textured')}>Textured</button>
                    <button type="button" aria-pressed={viewMode === 'wireframe'} className="agro-vbtn" onClick={() => setViewMode('wireframe')}>Wireframe</button>
                  </div>
                  {asset && asset.stats.animations > 0 && (
                    <div className="agro-seg">
                      <button type="button" className="agro-vbtn" aria-pressed={playAnimation} onClick={() => setPlayAnimation((p) => !p)}>
                        {playAnimation ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        {playAnimation ? 'Pause' : 'Play'}
                      </button>
                    </div>
                  )}
                </div>

                {isDragging && (
                  <div className="agro-stage__cover agro-stage__cover--drop">
                    <Upload className="w-8 h-8 text-[var(--ab-hi)]" />
                    <p className="text-base font-bold text-[var(--ab-ink)]">Drop your 3D model here</p>
                    <p className="text-xs text-[var(--ab-ink-2)]">GLB, glTF (+ZIP), FBX, OBJ or STL, converted in your browser</p>
                  </div>
                )}
                {loadingAsset && (
                  <div className="agro-stage__cover text-sm font-medium text-[var(--ab-ink-2)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--ab-hi)]" />
                    <span>Preparing 3D asset…</span>
                  </div>
                )}
              </div>

              {/* 4-Column KPI Strip */}
            {asset && budget && (
              <div className="agro-kpis">
                <div className="agro-kpi">
                  <p className="text-xs text-[var(--ab-ink-2)]">File size</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[var(--ab-ink)]">
                    {formatBytes(asset.stats.fileSizeBytes)}
                  </p>
                  <p
                    className={`text-[11px] font-medium tabular-nums ${
                      budget.fileSizeOk ? 'text-[var(--ab-ok-ink)]' : 'text-[var(--ab-err-ink)]'
                    }`}
                  >
                    {budget.fileSizeOk
                      ? `Within ${effectivePreset.maxFileSizeMB} MB`
                      : `Target ≤ ${effectivePreset.maxFileSizeMB} MB`}
                  </p>
                </div>

                <div className="agro-kpi">
                  <p className="text-xs text-[var(--ab-ink-2)]">Triangles</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[var(--ab-ink)]">
                    {formatCompactNumber(asset.stats.triangles)}
                  </p>
                  <p
                    className={`text-[11px] font-medium tabular-nums ${
                      budget.trianglesOk ? 'text-[var(--ab-ok-ink)]' : 'text-[var(--ab-err-ink)]'
                    }`}
                  >
                    {budget.trianglesOk
                      ? `Within ${formatCompactNumber(effectivePreset.maxTriangles)}`
                      : `Target ≤ ${formatCompactNumber(effectivePreset.maxTriangles)}`}
                  </p>
                </div>

                <div className="agro-kpi">
                  <p className="text-xs text-[var(--ab-ink-2)]">Texture memory</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[var(--ab-ink)]">
                    {asset.stats.textureCount > 0 ? formatBytes(asset.stats.textureMemoryBytes) : '0 MB'}
                  </p>
                  <p
                    className={`text-[11px] font-medium tabular-nums ${
                      budget.textureDimOk ? 'text-[var(--ab-ok-ink)]' : 'text-[var(--ab-err-ink)]'
                    }`}
                  >
                    {asset.stats.textureCount > 0
                      ? `${asset.stats.textureCount} × up to ${asset.stats.largestTextureDim}px`
                      : 'No textures'}
                  </p>
                </div>

                <div className="agro-kpi">
                  <p className="text-xs text-[var(--ab-ink-2)]">Draw calls</p>
                  <p className="text-base font-bold font-mono tabular-nums text-[var(--ab-ink)]">
                    {asset.stats.drawCalls}
                  </p>
                  <p
                    className={`text-[11px] font-medium tabular-nums ${
                      asset.stats.drawCalls <= effectivePreset.maxDrawCalls
                        ? 'text-[var(--ab-ok-ink)]'
                        : 'text-[var(--ab-err-ink)]'
                    }`}
                  >
                    {asset.stats.drawCalls <= effectivePreset.maxDrawCalls
                      ? 'Within budget'
                      : `Target ≤ ${effectivePreset.maxDrawCalls}`}
                  </p>
                </div>
              </div>
            )}
            </main>

            <aside ref={rightRailRef} className="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
              {asset && runResult && activeCandidate && (
                <div className="ab-wb__card ab-wb__card--amber">
                  <h2 className="ab-wb__card-title ab-wb__card-title--amber"><Download /> Download</h2>

              <button
                type="button"
                onClick={() =>
                  guardAndRunDownload(() => {
                    downloadOptimisedGLB(
                      activeCandidate.glbBytes,
                      asset.fileName,
                      effectivePreset.id,
                    );
                    showToast('Exported optimised GLB file.');
                  })
                }
                className="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg agro-cta tabular-nums"
              >
                <Download className="w-4 h-4" />
                <span>Download GLB · {formatBytes(activeCandidate.stats.fileSizeBytes)}</span>
              </button>

              <button
                type="button"
                disabled={runResult.lods.length === 0}
                onClick={() =>
                  guardAndRunDownload(async () => {
                    await downloadLodPackZip(runResult.lods, asset.fileName, effectivePreset);
                    showToast('Exported LOD0–LOD2 pack ZIP.');
                  })
                }
                className="ab-wb__btn ab-wb__btn--block ab-wb__btn--lg"
              >
                <Layers className="w-4 h-4 text-[var(--ab-ink-2)]" />
                <span>
                  {runResult.lods.length > 0
                    ? `LOD pack (ZIP · ${runResult.lods.length} levels)`
                    : 'LOD pack (enable LODs to export)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadOptimizationReport(asset.stats, runResult, effectivePreset, readiness).then(() =>
                    showToast('Downloaded HTML + JSON report.'),
                  )
                }
                className="ab-wb__btn ab-wb__btn--block ab-wb__btn--lg"
              >
                <FileText className="w-4 h-4 text-[var(--ab-ink-2)]" />
                <span>Report (HTML + JSON)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPresetId(nextTighterPresetId);
                  void handleRunOptimise(nextTighterPresetId);
                }}
                className="ab-wb__btn ab-wb__btn--block ab-wb__btn--lg"
              >
                <span>Try the {TARGET_PRESETS[nextTighterPresetId].name} preset</span>
              </button>

              {effectivePreset.arUsdzNote && (
                <div className="rounded-xl bg-[var(--ab-info-bg)] border border-[var(--ab-info-border)] p-3 text-xs text-[var(--ab-info-ink)] leading-relaxed">
                  <strong>iOS AR note:</strong> GLB loads natively in Android Scene Viewer. For
                  Apple iOS Quick Look, convert this GLB to USDZ with Reality Converter.
                </div>
              )}
                  <div className="space-y-2.5 text-[11px] text-[var(--ab-ink-2)] leading-relaxed">
                <p>
                  {!isUnlimited
                    ? `Downloading uses 1 of your 3 free downloads (${freeRemaining} left). Unlimited with this tool for £4.99, or every tool with Full Access.`
                    : 'Unlimited downloads active on your Asset Bench licence.'}
                </p>

                <button
                  type="button"
                  onClick={() => setBatchOpen(true)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--ab-hi)] hover:opacity-85 transition-opacity"
                >
                  <FolderArchive className="w-3.5 h-3.5" />
                  <span className="underline underline-offset-2">Batch-optimise a whole folder</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span className="text-[var(--ab-ink-muted)] font-normal no-underline">
                    {fullAccess ? 'Unlocked' : 'Full Access'}
                  </span>
                </button>
                  </div>
                </div>
              )}

              {/* Choose a target Panel */}
            <div ref={targetRef} className="ab-wb__card ab-wb__card--amber">
              <h2 className="ab-wb__card-title ab-wb__card-title--amber"><Sparkles /> Choose a target</h2>

              <div className="ab-wb__grid-2">
                {PRESET_ORDER.map((id) => {
                  const p = TARGET_PRESETS[id];
                  const selected = presetId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPresetId(id)}
                      aria-pressed={selected}
                      className={`ab-wb__chip agro-target ${selected ? 'selected' : ''} ${id === 'custom' ? 'agro-target--custom' : ''}`}
                    >
                      <div>
                        {p.name}
                      </div>
                      <div className="ab-wb__chip-sub tabular-nums">
                        {p.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Plain-words preset explanation */}
              <p className="text-xs text-[var(--ab-ink-2)] leading-relaxed">
                {effectivePreset.plainDescription}
              </p>

              {/* Custom budget controls when Custom preset is selected */}
              {presetId === 'custom' && (
                <div className="rounded-xl bg-[var(--ab-surface-subtle)] border border-[var(--ab-border)] p-3.5 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[var(--ab-ink-2)] font-medium">Max size (MB)</span>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={customLimits.maxFileSizeMB}
                        onChange={(e) =>
                          setCustomLimits((c) => ({
                            ...c,
                            maxFileSizeMB: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] text-[var(--ab-ink)] font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[var(--ab-ink-2)] font-medium">Max triangles</span>
                      <input
                        type="number"
                        min={1000}
                        step={5000}
                        max={1000000}
                        value={customLimits.maxTriangles}
                        onChange={(e) =>
                          setCustomLimits((c) => ({
                            ...c,
                            maxTriangles: Math.max(1000, Number(e.target.value) || 10000),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] text-[var(--ab-ink)] font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[var(--ab-ink-2)] font-medium">Max texture</span>
                      <select
                        value={customLimits.maxTextureSize}
                        onChange={(e) =>
                          setCustomLimits((c) => ({
                            ...c,
                            maxTextureSize: Number(e.target.value),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] text-[var(--ab-ink)] font-mono"
                      >
                        <option value={512}>512 px</option>
                        <option value={1024}>1024 px (1K)</option>
                        <option value={2048}>2048 px (2K)</option>
                        <option value={4096}>4096 px (4K)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[var(--ab-ink-2)] font-medium">Min quality</span>
                      <input
                        type="number"
                        min={75}
                        max={99}
                        value={customLimits.minQualityScore}
                        onChange={(e) =>
                          setCustomLimits((c) => ({
                            ...c,
                            minQualityScore: Math.min(99, Math.max(75, Number(e.target.value) || 92)),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] text-[var(--ab-ink)] font-mono tabular-nums"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Checkboxes */}
              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2.5 text-xs text-[var(--ab-ink)] cursor-pointer min-h-[40px] sm:min-h-[30px]">
                  <input
                    type="checkbox"
                    checked={keepRigAndAnim}
                    onChange={(e) => setKeepRigAndAnim(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--ab-accent)] shrink-0"
                  />
                  <span>Keep rig and animations</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-[var(--ab-ink)] cursor-pointer min-h-[40px] sm:min-h-[30px]">
                  <input
                    type="checkbox"
                    checked={generateLods}
                    onChange={(e) => setGenerateLods(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--ab-accent)] shrink-0"
                  />
                  <span>Generate LODs (LOD0–LOD2)</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-[var(--ab-ink)] cursor-pointer min-h-[40px] sm:min-h-[30px]">
                  <input
                    type="checkbox"
                    checked={aiTextureCheck}
                    onChange={(e) => setAiTextureCheck(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--ab-accent)] shrink-0"
                  />
                  <span>AI texture check (sends 256 px thumbnails)</span>
                </label>
              </div>

              {/* Primary ONE-BUTTON CTA */}
              <button
                type="button"
                disabled={!asset || isOptimising || loadingAsset}
                onClick={() => handleRunOptimise()}
                className="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg agro-cta"
              >
                {isOptimising ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Optimising…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{effectivePreset.ctaLabel}</span>
                  </>
                )}
              </button>
              {isOptimising && (
                <div className="ab-wb__progress">
                  <div className="ab-wb__progress-track">
                    <div className="ab-wb__progress-fill" style={{ width: `${progressInfo?.progressPct ?? 12}%` }} />
                  </div>
                  <div className="ab-wb__progress-label">
                    <span>{progressInfo?.activeLabel ?? 'Starting'}</span>
                    <span>{Math.round(progressInfo?.progressPct ?? 12)}%</span>
                  </div>
                </div>
              )}
            </div>

              {/* AI Explains Card */}
            <div className="ab-wb__card ab-wb__card--emerald">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ab-ok-ink)]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {aiAdvice?.source === 'gemini'
                      ? 'AI explains · Workers AI'
                      : 'AI explains · Local rule-based'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOfflineAiMode((v) => !v)}
                  className="text-[11px] font-medium text-[var(--ab-ok-ink)] opacity-85 hover:opacity-100 underline underline-offset-2 whitespace-nowrap"
                  title="Toggle offline-from-AI mode to verify deterministic local parity"
                >
                  {offlineAiMode ? 'Offline on' : 'Try offline'}
                </button>
              </div>

              {aiLoading ? (
                <div className="space-y-2 py-1">
                  <div className="h-3 w-full rounded bg-[var(--ab-ok-border)] opacity-50" />
                  <div className="h-3 w-5/6 rounded bg-[var(--ab-ok-border)] opacity-50" />
                  <div className="h-3 w-2/3 rounded bg-[var(--ab-ok-border)] opacity-50" />
                </div>
              ) : (
                <p className="text-xs sm:text-[13px] text-[var(--ab-ok-body)] leading-relaxed">
                  {aiAdvice?.summary ??
                    'Drop a 3D model to inspect geometry, texture memory, and animation budgets.'}
                </p>
              )}

              {aiAdvice?.fallbackReason && aiAdvice.source === 'rule-based' && (
                <p className="text-[11px] text-[var(--ab-ok-ink)] opacity-80">
                  Local planner active ({aiAdvice.fallbackReason}) — file optimisation remains 100% local and identical.
                </p>
              )}

              {aiTextureCheck && aiAdvice?.textureLabels && aiAdvice.textureLabels.length > 0 && (
                <div className="pt-2 border-t border-[var(--ab-ok-border)] space-y-1">
                  <p className="text-[11px] font-semibold text-[var(--ab-ok-ink)]">
                    Texture map classification:
                  </p>
                  <div className="grid grid-cols-1 gap-1 text-[11px] text-[var(--ab-ok-body)] font-mono">
                    {aiAdvice.textureLabels.slice(0, 4).map((t) => (
                      <div key={t.id} className="flex items-center justify-between">
                        <span className="truncate">#{t.id}</span>
                        <span>
                          {t.label} → {t.compression}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

              {/* Stage 2: 1-Click Simple Physics with Engine Tickboxes (always ready on the optimiser) */}
            {asset && (
              <div className="ab-wb__card ">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ab-hi)]">
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>Add Simple Physics</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wide px-2 py-0.5 rounded bg-[var(--ab-surface-subtle)] border border-[var(--ab-border)] text-[var(--ab-ink-2)]">
                    {rigInfo?.isRigged ? 'Ragdoll + Bones' : 'Colliders'}
                  </span>
                </div>
                <p className="text-xs text-[var(--ab-ink-2)] leading-relaxed">
                  Tick your target game engine(s) to push this {runResult ? 'optimised ' : ''}{rigInfo?.isRigged ? 'rigged character' : '3D model'} straight through Simple Physics in one click.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {PHYSICS_ENGINE_OPTIONS.map((eng) => {
                    const checked = physicsEngines.includes(eng.id);
                    return (
                      <label
                        key={eng.id}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors min-h-[38px] ${
                          checked
                            ? 'bg-[var(--ab-accent-soft)] border-[var(--ab-accent-border)] text-[var(--ab-ink)]'
                            : 'bg-[var(--ab-surface-subtle)] border-[var(--ab-border)] text-[var(--ab-ink-2)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePhysicsEngine(eng.id)}
                          className="w-3.5 h-3.5 rounded accent-[var(--ab-accent)] shrink-0"
                        />
                        <span className="truncate">{eng.label}</span>
                      </label>
                    );
                  })}
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--ab-ink)] cursor-pointer min-h-[30px]">
                  <input
                    type="checkbox"
                    checked={autoFitPhysics}
                    onChange={(e) => setAutoFitPhysics(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[var(--ab-accent)] shrink-0"
                  />
                  <span>Auto-fit {rigInfo?.isRigged ? 'bone colliders & ragdoll' : 'convex/compound colliders'}</span>
                </label>
                <button
                  type="button"
                  disabled={isOptimising || loadingAsset}
                  onClick={() => handleChainToTool('small-physics-engine', { withPhysics: true })}
                  className="ab-wb__btn ab-wb__btn--amber-outline ab-wb__btn--block ab-wb__btn--lg"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{runResult ? 'Send optimised GLB to Simple Physics' : 'Open in Simple Physics'}</span>
                </button>
              </div>
            )}
            </aside>
          </div>

          {/* MIDDLE SECTION: Live Auto-Optimise Loop Progress & Step Timeline */}
        {(progressInfo || runResult) && (
          <section ref={stepsRef} className="agro-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--ab-ink)]">
                  {isOptimising
                    ? `Optimising — step ${progressInfo?.currentStepIndex ?? 1} of ${progressInfo?.totalSteps ?? 1}`
                    : runResult?.status === 'met'
                      ? `Optimised for ${effectivePreset.name} in ${((runResult.durationMs || 0) / 1000).toFixed(1)}s`
                      : runResult?.status === 'cancelled'
                        ? 'Optimisation cancelled'
                        : "Couldn't hit every limit — closest high-quality result"}
                </h2>
                {runResult && !isOptimising && (
                  <p className="text-xs text-[var(--ab-ink-2)] mt-0.5">{runResult.reason}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isOptimising ? (
                  <>
                    <span className="text-xs text-[var(--ab-ink-muted)] hidden sm:inline">
                      Processing locally in browser
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelRun}
                      className="px-3.5 py-2 min-h-[34px] rounded-lg border border-[var(--ab-border-strong)] bg-[var(--ab-surface-subtle)] hover:bg-[var(--ab-surface-hover)] text-xs font-semibold text-[var(--ab-ink)]"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    {runResult && activeHistoryIndex !== null && activeHistoryIndex > 0 && (
                      <button
                        type="button"
                        onClick={handleUndoLastStep}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-[var(--ab-border-strong)] bg-[var(--ab-surface-subtle)] hover:bg-[var(--ab-surface-hover)] text-xs font-medium text-[var(--ab-ink)]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Undo last step</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRunOptimise()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-[var(--ab-accent-soft)] hover:bg-[var(--ab-accent-soft-hover)] border border-[var(--ab-accent-border)] text-xs font-semibold text-[var(--ab-hi)]"
                    >
                      <span>Re-run</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Step Timeline Rows */}
            <div className="space-y-2">
              {(runResult?.steps ?? progressInfo?.steps ?? []).map((step) => {
                const isLocked = lockedOffSteps.has(step.kind);
                const rowStyle =
                  step.status === 'rolled-back'
                    ? 'bg-[var(--ab-warn-bg)] border-[var(--ab-warn-border)] text-[var(--ab-warn-ink)]'
                    : step.status === 'running'
                      ? 'bg-[var(--ab-accent-soft)] border-[var(--ab-accent-border)] text-[var(--ab-ink)]'
                      : step.status === 'locked-off' || step.status === 'skipped'
                        ? 'bg-[var(--ab-surface-subtle)] border-[var(--ab-divider)] text-[var(--ab-ink-muted)]'
                        : 'bg-[var(--ab-surface-subtle)] border-[var(--ab-border)] text-[var(--ab-ink)]';

                return (
                  <div
                    key={step.id}
                    className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs ${rowStyle}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {step.status === 'applied' && (
                        <Check className="w-4 h-4 text-[var(--ab-ok-ink)] shrink-0" />
                      )}
                      {step.status === 'rolled-back' && (
                        <RotateCcw className="w-4 h-4 text-[var(--ab-warn-ink)] shrink-0" />
                      )}
                      {step.status === 'running' && (
                        <Loader2 className="w-4 h-4 text-[var(--ab-hi)] animate-spin shrink-0" />
                      )}
                      {(step.status === 'queued' || step.status === 'skipped') && (
                        <Circle className="w-3.5 h-3.5 text-[var(--ab-ink-muted)] shrink-0" />
                      )}
                      {step.status === 'locked-off' && (
                        <Lock className="w-3.5 h-3.5 text-[var(--ab-ink-muted)] shrink-0" />
                      )}
                      <span className="font-medium break-words whitespace-normal">{step.label}</span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 ml-auto font-mono tabular-nums">
                      {step.status === 'applied' && (
                        <>
                          <span className="text-[var(--ab-ok-ink)] font-semibold">
                            {step.deltaBytes < 0
                              ? `-${formatBytes(Math.abs(step.deltaBytes))}`
                              : step.deltaBytes > 0
                                ? `+${formatBytes(step.deltaBytes)}`
                                : 'Lossless'}
                          </span>
                          {step.qualityScore !== null && (
                            <span className="text-[var(--ab-ink-2)]">Quality {step.qualityScore}</span>
                          )}
                        </>
                      )}
                      {step.status === 'rolled-back' && (
                        <span className="font-sans font-semibold text-[var(--ab-warn-ink)]">
                          {step.reason ?? 'Rolled back'}
                        </span>
                      )}
                      {step.status === 'running' && (
                        <span className="font-sans font-semibold text-[var(--ab-hi)]">working…</span>
                      )}
                      {step.status === 'queued' && (
                        <span className="font-sans text-[var(--ab-ink-muted)]">queued</span>
                      )}
                      {step.status === 'skipped' && (
                        <span className="font-sans text-[var(--ab-ink-muted)]">
                          {step.reason ?? 'skipped'}
                        </span>
                      )}

                      {step.canLockOff && !isOptimising && (
                        <button
                          type="button"
                          onClick={() => handleToggleLockStep(step.kind)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-sans text-[11px] transition-colors ${
                            isLocked
                              ? 'bg-[var(--ab-err-bg)] border-[var(--ab-err-border)] text-[var(--ab-err-ink)]'
                              : 'bg-[var(--ab-surface)] border-[var(--ab-border)] text-[var(--ab-ink-2)] hover:text-[var(--ab-ink)]'
                          }`}
                          title={isLocked ? 'Enable this step on next run' : 'Lock this step off'}
                        >
                          {isLocked ? (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>Off</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>Lock off</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

          {asset && runResult && activeCandidate && (
            <section className="agro-panel space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--ab-ink)]">
                  {activeCandidate.meetsAllTargets
                    ? `Result: fits the ${effectivePreset.name} target`
                    : `Closest result for ${effectivePreset.name}`}
                </h2>
                <span className="text-xs font-bold font-mono tabular-nums text-[var(--ab-ok-ink)] bg-[var(--ab-ok-bg)] border border-[var(--ab-ok-border)] px-2.5 py-1">
                  Quality score {activeCandidate.quality.score} / 100
                </span>
              </div>
              {/* Metrics Comparison Table */}
              <div className="overflow-x-auto -mx-2 px-2 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[420px] text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--ab-border)] text-[var(--ab-ink-2)]">
                      <th className="py-2.5 pr-3 font-medium">Measure</th>
                      <th className="py-2.5 px-3 font-medium">Before</th>
                      <th className="py-2.5 px-3 font-medium">After</th>
                      <th className="py-2.5 px-3 font-medium">Target</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ab-divider)] tabular-nums">
                    {[
                      {
                        label: 'File size',
                        before: formatBytes(asset.stats.fileSizeBytes),
                        after: formatBytes(activeCandidate.stats.fileSizeBytes),
                        target: `≤ ${effectivePreset.maxFileSizeMB} MB`,
                        pass:
                          activeCandidate.stats.fileSizeBytes <=
                          effectivePreset.maxFileSizeMB * 1024 * 1024,
                      },
                      {
                        label: 'Triangles',
                        before: formatCompactNumber(asset.stats.triangles),
                        after: formatCompactNumber(activeCandidate.stats.triangles),
                        target: `≤ ${formatCompactNumber(effectivePreset.maxTriangles)}`,
                        pass: activeCandidate.stats.triangles <= effectivePreset.maxTriangles,
                      },
                      {
                        label: 'Textures',
                        before:
                          asset.stats.textureCount > 0
                            ? `${asset.stats.textureCount} (${asset.stats.largestTextureDim}px)`
                            : '0',
                        after:
                          activeCandidate.stats.textureCount > 0
                            ? `${activeCandidate.stats.textureCount} (${activeCandidate.stats.largestTextureDim}px)`
                            : '0',
                        target: `≤ ${effectivePreset.maxTextureSize}px`,
                        pass:
                          activeCandidate.stats.textureCount === 0 ||
                          activeCandidate.stats.largestTextureDim <= effectivePreset.maxTextureSize,
                      },
                      {
                        label: 'Texture memory',
                        before: formatBytes(asset.stats.textureMemoryBytes),
                        after: formatBytes(activeCandidate.stats.textureMemoryBytes),
                        target: `${effectivePreset.maxTextureSize >= 2048 ? '2K' : '1K'} max`,
                        pass:
                          activeCandidate.stats.textureCount === 0 ||
                          activeCandidate.stats.largestTextureDim <= effectivePreset.maxTextureSize,
                      },
                      {
                        label: 'Draw calls',
                        before: String(asset.stats.drawCalls),
                        after: String(activeCandidate.stats.drawCalls),
                        target: `≤ ${effectivePreset.maxDrawCalls}`,
                        pass: activeCandidate.stats.drawCalls <= effectivePreset.maxDrawCalls,
                      },
                      {
                        label: 'Animations',
                        before: `${asset.stats.animations} clips`,
                        after: `${activeCandidate.stats.animations} clips`,
                        target: keepRigAndAnim ? 'Keep' : 'Strip',
                        pass: activeCandidate.quality.animationsIntact,
                      },
                    ].map((row) => (
                      <tr key={row.label}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--ab-ink)]">{row.label}</td>
                        <td className="py-2.5 px-3 font-mono text-[var(--ab-ink-2)]">{row.before}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[var(--ab-ink)]">
                          {row.after}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[var(--ab-ink-2)]">{row.target}</td>
                        <td className="py-2.5 pl-3 text-right">
                          {row.pass ? (
                            <span className="inline-flex items-center justify-end gap-1 text-[var(--ab-ok-ink)] font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Pass</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-end gap-1 text-[var(--ab-err-ink)] font-semibold">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Over</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Structural Integrity Summary Line */}
              <div className="pt-2 border-t border-[var(--ab-divider)] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ab-ink-2)] tabular-nums">
                <span>
                  Bounds drift: <strong className="text-[var(--ab-ink)]">{activeCandidate.quality.boundingBoxDriftPct}%</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  UV bounds: <strong className="text-[var(--ab-ok-ink)]">{activeCandidate.quality.uvsIntact ? 'Valid' : 'Warning'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Skin weights: <strong className="text-[var(--ab-ok-ink)]">{activeCandidate.quality.skinWeightsIntact ? 'Valid' : 'Warning'}</strong>
                </span>
              </div>
            </section>
          )}
        </section>
      </div>

      {/* Standalone Footer (hidden when embedded in Asset Bench) */}
      {!IS_EMBEDDED && (
        <footer className="mt-12 border-t border-[var(--ab-border)] bg-[var(--ab-surface)]">
          <div className="px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ab-ink-2)]">
            <span>Asset Bench · AI Game-Ready Optimiser · Category: 3D</span>
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => setInfoModal('privacy')}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4"
              >
                Privacy & AI Processors
              </button>
              <button
                type="button"
                onClick={() => setInfoModal('tools')}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4"
              >
                3D Tool Registry
              </button>
              <button
                type="button"
                onClick={() => setInfoModal('tests')}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4"
              >
                Pipeline Unit Tests
              </button>
              <button
                type="button"
                onClick={openPricingOrPaywall}
                className="hover:text-[var(--ab-ink)] hover:underline underline-offset-4"
              >
                Pricing
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Toast confirmation */}
      {toastMessage && (
        <div
          role="status"
          className="agro-toast fixed bottom-5 right-5 z-50 rounded-xl bg-[var(--ab-toast-bg)] text-[var(--ab-toast-ink)] px-4 py-2.5 text-xs font-medium shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      <PricingModal
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        gate={gate}
        onUpgrade={handleUpgrade}
      />

      <BatchModal
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        preset={effectivePreset}
        isFullAccess={fullAccess}
        onRequestUpgrade={() => {
          setBatchOpen(false);
          openPricingOrPaywall();
        }}
      />

      <InfoModal mode={infoModal} onClose={() => setInfoModal(null)} />
    </div>
  );
}
