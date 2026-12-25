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
  FingerCurls,
  GizmoMode,
  GizmoSpace,
  GripPresetId,
  HandFingerInfo,
  ItemPresetId,
  LightingPreset,
  SocketItemEntry,
  SocketTransform,
  VerificationReport,
  ViewportPick,
} from './types/baker';

// Default character (4 Dec 2026, user: "use our robot for an initial model in every tool ... call him assetbench robot"):
// the AssetBench Robot (RightHand / RightHandProp bones); Brass Clock Knight and Runestone Guardian are presets too.
// If a Vault GLB can't be fetched (offline, or opened outside the site), the built-in Sentinel Knight is used instead.
const ROBOT_URL = '/vault/models/benchbot.glb';
const ROBOT_NAME = 'AssetBench Robot';
const BRASS_KNIGHT_URL = '/vault/models/brass-knight.glb';
const BRASS_KNIGHT_NAME = 'Brass Clock Knight';
const RUNESTONE_URL = '/vault/models/runestone-guardian.glb';
const RUNESTONE_NAME = 'Runestone Guardian';
const TUTORIAL_KEY = 'palmbake.tutorial.v1';

const WEBSITE_WEAPON_PRESETS: Record<
  'runic-battle-axe' | 'ornate-handaxe' | 'gilded-guardian-shield',
  { name: string; url: string; grip: GripPresetId; preferredHand: 'right' | 'left' }
> = {
  'runic-battle-axe': {
    name: 'Runic Battle Axe',
    url: '/vault/models/runic-battle-axe.glb',
    grip: 'sword-grip',
    preferredHand: 'right',
  },
  'ornate-handaxe': {
    name: 'Ornate Handaxe',
    url: '/vault/models/ornate-handaxe.glb',
    grip: 'sword-grip',
    preferredHand: 'right',
  },
  'gilded-guardian-shield': {
    name: 'Gilded Guardian Shield',
    url: '/vault/models/gilded-guardian-shield.glb',
    grip: 'shield-mount',
    preferredHand: 'left',
  },
};

function isWebsiteWeaponPreset(
  id: ItemPresetId,
): id is 'runic-battle-axe' | 'ornate-handaxe' | 'gilded-guardian-shield' {
  return id in WEBSITE_WEAPON_PRESETS;
}

interface NoticeState {
  message: string;
  tone: 'info' | 'error' | 'success';
}

/**
 * A prop's largest side in its own units (its scale and whatever it hangs from taken off): the size Auto-Fit works
 * from. Measured in the prop's local frame because, while a character swaps, it still hangs off the old rig's bone.
 */
function unscaledMaxDim(obj: THREE.Object3D): number {
  obj.updateMatrixWorld(true);
  const toLocal = obj.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const rel = new THREE.Matrix4();
  obj.traverse((child) => {
    const geo = (child as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!(child as THREE.Mesh).isMesh || !geo) return;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingBox) return;
    rel.multiplyMatrices(toLocal, child.matrixWorld);
    box.union(geo.boundingBox.clone().applyMatrix4(rel));
  });
  const size = box.isEmpty() ? new THREE.Vector3(0.2, 0.2, 0.2) : box.getSize(new THREE.Vector3());
  return Math.max(size.x, size.y, size.z, 0.001);
}

export default function App() {
  const viewportRef = useRef<ViewportHandle | null>(null);

  // Navigation & Dock State
  const [dockOpen, setDockOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<DockTab>('files');
  const [notice, setNotice] = useState<NoticeState | null>(null);

  // Character State
  const [characterPreset, setCharacterPreset] = useState<CharacterPresetId | 'upload'>('assetbench-robot');
  const [characterStats, setCharacterStats] = useState<CharacterStats>({
    name: BRASS_KNIGHT_NAME,
    source: 'preset',
    meshCount: 1,
    skinnedMeshCount: 1,
    boneCount: 24,
    triangleCount: 0,
    height: 1.8,
  });
  const [bones, setBones] = useState<BoneInfo[]>([]);
  const [targetBoneUuid, setTargetBoneUuid] = useState<string>('');
  const [rightBoneUuid, setRightBoneUuid] = useState<string>('');
  const [leftBoneUuid, setLeftBoneUuid] = useState<string>('');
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
  const [exportFilename, setExportFilename] = useState<string>('Brass_Clock_Knight_baked.glb');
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

  // Finger pose for the hands holding props (keyed by hand bone uuid)
  const [fingerHands, setFingerHands] = useState<HandFingerInfo[]>([]);
  const [fingerCurls, setFingerCurls] = useState<Record<string, FingerCurls>>({});
  const [fingerHandPick, setFingerHandPick] = useState<string | null>(null);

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

      const { bones: analyzedBones, bestBone, bestLeftBone } = analyzeRigHierarchy(sceneRoot);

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
      const chosenLeftUuid = bestLeftBone?.uuid ?? '';
      setTargetBoneUuid(chosenBoneUuid);
      setRightBoneUuid(chosenBoneUuid);
      setLeftBoneUuid(chosenLeftUuid);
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
      setFingerCurls({});

      // Re-attach existing items to the newly bound hand bones (preserving left/right side)
      // 2 Dec 2026 (user: "track down and fix it"): props used to keep their old scale here, but that scale is in the
      // OLD hand bone's units. On a rig built at another scale (BenchBot, Mixamo at 0.01) the default axe came out ~75 m
      // wide and Temp Bake then lifted the whole model off-screen to stand the axe on the ground. Each prop is now
      // re-fitted to the new hand: sized to the new character's height and put back in its fist.
      setItems((prev) => {
        const rebound = prev.map((it) => {
          const boneUuid = it.handSide === 'left' && chosenLeftUuid ? chosenLeftUuid : chosenBoneUuid;
          const bone = map.get(boneUuid) ?? null;
          const fit = computeAutoFitScale(unscaledMaxDim(it.object3D), height, bone);
          const ratio = fit / (it.transform.scale[0] || 1);
          const transform: SocketTransform = computeRigGripTransform(bone, fit) ?? {
            ...it.transform,
            position: it.transform.position.map((v) => v * ratio) as [number, number, number],
            scale: [fit, fit, fit],
            uniformScale: true,
          };
          return { ...it, boneUuid, transform };
        });
        vp.syncItems(rebound, rebound[0]?.id ?? null);
        return rebound;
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

  // Find the finger bones of every hand that holds a prop (re-run when props move hands or the character changes)
  const heldHandsKey = useMemo(() => {
    const seen = new Map<string, HandFingerInfo['side']>();
    for (const it of items) {
      const uuid = it.boneUuid || targetBoneUuid;
      if (uuid && !seen.has(uuid)) seen.set(uuid, it.handSide ?? 'custom');
    }
    return JSON.stringify([...seen.entries()]);
  }, [items, targetBoneUuid]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const hands = (JSON.parse(heldHandsKey) as Array<[string, HandFingerInfo['side']]>).map(([uuid, side]) => ({
      uuid,
      side,
    }));
    setFingerHands(vp.detectFingerRigs(hands));
  }, [heldHandsKey, bones]);

  useEffect(() => {
    viewportRef.current?.setFingerCurls(fingerCurls);
  }, [fingerCurls, fingerHands]);

  const handleChangeFingerCurls = useCallback((handUuid: string, curls: FingerCurls) => {
    setFingerCurls((prev) => ({ ...prev, [handUuid]: curls }));
  }, []);

  /**
   * A click in the viewport (2 Dec 2026, user: "select the elements in viewport and make them live under current tool
   * selection"): what was clicked becomes the thing the open tab works on.
   *  - a prop: selected (gizmo, Transform, Fingers follow it) on every tab;
   *  - the character on Socket (the "Hand bone" tab): that bone becomes the socket bone;
   *  - the character on Fingers: the hand that owns the clicked finger/hand bone is the one posed.
   */
  const handleViewportPick = useCallback(
    (pick: ViewportPick) => {
      if (pick.kind === 'item') {
        const item = items.find((i) => i.id === pick.itemId);
        if (!item) return;
        setActiveItemId(item.id);
        if (activeTab === 'fingers') setFingerHandPick(null);
        if (activeTab === 'files' || activeTab === 'socket' || activeTab === 'transform' || activeTab === 'fingers') {
          showNotice(`Selected "${item.name}".`, 'info');
        }
        return;
      }
      if (activeTab === 'socket') {
        const found = bones.find((b) => b.uuid === pick.boneUuid);
        if (!found) return;
        setTargetBoneUuid(found.uuid);
        showNotice(`Socket moved to "${found.name}".`, 'info');
        return;
      }
      if (activeTab === 'fingers') {
        const handIds = new Set(fingerHands.map((h) => h.handUuid));
        let o: THREE.Object3D | null = boneMapRef.current.get(pick.boneUuid) ?? null;
        while (o && !handIds.has(o.uuid)) o = o.parent;
        const hand = o ? fingerHands.find((h) => h.handUuid === o!.uuid) : undefined;
        if (hand) {
          setFingerHandPick(hand.handUuid);
          showNotice(`Posing the fingers of "${hand.handName}".`, 'info');
        } else {
          showNotice(`"${pick.boneName}" is not a hand holding a prop. Click the fingers of a hand with a prop in it.`, 'info');
        }
        return;
      }
      if (activeTab === 'files' || activeTab === 'transform') {
        showNotice(`Clicked "${pick.boneName}". Open the Hand bone tab and click the character to hold props there.`, 'info');
      }
    },
    [activeTab, bones, fingerHands, items, showNotice],
  );

  /** Load a Vault character GLB; fall back to Sentinel Knight if offline. */
  const loadVaultCharacter = useCallback(
    async (
      url: string,
      displayName: string,
      presetId: 'assetbench-robot' | 'brass-knight' | 'runestone',
    ): Promise<{ ok: boolean; boneUuid: string }> => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const gltf = await parseGLBBuffer(await res.arrayBuffer());
        return {
          ok: true,
          boneUuid: applyCharacterScene(gltf.scene, gltf.animations, displayName, 'preset', presetId),
        };
      } catch {
        const { scene, animations } = createRiggedCharacter('sentinel');
        return {
          ok: false,
          boneUuid: applyCharacterScene(scene, animations, 'Sentinel_Knight_Rig', 'preset', 'sentinel'),
        };
      }
    },
    [applyCharacterScene],
  );

  // Initial Boot: the AssetBench Robot + Runic Battle Axe (or procedural Longsword if offline) in the right palm
  useEffect(() => {
    void (async () => {
      const { boneUuid } = await loadVaultCharacter(ROBOT_URL, ROBOT_NAME, 'assetbench-robot');
      const maxAniso = viewportRef.current?.getMaxAnisotropy() ?? 4;
      const targetBone = boneMapRef.current.get(boneUuid) ?? null;

      let initialObj: THREE.Object3D | null = null;
      let initialName = 'Runic Battle Axe';
      let initialPresetId: ItemPresetId = 'runic-battle-axe';
      let fitScale = 1;

      try {
        const wRes = await fetch(WEBSITE_WEAPON_PRESETS['runic-battle-axe'].url);
        if (!wRes.ok) throw new Error(`HTTP ${wRes.status}`);
        const wGltf = await parseGLBBuffer(await wRes.arrayBuffer());
        wGltf.scene.name = 'Runic_Battle_Axe';
        initialObj = wGltf.scene;
        const prep = prepareItemForSocket(initialObj, maxAniso);
        fitScale = computeAutoFitScale(prep.maxDim, 1.8, targetBone);
        const initialEntry: SocketItemEntry = {
          id: `item-${Date.now()}`,
          name: initialName,
          source: 'preset',
          presetId: initialPresetId,
          object3D: initialObj,
          boneUuid,
          handSide: 'right',
          visible: true,
          transform:
            computeRigGripTransform(targetBone, fitScale) ??
            getGripPresetTransform('sword-grip', fitScale),
          meshCount: prep.meshCount,
          triangleCount: prep.triangleCount,
        };
        setItems([initialEntry]);
        setActiveItemId(initialEntry.id);
        return;
      } catch {
        // Fallback to procedural Longsword if static weapon GLB cannot be fetched
      }

      const sword = createProceduralItem('longsword');
      const prep = prepareItemForSocket(sword, maxAniso);
      const initialEntry: SocketItemEntry = {
        id: `item-${Date.now()}`,
        name: 'Longsword',
        source: 'preset',
        presetId: 'longsword',
        object3D: sword,
        boneUuid,
        handSide: 'right',
        visible: true,
        transform: computeRigGripTransform(targetBone) ?? {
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
      if (preset === 'assetbench-robot') {
        void loadVaultCharacter(ROBOT_URL, ROBOT_NAME, 'assetbench-robot').then(({ ok }) =>
          showNotice(ok ? `Loaded the ${ROBOT_NAME}.` : `Couldn't load the ${ROBOT_NAME}; using the Sentinel Knight.`, ok ? 'success' : 'error'),
        );
        return;
      }
      if (preset === 'brass-knight') {
        void loadVaultCharacter(BRASS_KNIGHT_URL, BRASS_KNIGHT_NAME, 'brass-knight').then(({ ok }) =>
          showNotice(
            ok ? `Loaded ${BRASS_KNIGHT_NAME}.` : `Couldn't load ${BRASS_KNIGHT_NAME}; using the Sentinel Knight.`,
            ok ? 'success' : 'error',
          ),
        );
        return;
      }
      if (preset === 'runestone') {
        void loadVaultCharacter(RUNESTONE_URL, RUNESTONE_NAME, 'runestone').then(({ ok }) =>
          showNotice(
            ok ? `Loaded ${RUNESTONE_NAME}.` : `Couldn't load ${RUNESTONE_NAME}; using the Sentinel Knight.`,
            ok ? 'success' : 'error',
          ),
        );
        return;
      }
      const { scene, animations } = createRiggedCharacter(preset);
      const label = preset === 'sentinel' ? 'Sentinel_Knight_Rig' : 'Vanguard_Scout_Rig';
      applyCharacterScene(scene, animations, label, 'preset', preset);
      showNotice(`Loaded ${label} and auto-bound RightPalm socket.`, 'success');
    },
    [applyCharacterScene, loadVaultCharacter, showNotice],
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
      opts?: { boneUuid?: string; handSide?: 'right' | 'left' | 'custom'; autoFit?: boolean },
    ) => {
      const maxAniso = viewportRef.current?.getMaxAnisotropy() ?? 4;
      const prep = prepareItemForSocket(obj, maxAniso);
      const chosenBoneUuid = opts?.boneUuid || targetBoneUuid;
      const targetBone = boneMapRef.current.get(chosenBoneUuid) ?? null;

      const shouldAutoFit = opts?.autoFit ?? source === 'upload';
      const fitScale = shouldAutoFit
        ? computeAutoFitScale(prep.maxDim, characterStats.height, targetBone)
        : 1;

      const defaultGrip: GripPresetId =
        presetId === 'longsword' || presetId === 'runic-battle-axe' || presetId === 'ornate-handaxe'
          ? 'sword-grip'
          : presetId === 'staff'
            ? 'staff-grip'
            : presetId === 'buckler' || presetId === 'gilded-guardian-shield'
              ? 'shield-mount'
              : presetId === 'torch'
                ? 'tool-grip'
                : 'palm-center';

      // Held props (blades, axes, staffs, torches, your own GLBs) go in the fist using this rig's hand bones when it has them.
      const heldInFist =
        defaultGrip === 'sword-grip' ||
        defaultGrip === 'staff-grip' ||
        defaultGrip === 'tool-grip' ||
        source === 'upload';
      const transform =
        (heldInFist && computeRigGripTransform(targetBone, fitScale)) ||
        getGripPresetTransform(defaultGrip, fitScale);

      const inferredSide: 'right' | 'left' | 'custom' =
        opts?.handSide ??
        (chosenBoneUuid === leftBoneUuid
          ? 'left'
          : chosenBoneUuid === rightBoneUuid
            ? 'right'
            : 'custom');

      const entry: SocketItemEntry = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        source,
        presetId,
        object3D: obj,
        boneUuid: chosenBoneUuid,
        handSide: inferredSide,
        visible: true,
        transform,
        meshCount: prep.meshCount,
        triangleCount: prep.triangleCount,
      };

      setItems((prev) => [...prev, entry]);
      setActiveItemId(entry.id);
    },
    [characterStats.height, leftBoneUuid, rightBoneUuid, targetBoneUuid],
  );

  const handleAddItemPreset = useCallback(
    async (preset: ItemPresetId) => {
      if (isWebsiteWeaponPreset(preset)) {
        const meta = WEBSITE_WEAPON_PRESETS[preset];
        try {
          showNotice(`Loading ${meta.name}…`, 'info');
          const res = await fetch(meta.url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const gltf = await parseGLBBuffer(await res.arrayBuffer());
          gltf.scene.name = meta.name.replace(/[^a-zA-Z0-9_]+/g, '_');
          const useLeft = meta.preferredHand === 'left' && Boolean(leftBoneUuid);
          const boneUuid = useLeft ? leftBoneUuid : targetBoneUuid;
          attachObjectAsSocketItem(gltf.scene, meta.name, 'preset', preset, {
            boneUuid,
            handSide: useLeft ? 'left' : boneUuid === leftBoneUuid ? 'left' : 'right',
            autoFit: true,
          });
          showNotice(
            `Attached ${meta.name} to ${useLeft ? 'Left Hand' : socketName}.`,
            'success',
          );
        } catch (err) {
          showNotice(
            `Failed to load ${meta.name}: ${err instanceof Error ? err.message : 'Network error'}`,
            'error',
          );
        }
        return;
      }

      const obj = createProceduralItem(preset);
      const labels: Record<Exclude<ItemPresetId, keyof typeof WEBSITE_WEAPON_PRESETS>, string> = {
        longsword: 'Longsword',
        staff: 'Arcane Staff',
        torch: 'Plasma Torch',
        lantern: 'Iron Lantern',
        buckler: 'Aegis Buckler',
      };
      attachObjectAsSocketItem(obj, labels[preset], 'preset', preset);
      showNotice(`Attached ${labels[preset]} to ${socketName}.`, 'success');
    },
    [attachObjectAsSocketItem, leftBoneUuid, showNotice, socketName, targetBoneUuid],
  );

  const handleDuplicateItemToOtherHand = useCallback(
    (itemId: string) => {
      const sourceItem = items.find((i) => i.id === itemId);
      if (!sourceItem) return;

      const isCurrentlyLeft =
        sourceItem.handSide === 'left' ||
        (Boolean(leftBoneUuid) && sourceItem.boneUuid === leftBoneUuid);
      const otherBoneUuid = isCurrentlyLeft ? rightBoneUuid : leftBoneUuid;
      const otherSide: 'right' | 'left' = isCurrentlyLeft ? 'right' : 'left';

      if (!otherBoneUuid) {
        showNotice(`Could not find an opposite hand bone on this rig.`, 'error');
        return;
      }

      const cloned = sourceItem.object3D.clone(true);
      cloned.name = `${sourceItem.object3D.name || 'Weapon'}_${otherSide === 'left' ? 'L' : 'R'}`;
      const maxAniso = viewportRef.current?.getMaxAnisotropy() ?? 4;
      const prep = prepareItemForSocket(cloned, maxAniso);
      const otherBone = boneMapRef.current.get(otherBoneUuid) ?? null;

      // Mirror grip cleanly onto the opposite hand bone while keeping the exact scale
      const rigGrip = computeRigGripTransform(otherBone, sourceItem.transform.scale[0]);
      const mirroredTransform: SocketTransform = rigGrip
        ? {
            ...rigGrip,
            scale: [...sourceItem.transform.scale] as [number, number, number],
            uniformScale: sourceItem.transform.uniformScale,
          }
        : {
            position: [
              -sourceItem.transform.position[0],
              sourceItem.transform.position[1],
              sourceItem.transform.position[2],
            ],
            rotationDeg: [
              sourceItem.transform.rotationDeg[0],
              -sourceItem.transform.rotationDeg[1],
              -sourceItem.transform.rotationDeg[2],
            ],
            scale: [...sourceItem.transform.scale] as [number, number, number],
            uniformScale: sourceItem.transform.uniformScale,
          };

      const baseName = sourceItem.name.replace(/\s*\((L|R)\)$/i, '');
      const dupEntry: SocketItemEntry = {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${baseName} (${otherSide === 'left' ? 'L' : 'R'})`,
        source: sourceItem.source,
        presetId: sourceItem.presetId,
        object3D: cloned,
        boneUuid: otherBoneUuid,
        handSide: otherSide,
        visible: true,
        transform: mirroredTransform,
        meshCount: prep.meshCount,
        triangleCount: prep.triangleCount,
      };

      setItems((prev) => [...prev, dupEntry]);
      setActiveItemId(dupEntry.id);
      showNotice(
        `Duplicated "${baseName}" into ${otherSide === 'left' ? 'Left Hand' : 'Right Hand'} — dual-wielding both hands!`,
        'success',
      );
    },
    [items, leftBoneUuid, rightBoneUuid, showNotice],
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
            fingerPose: fingerHands
              .filter((h) => fingerCurls[h.handUuid])
              .map((h) => ({ hand: h.handName, curls: { ...fingerCurls[h.handUuid] } })),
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
      fingerCurls,
      fingerHands,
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
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0e15] select-none">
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
          onViewportPick={handleViewportPick}
        />
      </main>

      {/* Studio Viewport HUD Pill */}
      <div className="pointer-events-none fixed top-[66px] left-3 sm:left-5 z-10 flex flex-wrap items-center gap-2 max-w-[calc(100vw-24px)]">
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-full border border-white/[0.09] bg-[#111622]/90 px-3 py-1.5 text-[11px] text-slate-400 shadow-lg">
          {isTempBaked ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Temp Baked</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
              <span>Live Edit</span>
            </span>
          )}
          <span className="text-white/20" aria-hidden="true">|</span>
          <span className="font-medium text-slate-200 max-w-[130px] sm:max-w-[200px] truncate">
            {characterStats.name}
          </span>
          <span className="hidden sm:inline text-white/20" aria-hidden="true">·</span>
          <span className="hidden sm:inline font-mono-tabular text-amber-400/90">{targetBoneName}</span>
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
                className="font-semibold text-amber-300 hover:text-red-200 underline underline-offset-2 cursor-pointer"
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
              ? 'border-amber-500/40 bg-[#1B1214]/95 text-red-200'
              : notice.tone === 'success'
                ? 'border-emerald-500/35 bg-[#111A16]/95 text-emerald-200'
                : 'border-white/15 bg-[#111622]/95 text-slate-200'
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
        onDuplicateItemToOtherHand={handleDuplicateItemToOtherHand}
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
        fingerHands={fingerHands}
        fingerCurls={fingerCurls}
        onChangeFingerCurls={handleChangeFingerCurls}
        fingerHandPick={fingerHandPick}
        onPickFingerHand={setFingerHandPick}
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
