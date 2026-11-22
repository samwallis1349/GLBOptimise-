import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { BottomDock } from './components/BottomDock';
import { TopBar } from './components/TopBar';
import { TutorialOverlay } from './components/TutorialOverlay';
import { Viewport3D, type ViewportHandle } from './components/Viewport3D';
import {
  analyzeRigHierarchy,
  computeAutoFitScale,
  computeRigGripTransform,
  countGeometryStats,
  getGripPresetTransform,
  prepareItemForSocket,
} from './three/boneUtils';
import {
  downloadArrayBufferAsGLB,
  downloadBakedZipBundle,
  parseGLBBuffer,
  parseGLBFile,
} from './three/gltfPipeline';
import { createProceduralItem, createRiggedCharacter } from './three/proceduralModels';
import type {
  AnimationClipInfo,
  BoneInfo,
  CharacterPresetId,
  CharacterStats,
  DockTab,
  GizmoMode,
  GizmoSpace,
  GripPresetId,
  ItemPresetId,
  LightingPreset,
  SocketItemEntry,
  SocketTransform,
  VerificationReport,
} from './types/baker';

// 20 Nov (user: "make this rune good the default character"): the Vault's Runestone Guardian, served by the site.
// Loaded at start and from the Files tab; if it can't be fetched (offline, or opened outside the site) the built-in
// Sentinel Knight is used instead.
const RUNESTONE_URL = '/vault/models/runestone-guardian-classic.glb'; // 21 Nov: the Vault listing moved to the re-rigged model; Weapon Bake keeps the rig its grip is tuned to
const RUNESTONE_NAME = 'Runestone Guardian';
const TUTORIAL_KEY = 'palmbake.tutorial.v1';

interface NoticeState {
  message: string;
  tone: 'info' | 'error' | 'success';
}

export default function App() {
  const viewportRef = useRef<ViewportHandle | null>(null);

  // Navigation & Dock State
  const [dockOpen, setDockOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<DockTab>('files');
  const [notice, setNotice] = useState<NoticeState | null>(null);

  // Character State
  const [characterPreset, setCharacterPreset] = useState<CharacterPresetId | 'upload'>('runestone');
  const [characterStats, setCharacterStats] = useState<CharacterStats>({
    name: RUNESTONE_NAME,
    source: 'preset',
    meshCount: 1,
    skinnedMeshCount: 1,
    boneCount: 21,
    triangleCount: 0,
    height: 1.8,
  });
  const [bones, setBones] = useState<BoneInfo[]>([]);
  const [targetBoneUuid, setTargetBoneUuid] = useState<string>('');
  const [socketName, setSocketName] = useState<string>('Socket_RightPalm');

  // Keep live reference to loaded THREE.Object3D bones by uuid for scale math
  const boneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());

  // Attached Right Palm Items
  const [items, setItems] = useState<SocketItemEntry[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  // Gizmo & Visual Inspection State
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<GizmoSpace>('local');
  const [showGizmo, setShowGizmo] = useState<boolean>(true);
  const [showSkeleton, setShowSkeleton] = useState<boolean>(false);
  const [showPalmAxes, setShowPalmAxes] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [doubleSided, setDoubleSided] = useState<boolean>(false);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [exposure, setExposure] = useState<number>(1.08);
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('studio');

  // Animation Playback State
  const [clips, setClips] = useState<AnimationClipInfo[]>([]);
  const [activeClipIndex, setActiveClipIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [animTime, setAnimTime] = useState<number>(0);
  const [animDuration, setAnimDuration] = useState<number>(3);

  // Export, Temp Bake & Verification State
  const [exportFilename, setExportFilename] = useState<string>('Runestone_Guardian_baked.glb');
  // First-visit tutorial (TutorialOverlay): shown once, reopened from the ? in the top bar.
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => {
    try { return !window.localStorage.getItem(TUTORIAL_KEY); } catch { return false; }
  });
  const closeTutorial = useCallback(() => {
    setTutorialOpen(false);
    try { window.localStorage.setItem(TUTORIAL_KEY, '1'); } catch { /* private mode */ }
  }, []);
  const [includeAnimations, setIncludeAnimations] = useState<boolean>(true);
  const [resetToBindPose, setResetToBindPose] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isTempBaked, setIsTempBaked] = useState<boolean>(false);
  const [isTempBaking, setIsTempBaking] = useState<boolean>(false);
  const [verificationReport, setVerificationReport] = useState<VerificationReport | null>(null);
  const [lastBakedBuffer, setLastBakedBuffer] = useState<ArrayBuffer | null>(null);

  const showNotice = useCallback((message: string, tone: NoticeState['tone'] = 'info') => {
    setNotice({ message, tone });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const applyCharacterScene = useCallback(
    (
      sceneRoot: THREE.Object3D,
      animations: THREE.AnimationClip[],
      displayName: string,
      source: 'preset' | 'upload',
      presetId?: CharacterPresetId,
    ): string => {
      const vp = viewportRef.current;
      if (!vp) return '';

      const { bones: analyzedBones, bestBone } = analyzeRigHierarchy(sceneRoot);

      const map = new Map<string, THREE.Object3D>();
      sceneRoot.traverse((obj) => {
        map.set(obj.uuid, obj);
      });
      boneMapRef.current = map;

      vp.setCharacter(sceneRoot, animations);

      const stats = countGeometryStats(sceneRoot);
      const box = new THREE.Box3().setFromObject(sceneRoot);
      const height = box.isEmpty() ? 1.8 : Math.max(box.getSize(new THREE.Vector3()).y, 0.1);

      setCharacterPreset(presetId ?? 'upload');
      setCharacterStats({
        name: displayName,
        source,
        meshCount: stats.meshCount,
        skinnedMeshCount: stats.skinnedMeshCount,
        boneCount: stats.boneCount,
        triangleCount: stats.triangleCount,
        height,
      });

      setBones(analyzedBones);

      const chosenBoneUuid = bestBone?.uuid ?? analyzedBones[0]?.uuid ?? '';
      setTargetBoneUuid(chosenBoneUuid);
      vp.setTargetBone(chosenBoneUuid, socketName);

      const clipInfos: AnimationClipInfo[] = animations.map((clip, index) => ({
        index,
        name: clip.name || `Clip_${index + 1}`,
        duration: clip.duration || 0,
      }));
      setClips(clipInfos);
      setActiveClipIndex(clipInfos.length > 0 ? 0 : -1);
      setIsPlaying(clipInfos.length > 0);
      setAnimTime(0);
      setAnimDuration(clipInfos[0]?.duration ?? 0);

      const cleanBase = displayName.replace(/\.(glb|gltf)$/i, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
      setExportFilename(`${cleanBase}_baked.glb`);
      setVerificationReport(null);
      setLastBakedBuffer(null);
      setIsTempBaked(false);

      // Re-attach existing items to the newly bound Right Palm bone
      setItems((prev) => {
        vp.syncItems(prev, prev[0]?.id ?? null);
        return prev;
      });
      return chosenBoneUuid;
    },
    [socketName],
  );

  // Sync socket target bone whenever targetBoneUuid or socketName changes
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !targetBoneUuid || isTempBaked) return;
    vp.setTargetBone(targetBoneUuid, socketName);
    vp.syncItems(items, activeItemId);
  }, [targetBoneUuid, socketName, isTempBaked]);

  // Sync attached items & active selection into Viewport3D
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || isTempBaked) return;
    vp.syncItems(items, activeItemId);
  }, [items, activeItemId, isTempBaked]);

  /** The Runestone Guardian from the site; the built-in Sentinel Knight if it can't be loaded. */
  const loadRunestone = useCallback(async (): Promise<{ ok: boolean; boneUuid: string }> => {
    try {
      const res = await fetch(RUNESTONE_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const gltf = await parseGLBBuffer(await res.arrayBuffer());
      return { ok: true, boneUuid: applyCharacterScene(gltf.scene, gltf.animations, RUNESTONE_NAME, 'preset', 'runestone') };
    } catch {
      const { scene, animations } = createRiggedCharacter('sentinel');
      return { ok: false, boneUuid: applyCharacterScene(scene, animations, 'Sentinel_Knight_Rig', 'preset', 'sentinel') };
    }
  }, [applyCharacterScene]);

  // Initial Boot: the Runestone Guardian + a Longsword in the right palm
  useEffect(() => {
    void (async () => {
    const { boneUuid } = await loadRunestone();

    const sword = createProceduralItem('longsword');
    const maxAniso = viewportRef.current?.getMaxAnisotropy() ?? 4;
    const prep = prepareItemForSocket(sword, maxAniso);
    const initialEntry: SocketItemEntry = {
      id: `item-${Date.now()}`,
      name: 'Longsword',
      source: 'preset',
      presetId: 'longsword',
      object3D: sword,
      visible: true,
      // In the closed fist, worked out from this rig's hand bones; the old fixed grip if it has none.
      transform: computeRigGripTransform(boneMapRef.current.get(boneUuid) ?? null) ?? {
        position: [0, 0.01, 0.03],
        rotationDeg: [85, 0, 0],
        scale: [1, 1, 1],
        uniformScale: true,
      },
      meshCount: prep.meshCount,
      triangleCount: prep.triangleCount,
    };

    setItems([initialEntry]);
    setActiveItemId(initialEntry.id);
    })();
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'h') {
        setDockOpen((v) => !v);
      } else if (k === 'w') {
        setGizmoMode('translate');
      } else if (k === 'e') {
        setGizmoMode('rotate');
      } else if (k === 'r') {
        setGizmoMode('scale');
      } else if (k === 'f') {
        viewportRef.current?.focusOnPalm();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((v) => !v);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectCharacterPreset = useCallback(
    (preset: CharacterPresetId) => {
      if (preset === 'runestone') {
        void loadRunestone().then((ok) => showNotice(ok ? `Loaded ${RUNESTONE_NAME}.` : `Couldn't load ${RUNESTONE_NAME}; using the Sentinel Knight.`, ok ? 'success' : 'error'));
        return;
      }
      const { scene, animations } = createRiggedCharacter(preset);
      const label = preset === 'sentinel' ? 'Sentinel_Knight_Rig' : 'Vanguard_Scout_Rig';
      applyCharacterScene(scene, animations, label, 'preset', preset);
      showNotice(`Loaded ${label} and auto-bound RightPalm socket.`, 'success');
    },
    [applyCharacterScene, loadRunestone, showNotice],
  );

  const handleUploadCharacterFile = useCallback(
    async (file: File) => {
      try {
        const gltf = await parseGLBFile(file);
        applyCharacterScene(gltf.scene, gltf.animations, file.name, 'upload');
        showNotice(`Loaded character "${file.name}" into viewport.`, 'success');
      } catch (err) {
        showNotice(
          `Failed to load character GLB: ${err instanceof Error ? err.message : 'Invalid file'}`,
          'error',
        );
      }
    },
    [applyCharacterScene, showNotice],
  );

  const attachObjectAsSocketItem = useCallback(
    (
      obj: THREE.Object3D,
      name: string,
      source: 'preset' | 'upload',
      presetId?: ItemPresetId,
    ) => {
      const maxAniso = viewportRef.current?.getMaxAnisotropy() ?? 4;
      const prep = prepareItemForSocket(obj, maxAniso);
      const targetBone = boneMapRef.current.get(targetBoneUuid) ?? null;

      const fitScale =
        source === 'upload'
          ? computeAutoFitScale(prep.maxDim, characterStats.height, targetBone)
          : 1;

      const defaultGrip: GripPresetId =
        presetId === 'longsword'
          ? 'sword-grip'
          : presetId === 'staff'
            ? 'staff-grip'
            : presetId === 'buckler'
              ? 'shield-mount'
              : presetId === 'torch'
                ? 'tool-grip'
                : 'palm-center';

      // Held props (blades, staffs, torches, your own GLBs) go in the fist using this rig's hand bones when it has them.
      const heldInFist = defaultGrip === 'sword-grip' || defaultGrip === 'staff-grip' || defaultGrip === 'tool-grip' || source === 'upload';
      const transform = (heldInFist && computeRigGripTransform(targetBone, fitScale)) || getGripPresetTransform(defaultGrip, fitScale);

      const entry: SocketItemEntry = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        source,
        presetId,
        object3D: obj,
        visible: true,
        transform,
        meshCount: prep.meshCount,
        triangleCount: prep.triangleCount,
      };

      setItems((prev) => [...prev, entry]);
      setActiveItemId(entry.id);
    },
    [characterStats.height, targetBoneUuid],
  );

  const handleAddItemPreset = useCallback(
    (preset: ItemPresetId) => {
      const obj = createProceduralItem(preset);
      const labels: Record<ItemPresetId, string> = {
        longsword: 'Longsword',
        staff: 'Arcane Staff',
        torch: 'Plasma Torch',
        lantern: 'Iron Lantern',
        buckler: 'Aegis Buckler',
      };
      attachObjectAsSocketItem(obj, labels[preset], 'preset', preset);
      showNotice(`Attached ${labels[preset]} to ${socketName}.`, 'success');
    },
    [attachObjectAsSocketItem, showNotice, socketName],
  );

  const handleUploadItemFile = useCallback(
    async (file: File) => {
      try {
        const gltf = await parseGLBFile(file);
        const cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
        gltf.scene.name = cleanName || 'Attached_Item';
        attachObjectAsSocketItem(gltf.scene, file.name, 'upload');
        showNotice(`Attached "${file.name}" to ${socketName}.`, 'success');
      } catch (err) {
        showNotice(
          `Failed to load item GLB: ${err instanceof Error ? err.message : 'Invalid file'}`,
          'error',
        );
      }
    },
    [attachObjectAsSocketItem, showNotice, socketName],
  );

  const handleDropFiles = useCallback(
    async (fileList: FileList) => {
      for (const file of Array.from(fileList)) {
        if (!/\.(glb|gltf)$/i.test(file.name)) {
          showNotice(`Skipped "${file.name}" — please drop .glb or .gltf files.`, 'error');
          continue;
        }
        try {
          const gltf = await parseGLBFile(file);
          const stats = countGeometryStats(gltf.scene);
          const looksLikeRiggedCharacter =
            stats.skinnedMeshCount > 0 || stats.boneCount >= 5 || gltf.animations.length > 0;

          if (looksLikeRiggedCharacter) {
            applyCharacterScene(gltf.scene, gltf.animations, file.name, 'upload');
            showNotice(`Detected rigged character in "${file.name}". Loaded as character.`, 'success');
          } else {
            const cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
            gltf.scene.name = cleanName || 'Attached_Item';
            attachObjectAsSocketItem(gltf.scene, file.name, 'upload');
            showNotice(`Detected prop/item in "${file.name}". Attached to ${socketName}.`, 'success');
          }
        } catch (err) {
          showNotice(
            `Error parsing "${file.name}": ${err instanceof Error ? err.message : 'Invalid GLB'}`,
            'error',
          );
        }
      }
    },
    [applyCharacterScene, attachObjectAsSocketItem, showNotice, socketName],
  );

  const handleAutoDetectRightPalm = useCallback(() => {
    const best = [...bones].sort((a, b) => b.matchScore - a.matchScore)[0];
    if (best) {
      setTargetBoneUuid(best.uuid);
      showNotice(`Bound socket to "${best.name}".`, 'success');
    }
  }, [bones, showNotice]);

  const handleItemTransformFromGizmo = useCallback(
    (itemId: string, transform: SocketTransform) => {
      setItems((prev) =>
        prev.map((item) => (item.id === itemId ? { ...item, transform } : item)),
      );
    },
    [],
  );

  const handleUpdateActiveTransform = useCallback(
    (transform: SocketTransform) => {
      if (!activeItemId) return;
      setItems((prev) =>
        prev.map((item) => (item.id === activeItemId ? { ...item, transform } : item)),
      );
    },
    [activeItemId],
  );

  const handleApplyGripPreset = useCallback(
    (preset: GripPresetId) => {
      const current = items.find((i) => i.id === activeItemId);
      if (!current) return;
      const held = preset === 'sword-grip' || preset === 'staff-grip' || preset === 'tool-grip';
      const next =
        (held && computeRigGripTransform(boneMapRef.current.get(targetBoneUuid) ?? null, current.transform.scale[0])) ||
        getGripPresetTransform(preset, current.transform.scale[0]);
      handleUpdateActiveTransform(next);
    },
    [activeItemId, handleUpdateActiveTransform, items, targetBoneUuid],
  );

  const handleAutoFitActiveItem = useCallback(() => {
    const current = items.find((i) => i.id === activeItemId);
    if (!current) return;
    // Measure unscaled geometry bounds
    const savedScale = current.object3D.scale.clone();
    current.object3D.scale.set(1, 1, 1);
    current.object3D.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(current.object3D);
    current.object3D.scale.copy(savedScale);
    const size = box.isEmpty() ? new THREE.Vector3(0.2, 0.2, 0.2) : box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetBone = boneMapRef.current.get(targetBoneUuid) ?? null;
    const fitScale = computeAutoFitScale(maxDim, characterStats.height, targetBone);

    handleUpdateActiveTransform({
      ...current.transform,
      scale: [fitScale, fitScale, fitScale],
      uniformScale: true,
    });
  }, [activeItemId, characterStats.height, handleUpdateActiveTransform, items, targetBoneUuid]);

  const runBake = useCallback(
    async (mode: 'verify' | 'glb' | 'zip') => {
      const vp = viewportRef.current;
      if (!vp) return;
      setIsExporting(true);
      try {
        const cleanSocket = socketName.trim() || 'Socket_RightPalm';
        const { buffer, report } = await vp.exportBakedGLB({
          includeAnimations,
          resetToBindPose,
          socketName: cleanSocket,
          attachedItemCount: items.filter((i) => i.visible).length,
        });

        setLastBakedBuffer(buffer);
        setVerificationReport(report);

        if (mode === 'glb') {
          downloadArrayBufferAsGLB(buffer, exportFilename);
          showNotice(
            `Baked & exported "${exportFilename}" (${(buffer.byteLength / 1024).toFixed(1)} KB).`,
            'success',
          );
        } else if (mode === 'zip') {
          const boundBoneName =
            bones.find((b) => b.uuid === targetBoneUuid)?.name ?? 'RightPalm';
          const zipName = downloadBakedZipBundle(buffer, exportFilename, {
            characterName: characterStats.name,
            targetBoneName: boundBoneName,
            socketName: cleanSocket,
            exportedGlbFile: exportFilename,
            items: items.map((item) => ({
              name: item.name,
              source: item.source,
              visible: item.visible,
              transform: item.transform,
            })),
            verification: report,
          });
          showNotice(
            `Exported ZIP bundle "${zipName}" with baked GLB and socket manifest.`,
            'success',
          );
        } else {
          setDockOpen(true);
          setActiveTab('export');
          showNotice(
            report.valid
              ? `Verified baked GLB (${(buffer.byteLength / 1024).toFixed(1)} KB, socket node intact).`
              : 'Verification flagged an issue with the baked GLB.',
            report.valid ? 'success' : 'error',
          );
        }
      } catch (err) {
        showNotice(
          `Bake failed: ${err instanceof Error ? err.message : 'Unknown export error'}`,
          'error',
        );
      } finally {
        setIsExporting(false);
      }
    },
    [
      bones,
      characterStats.name,
      exportFilename,
      includeAnimations,
      items,
      resetToBindPose,
      showNotice,
      socketName,
      targetBoneUuid,
    ],
  );

  const handleExitTempBakePreview = useCallback(
    (silent = false) => {
      const vp = viewportRef.current;
      if (!vp) return;
      vp.exitTempBakePreview();
      setIsTempBaked(false);
      // Restore gizmo & items immediately
      window.requestAnimationFrame(() => {
        vp.syncItems(items, activeItemId);
      });
      if (!silent) {
        showNotice('Returned to Live Edit mode — your socket & item transforms are intact.', 'info');
      }
    },
    [activeItemId, items, showNotice],
  );

  const handleEnterTempBakePreview = useCallback(async () => {
    const vp = viewportRef.current;
    if (!vp) return;
    setIsTempBaking(true);
    try {
      const cleanSocket = socketName.trim() || 'Socket_RightPalm';
      const { buffer, report } = await vp.exportBakedGLB({
        includeAnimations: true,
        resetToBindPose,
        socketName: cleanSocket,
        attachedItemCount: items.filter((i) => i.visible).length,
      });

      const gltf = await parseGLBBuffer(buffer);
      setLastBakedBuffer(buffer);
      setVerificationReport(report);
      vp.enterTempBakePreview(gltf.scene, gltf.animations);
      setIsTempBaked(true);
      showNotice(
        `Temp Bake active (${(buffer.byteLength / 1024).toFixed(1)} KB) — previewing unified GLB as one rig.`,
        'success',
      );
    } catch (err) {
      showNotice(
        `Temp Bake failed: ${err instanceof Error ? err.message : 'Bake error'}`,
        'error',
      );
    } finally {
      setIsTempBaking(false);
    }
  }, [items, resetToBindPose, showNotice, socketName]);

  const handleToggleTempBake = useCallback(() => {
    if (isTempBaking || isExporting) return;
    if (isTempBaked) {
      handleExitTempBakePreview();
    } else {
      void handleEnterTempBakePreview();
    }
  }, [handleEnterTempBakePreview, handleExitTempBakePreview, isExporting, isTempBaked, isTempBaking]);

  const handleSelectTab = useCallback(
    (tab: DockTab, openDock = true) => {
      // Automatically return to Live Edit when switching to an editing tab
      if (isTempBaked && (tab === 'files' || tab === 'socket' || tab === 'transform')) {
        handleExitTempBakePreview(true);
      }
      // 20 Nov (user: "a temporary bake feature so the previews work and do not animate separately the objects"):
      // the Preview tab always plays the temp-baked GLB - character and props as one rig, exactly as exported.
      if (tab === 'preview' && !isTempBaked && !isTempBaking && !isExporting) {
        void handleEnterTempBakePreview();
      }
      setActiveTab(tab);
      if (openDock) setDockOpen(true);
    },
    [handleEnterTempBakePreview, handleExitTempBakePreview, isExporting, isTempBaked, isTempBaking],
  );

  // Keyboard shortcut: B toggles Temp Bake Preview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'b' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        handleToggleTempBake();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleToggleTempBake]);

  const handleLoadLastBakedPreview = useCallback(async () => {
    if (!lastBakedBuffer) {
      await handleEnterTempBakePreview();
      return;
    }
    const vp = viewportRef.current;
    if (!vp) return;
    setIsTempBaking(true);
    try {
      const gltf = await parseGLBBuffer(lastBakedBuffer);
      vp.enterTempBakePreview(gltf.scene, gltf.animations);
      setIsTempBaked(true);
      setActiveTab('preview');
      showNotice(
        `Previewing baked "${exportFilename}" as one unified GLB. Click "Back to Edit" anytime.`,
        'success',
      );
    } catch (err) {
      showNotice(
        `Could not inspect baked GLB: ${err instanceof Error ? err.message : 'Parse error'}`,
        'error',
      );
    } finally {
      setIsTempBaking(false);
    }
  }, [exportFilename, handleEnterTempBakePreview, lastBakedBuffer, showNotice]);

  const targetBoneName = useMemo(
    () => bones.find((b) => b.uuid === targetBoneUuid)?.name ?? 'RightPalm',
    [bones, targetBoneUuid],
  );

  const activeClipLabel = useMemo(() => {
    if (activeClipIndex < 0) return 'Bind Pose';
    return clips[activeClipIndex]?.name ?? 'Idle';
  }, [activeClipIndex, clips]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#060A13] select-none">
      {/* Top Bar */}
      <TopBar
        activeTab={activeTab}
        dockOpen={dockOpen}
        isExporting={isExporting}
        isTempBaked={isTempBaked}
        isTempBaking={isTempBaking}
        onSelectTab={(tab) => handleSelectTab(tab, true)}
        onToggleTempBake={handleToggleTempBake}
        onExportGLB={() => runBake('glb')}
        onOpenHelp={() => setTutorialOpen(true)}
      />

      {/* Full-Viewport 3D Scene */}
      <main className="h-full w-full pt-14">
        <Viewport3D
          ref={viewportRef}
          gizmoMode={gizmoMode}
          gizmoSpace={gizmoSpace}
          showGizmo={showGizmo}
          showSkeleton={showSkeleton}
          showPalmAxes={showPalmAxes}
          showGrid={showGrid}
          wireframe={wireframe}
          doubleSided={doubleSided}
          autoRotate={autoRotate}
          exposure={exposure}
          lightingPreset={lightingPreset}
          activeClipIndex={activeClipIndex}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          isTempBaked={isTempBaked}
          onItemTransformChange={handleItemTransformFromGizmo}
          onAnimationTimeUpdate={(t, d) => {
            setAnimTime(t);
            setAnimDuration(d);
          }}
          onDropFiles={handleDropFiles}
        />
      </main>

      {/* Studio Viewport HUD Pill */}
      <div className="pointer-events-none fixed top-[66px] left-3 sm:left-5 z-10 flex flex-wrap items-center gap-2 max-w-[calc(100vw-24px)]">
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-white/[0.09] bg-[#0D1628]/90 px-3 py-1.5 text-[11px] text-slate-400 shadow-lg">
          {isTempBaked ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Temp Baked</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium text-red-300">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
              <span>Live Edit</span>
            </span>
          )}
          <span className="text-white/20" aria-hidden="true">|</span>
          <span className="font-medium text-slate-200 max-w-[130px] sm:max-w-[200px] truncate">
            {characterStats.name}
          </span>
          <span className="hidden sm:inline text-white/20" aria-hidden="true">·</span>
          <span className="hidden sm:inline font-mono-tabular text-red-400/90">{targetBoneName}</span>
          <span className="text-white/20" aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </span>
          <span className="hidden sm:inline text-white/20" aria-hidden="true">·</span>
          <span className="hidden sm:inline text-slate-300">{activeClipLabel}</span>
          {isTempBaked && (
            <>
              <span className="text-white/20" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={() => handleExitTempBakePreview()}
                className="font-semibold text-red-300 hover:text-red-200 underline underline-offset-2 cursor-pointer"
              >
                Back to Edit
              </button>
            </>
          )}
        </div>
      </div>

      <TutorialOverlay open={tutorialOpen} onClose={closeTutorial} onShowTab={(tab) => handleSelectTab(tab, true)} />

      {/* Transient Feedback Notice */}
      {notice && (
        <div
          role="status"
          className={`fixed top-[66px] right-3 sm:right-5 z-30 max-w-xs sm:max-w-sm rounded-xl border px-3.5 py-2 text-xs font-medium shadow-xl ${
            notice.tone === 'error'
              ? 'border-red-500/40 bg-[#1B1214]/95 text-red-200'
              : notice.tone === 'success'
                ? 'border-emerald-500/35 bg-[#111A16]/95 text-emerald-200'
                : 'border-white/15 bg-[#0D1628]/95 text-slate-200'
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* Collapsible Bottom Dock */}
      <BottomDock
        open={dockOpen}
        onToggleOpen={() => setDockOpen((v) => !v)}
        activeTab={activeTab}
        onSelectTab={(tab) => handleSelectTab(tab, false)}
        isTempBaked={isTempBaked}
        isTempBaking={isTempBaking}
        onToggleTempBake={handleToggleTempBake}
        onRebakeTempPreview={handleEnterTempBakePreview}
        characterStats={characterStats}
        characterPreset={characterPreset}
        onSelectCharacterPreset={handleSelectCharacterPreset}
        onUploadCharacterFile={handleUploadCharacterFile}
        onAddItemPreset={handleAddItemPreset}
        onUploadItemFile={handleUploadItemFile}
        items={items}
        activeItemId={activeItemId}
        onSelectItem={setActiveItemId}
        onToggleItemVisible={(id) =>
          setItems((prev) =>
            prev.map((item) => (item.id === id ? { ...item, visible: !item.visible } : item)),
          )
        }
        onRemoveItem={(id) => {
          setItems((prev) => {
            const next = prev.filter((i) => i.id !== id);
            if (activeItemId === id) {
              setActiveItemId(next[0]?.id ?? null);
            }
            return next;
          });
        }}
        bones={bones}
        targetBoneUuid={targetBoneUuid}
        socketName={socketName}
        onChangeSocketName={setSocketName}
        onSelectTargetBone={(uuid) => {
          setTargetBoneUuid(uuid);
          const found = bones.find((b) => b.uuid === uuid);
          if (found) showNotice(`Socket moved to "${found.name}".`, 'info');
        }}
        onAutoDetectRightPalm={handleAutoDetectRightPalm}
        onFocusPalm={() => viewportRef.current?.focusOnPalm()}
        onResetCamera={() => viewportRef.current?.resetCamera()}
        showSkeleton={showSkeleton}
        onToggleSkeleton={() => setShowSkeleton((v) => !v)}
        showPalmAxes={showPalmAxes}
        onTogglePalmAxes={() => setShowPalmAxes((v) => !v)}
        gizmoMode={gizmoMode}
        onChangeGizmoMode={setGizmoMode}
        gizmoSpace={gizmoSpace}
        onChangeGizmoSpace={setGizmoSpace}
        showGizmo={showGizmo}
        onToggleGizmo={() => setShowGizmo((v) => !v)}
        onUpdateActiveTransform={handleUpdateActiveTransform}
        onApplyGripPreset={handleApplyGripPreset}
        onAutoFitActiveItem={handleAutoFitActiveItem}
        clips={clips}
        activeClipIndex={activeClipIndex}
        onSelectClip={(idx) => {
          setActiveClipIndex(idx);
          if (idx >= 0) setIsPlaying(true);
        }}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((v) => !v)}
        playbackSpeed={playbackSpeed}
        onChangePlaybackSpeed={setPlaybackSpeed}
        animTime={animTime}
        animDuration={animDuration}
        onSeekAnimation={(t) => {
          setAnimTime(t);
          viewportRef.current?.seekAnimation(t);
        }}
        lightingPreset={lightingPreset}
        onChangeLightingPreset={setLightingPreset}
        exposure={exposure}
        onChangeExposure={setExposure}
        autoRotate={autoRotate}
        onToggleAutoRotate={() => setAutoRotate((v) => !v)}
        wireframe={wireframe}
        onToggleWireframe={() => setWireframe((v) => !v)}
        doubleSided={doubleSided}
        onToggleDoubleSided={() => setDoubleSided((v) => !v)}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((v) => !v)}
        exportFilename={exportFilename}
        onChangeExportFilename={setExportFilename}
        includeAnimations={includeAnimations}
        onToggleIncludeAnimations={() => setIncludeAnimations((v) => !v)}
        resetToBindPose={resetToBindPose}
        onToggleResetToBindPose={() => setResetToBindPose((v) => !v)}
        isExporting={isExporting}
        onVerifyOnly={() => runBake('verify')}
        onBakeAndExport={() => runBake('glb')}
        onBakeAndExportZip={() => runBake('zip')}
        verificationReport={verificationReport}
        hasLastBakedBuffer={Boolean(lastBakedBuffer)}
        onLoadLastBakedPreview={handleLoadLastBakedPreview}
      />
    </div>
  );
}
