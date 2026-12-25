import { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Hand,
  FileCheck2,
  FolderUp,
  Layers,
  Link2,
  Loader2,
  Lock,
  Move,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
} from 'lucide-react';
import type {
  AnimationClipInfo,
  BoneInfo,
  CharacterPresetId,
  CharacterStats,
  DockTab,
  FingerCurls,
  FingerId,
  GizmoMode,
  GizmoSpace,
  GripPresetId,
  HandFingerInfo,
  ItemPresetId,
  LightingPreset,
  SocketItemEntry,
  SocketTransform,
  VerificationReport,
} from '../types/baker';
import { FINGER_IDS, FINGER_LABELS, FINGER_PRESETS, OPEN_CURLS } from '../three/fingerPose';

interface BottomDockProps {
  open: boolean;
  onToggleOpen: () => void;
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;

  // Temporary Bake Preview
  isTempBaked: boolean;
  isTempBaking: boolean;
  onToggleTempBake: () => void;
  onRebakeTempPreview: () => void;

  // Character & Files
  characterStats: CharacterStats;
  characterPreset: CharacterPresetId | 'upload';
  onSelectCharacterPreset: (preset: CharacterPresetId) => void;
  onUploadCharacterFile: (file: File) => void;
  onAddItemPreset: (preset: ItemPresetId) => void;
  onUploadItemFile: (file: File) => void;

  // Items in Hand Sockets
  items: SocketItemEntry[];
  activeItemId: string | null;
  onSelectItem: (id: string) => void;
  onDuplicateItemToOtherHand: (id: string) => void;
  onToggleItemVisible: (id: string) => void;
  onRemoveItem: (id: string) => void;

  // Bone Socket
  bones: BoneInfo[];
  targetBoneUuid: string;
  socketName: string;
  onChangeSocketName: (name: string) => void;
  onSelectTargetBone: (uuid: string) => void;
  onAutoDetectRightPalm: () => void;
  onFocusPalm: () => void;
  onResetCamera: () => void;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  showPalmAxes: boolean;
  onTogglePalmAxes: () => void;

  // Transform
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
  gizmoSpace: GizmoSpace;
  onChangeGizmoSpace: (space: GizmoSpace) => void;
  showGizmo: boolean;
  onToggleGizmo: () => void;
  onUpdateActiveTransform: (transform: SocketTransform) => void;
  onApplyGripPreset: (preset: GripPresetId) => void;
  onAutoFitActiveItem: () => void;

  // Finger pose (hands holding props)
  fingerHands: HandFingerInfo[];
  /** Hand chosen on the Fingers tab (buttons or a click on the hand in the viewport); null = follow the selected prop. */
  fingerHandPick: string | null;
  onPickFingerHand: (handUuid: string | null) => void;
  fingerCurls: Record<string, FingerCurls>;
  onChangeFingerCurls: (handUuid: string, curls: FingerCurls) => void;

  // Preview & Animation
  clips: AnimationClipInfo[];
  activeClipIndex: number;
  onSelectClip: (idx: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  playbackSpeed: number;
  onChangePlaybackSpeed: (speed: number) => void;
  animTime: number;
  animDuration: number;
  onSeekAnimation: (t: number) => void;
  lightingPreset: LightingPreset;
  onChangeLightingPreset: (preset: LightingPreset) => void;
  exposure: number;
  onChangeExposure: (val: number) => void;
  autoRotate: boolean;
  onToggleAutoRotate: () => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  doubleSided: boolean;
  onToggleDoubleSided: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;

  // Export & Verify
  exportFilename: string;
  onChangeExportFilename: (name: string) => void;
  includeAnimations: boolean;
  onToggleIncludeAnimations: () => void;
  resetToBindPose: boolean;
  onToggleResetToBindPose: () => void;
  isExporting: boolean;
  onVerifyOnly: () => void;
  onBakeAndExport: () => void;
  onBakeAndExportZip: () => void;
  verificationReport: VerificationReport | null;
  hasLastBakedBuffer: boolean;
  onLoadLastBakedPreview: () => void;
}

const TABS: { id: DockTab; label: string }[] = [
  { id: 'files', label: 'Character' },
  { id: 'socket', label: 'Hand bone' },
  { id: 'transform', label: 'Position' },
  { id: 'fingers', label: 'Fingers' },
  { id: 'preview', label: 'Preview' },
  { id: 'export', label: 'Export' },
];

const WEBSITE_WEAPON_ITEMS: { id: ItemPresetId; label: string; tag: string }[] = [
  { id: 'runic-battle-axe', label: 'Runic Battle Axe', tag: 'Vault' },
  { id: 'ornate-handaxe', label: 'Ornate Handaxe', tag: 'Vault' },
  { id: 'gilded-guardian-shield', label: 'Gilded Shield', tag: 'Vault' },
];

const ITEM_PRESETS: { id: ItemPresetId; label: string }[] = [
  { id: 'longsword', label: 'Longsword' },
  { id: 'staff', label: 'Arcane Staff' },
  { id: 'torch', label: 'Plasma Torch' },
  { id: 'lantern', label: 'Iron Lantern' },
  { id: 'buckler', label: 'Aegis Buckler' },
];

const GRIP_PRESETS: { id: GripPresetId; label: string }[] = [
  { id: 'palm-center', label: 'Palm Center' },
  { id: 'sword-grip', label: 'Sword Grip' },
  { id: 'staff-grip', label: 'Staff Grip' },
  { id: 'tool-grip', label: 'Tool Grip' },
  { id: 'shield-mount', label: 'Shield Mount' },
];

export function BottomDock(props: BottomDockProps) {
  const charInputRef = useRef<HTMLInputElement | null>(null);
  const itemInputRef = useRef<HTMLInputElement | null>(null);
  const [boneSearch, setBoneSearch] = useState('');

  const activeItem = useMemo(
    () => props.items.find((i) => i.id === props.activeItemId) ?? null,
    [props.items, props.activeItemId],
  );

  const targetBoneInfo = useMemo(
    () => props.bones.find((b) => b.uuid === props.targetBoneUuid) ?? null,
    [props.bones, props.targetBoneUuid],
  );

  const filteredBones = useMemo(() => {
    const q = boneSearch.trim().toLowerCase();
    if (!q) return props.bones;
    return props.bones.filter((b) => b.name.toLowerCase().includes(q));
  }, [props.bones, boneSearch]);

  // Fingers tab: the hand picked, else the hand holding the selected prop, else the first hand
  const fingerHand = useMemo(() => {
    const hands = props.fingerHands;
    return (
      hands.find((h) => h.handUuid === props.fingerHandPick) ??
      hands.find((h) => h.handUuid === activeItem?.boneUuid) ??
      hands[0] ??
      null
    );
  }, [props.fingerHands, props.fingerHandPick, activeItem]);
  const handCurls: FingerCurls = (fingerHand && props.fingerCurls[fingerHand.handUuid]) || OPEN_CURLS;
  const availableFingers = fingerHand ? FINGER_IDS.filter((f) => fingerHand.counts[f] > 0) : [];
  const gripAll = availableFingers.length
    ? availableFingers.reduce((sum, f) => sum + handCurls[f], 0) / availableFingers.length
    : 0;
  const setCurls = (next: FingerCurls) => {
    if (fingerHand) props.onChangeFingerCurls(fingerHand.handUuid, next);
  };
  const setOneCurl = (finger: FingerId, value: number) => setCurls({ ...handCurls, [finger]: value });
  const setAllCurls = (value: number) =>
    setCurls(FINGER_IDS.reduce((acc, f) => ({ ...acc, [f]: value }), { ...OPEN_CURLS }));
  const handLabel = (h: HandFingerInfo) =>
    h.side === 'left' ? 'Left hand' : h.side === 'right' ? 'Right hand' : h.handName;

  const updateTransformAxis = (
    field: 'position' | 'rotationDeg' | 'scale',
    axisIdx: 0 | 1 | 2,
    rawValue: string,
  ) => {
    if (!activeItem) return;
    const val = Number.parseFloat(rawValue);
    if (Number.isNaN(val)) return;

    const next: SocketTransform = {
      position: [...activeItem.transform.position] as [number, number, number],
      rotationDeg: [...activeItem.transform.rotationDeg] as [number, number, number],
      scale: [...activeItem.transform.scale] as [number, number, number],
      uniformScale: activeItem.transform.uniformScale,
    };

    if (field === 'scale' && next.uniformScale) {
      const clamped = Math.max(0.001, val);
      next.scale = [clamped, clamped, clamped];
    } else if (field === 'scale') {
      next.scale[axisIdx] = Math.max(0.001, val);
    } else {
      next[field][axisIdx] = val;
    }

    props.onUpdateActiveTransform(next);
  };

  return (
    <div className="fixed bottom-3 sm:bottom-4 left-1/2 z-20 w-[min(980px,96vw)] -translate-x-1/2 pointer-events-none">
      {/* Collapse / Expand Handle */}
      <div className="flex justify-center mb-1">
        <button
          type="button"
          onClick={props.onToggleOpen}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-t-xl border border-b-0 border-white/[0.09] bg-[#111622]/95 px-3.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          {props.open ? (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Hide Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Show Controls (H)</span>
            </>
          )}
        </button>
      </div>

      {/* Collapsible Dock Body (no backdrop-blur over WebGL) */}
      <div
        className={`pointer-events-auto rounded-2xl border border-white/[0.09] bg-[#111622]/96 shadow-2xl shadow-black/50 transition-all duration-200 ease-out overflow-hidden ${
          props.open
            ? 'translate-y-0 opacity-100 max-h-[420px]'
            : 'translate-y-6 opacity-0 max-h-0 pointer-events-none border-transparent'
        }`}
      >
        {/* Dock Tab Bar + Quick Actions */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-3 sm:px-4 py-2 bg-white/[0.015]">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {TABS.map((t) => {
              const active = props.activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => props.onSelectTab(t.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                    active
                      ? 'bg-amber-500 text-[#0b0e15] text-white font-semibold shadow-sm shadow-amber-500/20'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={props.onFocusPalm}
              title="Focus camera on Right Palm socket (F)"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Crosshair className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Focus Palm</span>
            </button>
            <button
              type="button"
              onClick={props.onResetCamera}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Full Rig</span>
            </button>
          </div>
        </div>

        {/* Hidden File Inputs */}
        <input
          ref={charInputRef}
          type="file"
          accept=".glb,.gltf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) props.onUploadCharacterFile(file);
            e.target.value = '';
          }}
        />
        <input
          ref={itemInputRef}
          type="file"
          accept=".glb,.gltf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) props.onUploadItemFile(file);
            e.target.value = '';
          }}
        />

        {/* Dock Panel Content */}
        <div className="p-4 max-h-[288px] overflow-y-auto studio-scroll">
          {props.activeTab === 'files' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Character Source */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Character</h3>
                  <button
                    type="button"
                    onClick={() => charInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FolderUp className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    <span>Upload character</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => props.onSelectCharacterPreset('assetbench-robot')}
                    className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                      props.characterPreset === 'assetbench-robot'
                        ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    AssetBench Robot
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onSelectCharacterPreset('brass-knight')}
                    className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                      props.characterPreset === 'brass-knight'
                        ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Brass Clock Knight
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onSelectCharacterPreset('runestone')}
                    className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                      props.characterPreset === 'runestone'
                        ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Runestone Guardian
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onSelectCharacterPreset('sentinel')}
                    className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                      props.characterPreset === 'sentinel'
                        ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Sentinel Knight Rig
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onSelectCharacterPreset('vanguard')}
                    className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                      props.characterPreset === 'vanguard'
                        ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Vanguard Scout Rig
                  </button>
                </div>

                <div className="text-xs text-slate-400 font-mono-tabular flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
                  <span className="text-slate-200 font-medium truncate max-w-[180px]">
                    {props.characterStats.name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{props.characterStats.boneCount} bones</span>
                  <span aria-hidden="true">·</span>
                  <span>{props.characterStats.meshCount} meshes</span>
                  <span aria-hidden="true">·</span>
                  <span>{props.characterStats.height.toFixed(2)}m tall</span>
                </div>
              </div>

              {/* Hand Socket Attachments */}
              <div className="space-y-3 border-t md:border-t-0 md:border-l border-white/10 pt-4 md:pt-0 md:pl-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">Weapons &amp; Props</h3>
                  <button
                    type="button"
                    onClick={() => itemInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 bg-amber-500/15 border border-amber-500/40 hover:bg-amber-400/25 px-3 py-1.5 text-xs font-medium text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FolderUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload prop</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {WEBSITE_WEAPON_ITEMS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => props.onAddItemPreset(item.id)}
                        className="px-2.5 py-1 text-xs border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:text-white hover:bg-amber-500/20 transition-colors cursor-pointer"
                      >
                        + {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ITEM_PRESETS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => props.onAddItemPreset(item.id)}
                        className="px-2.5 py-1 text-xs border border-white/10 bg-white/5 text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        + {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {props.items.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No props yet. Add a website weapon, starter prop, or upload your own GLB.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-[112px] overflow-y-auto studio-scroll pr-1">
                    {props.items.map((item) => {
                      const isSelected = item.id === props.activeItemId;
                      const sideBadge =
                        item.handSide === 'left' ? 'L' : item.handSide === 'right' ? 'R' : '•';
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2 border px-2.5 py-1.5 text-xs transition-colors ${
                            isSelected
                              ? 'border-amber-500/60 bg-amber-500/10 text-white'
                              : 'border-white/10 bg-white/[0.02] text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold border shrink-0 ${
                              item.handSide === 'left'
                                ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                                : 'border-red-400/50 bg-amber-500/15 text-amber-300'
                            }`}
                            title={item.handSide === 'left' ? 'Left Hand' : 'Right Hand'}
                          >
                            {sideBadge}
                          </span>
                          <button
                            type="button"
                            onClick={() => props.onSelectItem(item.id)}
                            className="flex-1 text-left truncate font-medium cursor-pointer"
                          >
                            {item.name}
                          </button>
                          <span className="text-[11px] text-slate-400 font-mono-tabular shrink-0">
                            {item.triangleCount} tris
                          </span>
                          <button
                            type="button"
                            onClick={() => props.onDuplicateItemToOtherHand(item.id)}
                            aria-label="Duplicate weapon to other hand"
                            title="Duplicate to other hand (dual-wield in both hands)"
                            className="inline-flex items-center gap-1 border border-white/15 bg-white/5 hover:border-red-400/60 hover:bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 hover:text-white cursor-pointer shrink-0"
                          >
                            <Copy className="h-3 w-3" />
                            <span>Dual</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onToggleItemVisible(item.id)}
                            aria-label={item.visible ? 'Hide item' : 'Show item'}
                            className="p-1 text-slate-400 hover:text-white cursor-pointer"
                          >
                            {item.visible ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => props.onRemoveItem(item.id)}
                            aria-label="Remove item"
                            className="p-1 text-slate-400 hover:text-amber-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {props.activeTab === 'socket' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Target Socket Bone</h3>
                  <button
                    type="button"
                    onClick={props.onAutoDetectRightPalm}
                    className="inline-flex items-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-2.5 py-1 text-xs font-medium text-amber-300 transition-colors cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Auto-Detect Right Palm</span>
                  </button>
                </div>

                <div className="rounded-lg border border-white/10 bg-black/25 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Bound Bone</span>
                    <span className="font-mono-tabular font-semibold text-amber-400">
                      {targetBoneInfo?.name ?? 'Root'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Socket Node</span>
                    <input
                      type="text"
                      value={props.socketName}
                      onChange={(e) => props.onChangeSocketName(e.target.value)}
                      className="w-44 rounded border border-white/15 bg-[#0f131d] px-2 py-1 text-xs font-mono-tabular text-white focus:border-amber-500 focus:outline-none"
                      aria-label="Socket node name"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={props.onToggleSkeleton}
                    className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      props.showSkeleton
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Skeleton Overlay: {props.showSkeleton ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={props.onTogglePalmAxes}
                    className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      props.showPalmAxes
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Palm Axes: {props.showPalmAxes ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div className="md:col-span-7 space-y-2 border-t md:border-t-0 md:border-l border-white/10 pt-4 md:pt-0 md:pl-6">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">
                    Rig Hierarchy ({props.bones.length} nodes)
                  </h3>
                  <div className="relative w-52">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={boneSearch}
                      onChange={(e) => setBoneSearch(e.target.value)}
                      placeholder="Filter bones (e.g. palm, hand)..."
                      className="w-full rounded-md border border-white/10 bg-[#0f131d] pl-8 pr-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="max-h-[168px] overflow-y-auto studio-scroll rounded-lg border border-white/10 bg-[#0f131d] p-1.5 space-y-0.5">
                  {filteredBones.map((bone) => {
                    const selected = bone.uuid === props.targetBoneUuid;
                    return (
                      <button
                        key={bone.uuid}
                        type="button"
                        onClick={() => props.onSelectTargetBone(bone.uuid)}
                        style={{ paddingLeft: `${Math.min(bone.depth, 10) * 12 + 8}px` }}
                        className={`w-full flex items-center justify-between rounded px-2 py-1 text-left text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/20 text-amber-300 font-semibold'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="truncate font-mono-tabular">{bone.name}</span>
                        {bone.isRightPalmCandidate && (
                          <span className="text-[11px] text-amber-400/90 shrink-0 ml-2">
                            Right Palm Match
                          </span>
                        )}
                        {!bone.isRightPalmCandidate && bone.isLeftPalmCandidate && (
                          <span className="text-[11px] text-sky-400/90 shrink-0 ml-2">
                            Left Palm Match
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {filteredBones.length === 0 && (
                    <p className="py-4 text-center text-xs text-slate-500">
                      No matching bones found.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {props.activeTab === 'transform' && (
            <div className="space-y-4">
              {/* Top Controls Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => props.onChangeGizmoMode('translate')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                      props.gizmoMode === 'translate'
                        ? 'bg-amber-500 text-[#0b0e15] text-white font-semibold'
                        : 'bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5" />
                    <span>Move (W)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onChangeGizmoMode('rotate')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                      props.gizmoMode === 'rotate'
                        ? 'bg-amber-500 text-[#0b0e15] text-white font-semibold'
                        : 'bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Rotate (E)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onChangeGizmoMode('scale')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                      props.gizmoMode === 'scale'
                        ? 'bg-amber-500 text-[#0b0e15] text-white font-semibold'
                        : 'bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Scale className="h-3.5 w-3.5" />
                    <span>Scale (R)</span>
                  </button>

                  <span className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() =>
                      props.onChangeGizmoSpace(props.gizmoSpace === 'local' ? 'world' : 'local')
                    }
                    className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Space: {props.gizmoSpace === 'local' ? 'Local' : 'World'}
                  </button>
                  <button
                    type="button"
                    onClick={props.onToggleGizmo}
                    className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Gizmo: {props.showGizmo ? 'Shown' : 'Hidden'}
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {GRIP_PRESETS.map((gp) => (
                    <button
                      key={gp.id}
                      type="button"
                      disabled={!activeItem}
                      onClick={() => props.onApplyGripPreset(gp.id)}
                      className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                    >
                      {gp.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!activeItem}
                    onClick={props.onAutoFitActiveItem}
                    className="border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-400/25 disabled:opacity-40 cursor-pointer"
                  >
                    Auto-Fit Size
                  </button>
                  <button
                    type="button"
                    disabled={!activeItem}
                    onClick={() => activeItem && props.onDuplicateItemToOtherHand(activeItem.id)}
                    title="Duplicate active weapon into the opposite hand (dual-wield)"
                    className="inline-flex items-center gap-1 border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Duplicate to Other Hand</span>
                  </button>
                </div>
              </div>

              {!activeItem ? (
                <p className="text-xs text-slate-400 py-2">
                  Select or attach an item in the Files tab to edit its Right Palm socket transform.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Position */}
                  <div className="rounded-lg border border-white/10 bg-[#0f131d] p-3 space-y-2">
                    <span className="text-xs font-medium text-slate-300">Position (m)</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="block space-y-1">
                          <span className="text-[11px] text-slate-500">{axis}</span>
                          <input
                            type="number"
                            step="0.01"
                            value={activeItem.transform.position[idx]}
                            onChange={(e) =>
                              updateTransformAxis('position', idx as 0 | 1 | 2, e.target.value)
                            }
                            className="w-full rounded border border-white/10 bg-[#111622] px-2 py-1 text-xs font-mono-tabular text-white focus:border-amber-500 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Rotation */}
                  <div className="rounded-lg border border-white/10 bg-[#0f131d] p-3 space-y-2">
                    <span className="text-xs font-medium text-slate-300">Rotation (deg)</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="block space-y-1">
                          <span className="text-[11px] text-slate-500">{axis}</span>
                          <input
                            type="number"
                            step="5"
                            value={activeItem.transform.rotationDeg[idx]}
                            onChange={(e) =>
                              updateTransformAxis('rotationDeg', idx as 0 | 1 | 2, e.target.value)
                            }
                            className="w-full rounded border border-white/10 bg-[#111622] px-2 py-1 text-xs font-mono-tabular text-white focus:border-amber-500 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Scale */}
                  <div className="rounded-lg border border-white/10 bg-[#0f131d] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-300">Scale</span>
                      <button
                        type="button"
                        onClick={() =>
                          props.onUpdateActiveTransform({
                            ...activeItem.transform,
                            uniformScale: !activeItem.transform.uniformScale,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        {activeItem.transform.uniformScale ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                        <span>{activeItem.transform.uniformScale ? 'Uniform' : 'Free'}</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="block space-y-1">
                          <span className="text-[11px] text-slate-500">{axis}</span>
                          <input
                            type="number"
                            step="0.05"
                            min="0.001"
                            value={activeItem.transform.scale[idx]}
                            onChange={(e) =>
                              updateTransformAxis('scale', idx as 0 | 1 | 2, e.target.value)
                            }
                            className="w-full rounded border border-white/10 bg-[#111622] px-2 py-1 text-xs font-mono-tabular text-white focus:border-amber-500 focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {props.activeTab === 'fingers' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <Hand className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    Finger grip
                  </h3>
                  {props.fingerHands.length > 1 && (
                    <div className="flex items-center gap-1" role="group" aria-label="Hand">
                      {props.fingerHands.map((h) => (
                        <button
                          key={h.handUuid}
                          type="button"
                          onClick={() => props.onPickFingerHand(h.handUuid)}
                          className={`px-2.5 py-1 text-xs border transition-colors cursor-pointer ${
                            fingerHand?.handUuid === h.handUuid
                              ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                              : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                          }`}
                        >
                          {handLabel(h)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!fingerHand ? (
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {props.items.length === 0
                      ? 'Attach a weapon or prop first, then curl the fingers of the hand holding it.'
                      : 'No finger bones found on the hand holding the prop. Rigs with finger joints (Mixamo, Unity, Unreal, Rigify, Meshy) can be posed here; this character has single-bone hands.'}
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Curls the fingers of{' '}
                      <span className="font-mono-tabular text-amber-300">{fingerHand.handName}</span> around the prop.
                      The grip plays on top of every animation and is baked into the exported GLB.
                      {props.isTempBaked && ' Changes show on the baked preview straight away.'}
                    </p>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {FINGER_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setCurls({ ...preset.curls })}
                          className="px-2.5 py-1 text-xs border border-white/10 bg-white/5 text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCurls({ ...OPEN_CURLS })}
                        className="inline-flex items-center gap-1 border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                      >
                        <Undo2 className="h-3 w-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-[#0f131d] p-3">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-medium text-slate-200 w-16">Grip all</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round(gripAll * 100)}
                          onChange={(e) => setAllCurls(Number(e.target.value) / 100)}
                          className="studio-range flex-1"
                          aria-label="Curl all fingers"
                        />
                        <span className="text-xs font-mono-tabular text-slate-300 w-10 text-right">
                          {Math.round(gripAll * 100)}%
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="md:col-span-7 space-y-2 border-t md:border-t-0 md:border-l border-white/10 pt-4 md:pt-0 md:pl-6">
                <h3 className="text-sm font-semibold text-white">Per finger</h3>
                {FINGER_IDS.map((f) => {
                  const joints = fingerHand?.counts[f] ?? 0;
                  const value = handCurls[f];
                  return (
                    <div key={f} className={`flex items-center gap-3 ${joints ? '' : 'opacity-40'}`}>
                      <span className="text-xs text-slate-300 w-14">{FINGER_LABELS[f]}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={Math.round(value * 100)}
                        disabled={!joints}
                        onChange={(e) => setOneCurl(f, Number(e.target.value) / 100)}
                        className="studio-range flex-1"
                        aria-label={`${FINGER_LABELS[f]} curl`}
                      />
                      <span className="text-xs font-mono-tabular text-slate-300 w-10 text-right">
                        {joints ? `${Math.round(value * 100)}%` : 'none'}
                      </span>
                      <span className="hidden sm:inline text-[11px] font-mono-tabular text-slate-500 w-14 text-right">
                        {joints} {joints === 1 ? 'joint' : 'joints'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {props.activeTab === 'preview' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Animation Playback */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-white">Animation</h3>
                <p className="text-xs text-slate-400">
                  {props.isTempBaked
                    ? 'Playing the baked model: character and props move as one rig, exactly as exported.'
                    : props.isTempBaking
                      ? 'Baking the preview…'
                      : 'Live edit view. Open Preview again to see the baked model.'}
                  {props.fingerHands.length > 0 && (
                    <>
                      {' '}
                      <button
                        type="button"
                        onClick={() => props.onSelectTab('fingers')}
                        className="inline-flex items-center gap-1 font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        <Hand className="h-3 w-3" aria-hidden="true" />
                        Adjust finger grip
                      </button>
                    </>
                  )}
                </p>

                <div className="flex items-center gap-2">
                  <select
                    value={props.activeClipIndex}
                    onChange={(e) => props.onSelectClip(Number(e.target.value))}
                    aria-label="Animation clip"
                    className="flex-1 rounded-md border border-white/15 bg-[#0f131d] px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value={-1}>Bind Pose (T-Pose)</option>
                    {props.clips.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name} ({c.duration.toFixed(2)}s)
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={props.onTogglePlay}
                    disabled={props.activeClipIndex < 0}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 text-[#0b0e15] px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                  >
                    {props.isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Scrubber & Speed */}
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(props.animDuration, 0.01)}
                      step={0.01}
                      value={Math.min(props.animTime, Math.max(props.animDuration, 0.01))}
                      disabled={props.activeClipIndex < 0}
                      onChange={(e) => props.onSeekAnimation(Number(e.target.value))}
                      className="studio-range flex-1"
                      aria-label="Animation timeline"
                    />
                    <span className="text-xs font-mono-tabular text-slate-300 w-24 text-right">
                      {props.animTime.toFixed(2)}s / {props.animDuration.toFixed(2)}s
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Speed</span>
                    <div className="flex items-center gap-1">
                      {[0.25, 0.5, 1, 1.5].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => props.onChangePlaybackSpeed(spd)}
                          className={`px-2 py-0.5 text-xs font-mono-tabular rounded cursor-pointer ${
                            props.playbackSpeed === spd
                              ? 'bg-amber-500/20 text-amber-300 font-semibold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Lighting & Mesh Shading Inspection - folded away (20 Nov: "simplify"); most people never need it */}
              <details className="group space-y-3 border-t md:border-t-0 md:border-l border-white/10 pt-4 md:pt-0 md:pl-6">
                <summary className="cursor-pointer list-none text-sm font-semibold text-white flex items-center gap-2 select-none">
                  <ChevronDown className="h-3.5 w-3.5 text-amber-400 transition-transform -rotate-90 group-open:rotate-0" aria-hidden="true" />
                  View options
                  <span className="text-xs font-normal text-slate-400">lighting, wireframe, grid</span>
                </summary>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">Rig</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'studio', label: 'Neutral Studio' },
                        { id: 'warm-rim', label: 'Warm Rim' },
                        { id: 'technical', label: 'Technical' },
                      ] as const
                    ).map((lp) => (
                      <button
                        key={lp.id}
                        type="button"
                        onClick={() => props.onChangeLightingPreset(lp.id)}
                        className={`px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                          props.lightingPreset === lp.id
                            ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                        }`}
                      >
                        {lp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400 w-16">Exposure</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={props.exposure}
                    onChange={(e) => props.onChangeExposure(Number(e.target.value))}
                    className="studio-range flex-1"
                    aria-label="Tone mapping exposure"
                  />
                  <span className="text-xs font-mono-tabular text-slate-300 w-10 text-right">
                    {props.exposure.toFixed(2)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={props.onToggleAutoRotate}
                    className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      props.autoRotate
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Turntable
                  </button>
                  <button
                    type="button"
                    onClick={props.onToggleWireframe}
                    className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      props.wireframe
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Wireframe
                  </button>
                  <button
                    type="button"
                    onClick={props.onToggleDoubleSided}
                    className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      props.doubleSided
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    2-Sided
                  </button>
                  <button
                    type="button"
                    onClick={props.onToggleGrid}
                    className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                      props.showGrid
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    Floor Grid
                  </button>
                </div>
              </details>
            </div>
          )}

          {props.activeTab === 'export' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-6 space-y-3">
                <h3 className="text-sm font-semibold text-white">Bake & Binary GLB Export</h3>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">Output Filename</span>
                  <input
                    type="text"
                    value={props.exportFilename}
                    onChange={(e) => props.onChangeExportFilename(e.target.value)}
                    className="w-full rounded-md border border-white/15 bg-[#0f131d] px-3 py-1.5 text-xs font-mono-tabular text-white focus:border-amber-500 focus:outline-none"
                  />
                </label>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={props.includeAnimations}
                      onChange={props.onToggleIncludeAnimations}
                      className="accent-red-500"
                    />
                    <span>Preserve character animation clips ({props.clips.length})</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={props.resetToBindPose}
                      onChange={props.onToggleResetToBindPose}
                      className="accent-red-500"
                    />
                    <span>Reset skeleton to bind pose during bake (recommended)</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={props.onVerifyOnly}
                    disabled={props.isExporting}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
                  >
                    <FileCheck2 className="h-3.5 w-3.5 text-amber-400" />
                    <span>Test & Verify</span>
                  </button>
                  <button
                    type="button"
                    onClick={props.onBakeAndExport}
                    disabled={props.isExporting}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 text-[#0b0e15] hover:bg-amber-400 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{props.isExporting ? 'Baking...' : 'Download .glb'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={props.onBakeAndExportZip}
                    disabled={props.isExporting}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 hover:bg-amber-400/25 px-3 py-2 text-xs font-medium text-amber-300 disabled:opacity-50 cursor-pointer"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>Export .zip</span>
                  </button>
                  <a
                    href="/assetbench-palm-bake.zip"
                    download="assetbench-palm-bake.zip"
                    onClick={async (e) => {
                      e.preventDefault();
                      const res = await fetch('/assetbench-palm-bake.zip');
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'assetbench-palm-bake.zip';
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 transition-colors"
                  >
                    <Archive className="h-3.5 w-3.5 text-slate-400" />
                    <span>Download Standalone App (.zip)</span>
                  </a>
                </div>
              </div>

              <div className="md:col-span-6 space-y-3 border-t md:border-t-0 md:border-l border-white/10 pt-4 md:pt-0 md:pl-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Round-Trip GLB Verification</h3>
                  {props.hasLastBakedBuffer && (
                    <button
                      type="button"
                      onClick={props.onLoadLastBakedPreview}
                      className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Inspect Exported GLB in Viewport</span>
                    </button>
                  )}
                </div>

                {!props.verificationReport ? (
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Click <strong className="text-slate-200">Test & Verify GLB</strong> or{' '}
                    <strong className="text-slate-200">Bake & Download .glb</strong> to serialize the character rig, right-palm socket, and attached items, then re-parse the binary buffer through GLTFLoader to confirm integrity.
                  </p>
                ) : props.verificationReport.error ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-red-200">
                    Verification failed: {props.verificationReport.error}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-[#0f131d] p-3 text-xs">
                    <div>
                      <div className="text-slate-500">Status</div>
                      <div className="font-semibold text-emerald-400 mt-0.5">
                        {props.verificationReport.valid ? 'Verified Valid' : 'Invalid'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Binary Size</div>
                      <div className="font-mono-tabular text-white mt-0.5">
                        {(props.verificationReport.byteSize / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Socket Node</div>
                      <div className="font-mono-tabular text-amber-300 truncate mt-0.5">
                        {props.verificationReport.socketFound
                          ? props.verificationReport.socketName
                          : 'Missing'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Meshes</div>
                      <div className="font-mono-tabular text-white mt-0.5">
                        {props.verificationReport.meshCount} ({props.verificationReport.skinnedMeshCount} skinned)
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Bones</div>
                      <div className="font-mono-tabular text-white mt-0.5">
                        {props.verificationReport.boneCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Animations</div>
                      <div className="font-mono-tabular text-white mt-0.5">
                        {props.verificationReport.animationCount} clips
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
