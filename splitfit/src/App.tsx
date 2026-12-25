import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { User } from 'firebase/auth';
import { BottomDock } from './components/BottomDock';
import { SendEmailModal, type EmailZipTarget } from './components/SendEmailModal';
import { SplitterViewport, type ViewportHandle } from './components/SplitterViewport';
import { TopBar } from './components/TopBar';
import {
  getCachedGmailToken,
  initGmailAuth,
  sendZipViaGmail,
  signInWithGoogleForGmail,
  signOutGmail,
} from './services/gmailAuth';
import {
  buildPartsZipBytes,
  downloadPartsZip,
  downloadSinglePart,
} from './three/exportPipeline';
import {
  autoPlaceFittingsForIslands,
  buildPlaneFrame,
  buildWatertightCappedPart,
  makeSolidFillMesh,
  measureGeometryDimensions,
  minDistanceToLoops,
  pointInPolygon,
  sliceGeometryByPlane,
} from './three/meshSplitter';
import {
  createSampleModel,
  loadRunestoneGuardian,
  parseModelFile,
  scaleGeometryFromRaw,
} from './three/sampleModels';
import type {
  CutGizmoMode,
  CutOperation,
  CutterShape,
  ExportFormat,
  FittingStyle,
  GizmoTarget,
  ImportUnit,
  LightingPreset,
  ModelStats,
  PushFitFitting,
  SampleModelId,
  SplitPart,
  SplitterTab,
  ToleranceMode,
} from './types/splitter';

const PART_COLORS = [
  '#94A3B8',
  '#F59E0B',
  '#38BDF8',
  '#34D399',
  '#FB7185',
  '#A78BFA',
];

const SAMPLE_LABELS: Record<SampleModelId, string> = {
  guardian: 'Runestone Guardian',
  helmet: 'Knight Helm',
  bracket: 'Flanged Bracket',
  obelisk: 'Hex Obelisk',
};

interface UndoSnapshot {
  parts: SplitPart[];
  cutOperations: CutOperation[];
  selectedPartId: string | null;
  selectedFittingId: string | null;
}

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
}

function makeInitialPart(name: string, geo: THREE.BufferGeometry): SplitPart {
  const dims = measureGeometryDimensions(geo);
  const posAttr = geo.attributes.position;
  return {
    id: `part-${Date.now().toString(36)}`,
    name,
    colorHex: PART_COLORS[0],
    visible: true,
    geometry: geo,
    triangleCount: Math.floor((posAttr?.count ?? 0) / 3),
    dimensionsMm: dims,
    explodeOffsetDir: [0, 0, 0],
  };
}

export default function App() {
  const viewportRef = useRef<ViewportHandle | null>(null);

  // Studio UI State
  const [activeTab, setActiveTab] = useState<SplitterTab>('cut');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Model & Parts State
  const [selectedSample, setSelectedSample] = useState<SampleModelId | null>('guardian');
  const [rawUploadedGeo, setRawUploadedGeo] = useState<THREE.BufferGeometry | null>(null);
  const [importUnit, setImportUnit] = useState<ImportUnit>('mm');
  const [modelStats, setModelStats] = useState<ModelStats>({
    name: SAMPLE_LABELS.guardian,
    source: 'sample',
    rawUnit: 'mm',
    triangleCount: 0,
    dimensionsMm: [0, 0, 0],
  });

  const [parts, setParts] = useState<SplitPart[]>([]);
  const [cutOperations, setCutOperations] = useState<CutOperation[]>([]);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [selectedFittingId, setSelectedFittingId] = useState<string | null>(null);

  // Cut Plane State
  const [showCutPlane, setShowCutPlane] = useState<boolean>(true);
  const [cutPlanePoint, setCutPlanePoint] = useState<[number, number, number]>([0, 58, 0]);
  const [cutPlaneNormal, setCutPlaneNormal] = useState<[number, number, number]>([0, 1, 0]);
  const [cutPlaneSizeMm, setCutPlaneSizeMm] = useState<number>(170);
  const [cutterShape, setCutterShape] = useState<CutterShape>('plane');
  const [boundedCut, setBoundedCut] = useState<boolean>(false);
  const [cutAllParts, setCutAllParts] = useState<boolean>(true);
  const [cutGizmoMode, setCutGizmoMode] = useState<CutGizmoMode>('translate');
  const [gizmoTarget, setGizmoTarget] = useState<GizmoTarget>('cut');
  const [explodeMm, setExplodeMm] = useState<number>(0);

  // Push-Fit & Shrinkage Defaults (0.25mm shrinkage compensation by default)
  const [shrinkageMm, setShrinkageMm] = useState<number>(0.25);
  const [toleranceMode, setToleranceMode] = useState<ToleranceMode>('expand-socket');
  const [fittingStyle, setFittingStyle] = useState<FittingStyle>('ribbed');
  const [fittingDiameterMm, setFittingDiameterMm] = useState<number>(8);
  const [fittingDepthMm, setFittingDepthMm] = useState<number>(10);
  const [autoCountPerIsland, setAutoCountPerIsland] = useState<number>(2);
  const [clickToAddFitting, setClickToAddFitting] = useState<boolean>(false);

  // Viewport Inspection State
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [xrayMode, setXrayMode] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [exposure, setExposure] = useState<number>(1.05);
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('studio');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('stl');

  // Gmail / Email Modal State
  const [emailModalOpen, setEmailModalOpen] = useState<boolean>(false);
  const [gmailUser, setGmailUser] = useState<User | null>(null);
  const [hasGmailToken, setHasGmailToken] = useState<boolean>(false);
  const [isSigningInGmail, setIsSigningInGmail] = useState<boolean>(false);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initialize Gmail auth listener
  useEffect(() => {
    return initGmailAuth(
      (user, token) => {
        setGmailUser(user);
        setHasGmailToken(Boolean(token));
      },
      () => {
        setGmailUser(null);
        setHasGmailToken(false);
      },
    );
  }, []);

  const disposeUnusedUndoGeometries = useCallback(
    (snapshots: UndoSnapshot[], keepGeos: Set<THREE.BufferGeometry>) => {
      for (const snap of snapshots) {
        for (const p of snap.parts) {
          if (!keepGeos.has(p.geometry)) {
            p.geometry.dispose();
          }
        }
      }
    },
    [],
  );

  const frameGeometry = useCallback((geo: THREE.BufferGeometry) => {
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    if (!box) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 20);
    window.requestAnimationFrame(() => {
      viewportRef.current?.frameModel(maxDim, center);
    });
  }, []);

  const loadSample = useCallback(
    async (id: SampleModelId) => {
      let geo: THREE.BufferGeometry;
      if (id === 'guardian') {
        showToast('Loading Runestone Guardian 3D model…', 'info');
        try {
          geo = await loadRunestoneGuardian();
        } catch {
          geo = createSampleModel('helmet');
        }
      } else {
        geo = createSampleModel(id);
      }
      const part = makeInitialPart(SAMPLE_LABELS[id], geo);
      const keep = new Set([geo]);

      setParts((prev) => {
        for (const p of prev) {
          if (!keep.has(p.geometry)) p.geometry.dispose();
        }
        return [part];
      });
      setUndoStack((prev) => {
        disposeUnusedUndoGeometries(prev, keep);
        return [];
      });
      setRawUploadedGeo((prev) => {
        if (prev) prev.dispose();
        return null;
      });
      setSelectedSample(id);
      setImportUnit('mm');
      setCutOperations([]);
      setSelectedPartId(part.id);
      setSelectedFittingId(null);
      setExplodeMm(0);
      setShowCutPlane(true);
      setClickToAddFitting(false);

      geo.computeBoundingBox();
      const center = geo.boundingBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3(0, 50, 0);
      setCutPlanePoint([
        Number(center.x.toFixed(1)),
        Number(center.y.toFixed(1)),
        Number(center.z.toFixed(1)),
      ]);
      setCutPlaneNormal([0, 1, 0]);

      setModelStats({
        name: SAMPLE_LABELS[id],
        source: 'sample',
        rawUnit: 'mm',
        triangleCount: part.triangleCount,
        dimensionsMm: part.dimensionsMm,
      });

      frameGeometry(geo);
    },
    [disposeUnusedUndoGeometries, frameGeometry, showToast],
  );

  const handleClearModel = useCallback(() => {
    setParts((prev) => {
      for (const p of prev) p.geometry.dispose();
      return [];
    });
    setUndoStack((prev) => {
      disposeUnusedUndoGeometries(prev, new Set());
      return [];
    });
    setRawUploadedGeo((prev) => {
      if (prev) prev.dispose();
      return null;
    });
    setSelectedSample(null);
    setCutOperations([]);
    setSelectedPartId(null);
    setSelectedFittingId(null);
    setExplodeMm(0);
    setClickToAddFitting(false);
    setModelStats({
      name: 'No Model Loaded',
      source: 'upload',
      rawUnit: 'mm',
      triangleCount: 0,
      dimensionsMm: [0, 0, 0],
    });
    showToast('Model removed — drop a .GLB, .STL or .OBJ file onto the print bed', 'info');
  }, [disposeUnusedUndoGeometries, showToast]);

  const handleRemovePart = useCallback(
    (partId: string) => {
      setParts((prev) => {
        const target = prev.find((p) => p.id === partId);
        if (target) target.geometry.dispose();
        const next = prev.filter((p) => p.id !== partId);
        if (next.length === 0) {
          setSelectedSample(null);
          setCutOperations([]);
          setSelectedPartId(null);
          setSelectedFittingId(null);
          setModelStats({
            name: 'No Model Loaded',
            source: 'upload',
            rawUnit: 'mm',
            triangleCount: 0,
            dimensionsMm: [0, 0, 0],
          });
        } else if (selectedPartId === partId) {
          setSelectedPartId(next[0].id);
        }
        return next;
      });
    },
    [selectedPartId],
  );

  const handleTransformSelectedPart = useCallback(
    (
      partId: string,
      deltaPos: [number, number, number],
      deltaQuat: [number, number, number, number],
      pivot: [number, number, number],
    ) => {
      const m = new THREE.Matrix4()
        .makeTranslation(pivot[0] + deltaPos[0], pivot[1] + deltaPos[1], pivot[2] + deltaPos[2])
        .multiply(
          new THREE.Matrix4().makeRotationFromQuaternion(
            new THREE.Quaternion(deltaQuat[0], deltaQuat[1], deltaQuat[2], deltaQuat[3]),
          ),
        )
        .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));

      setParts((prev) =>
        prev.map((p) => {
          if (p.id !== partId) return p;
          const nextGeo = p.geometry.clone();
          nextGeo.applyMatrix4(m);
          nextGeo.computeVertexNormals();
          nextGeo.computeBoundingBox();
          nextGeo.computeBoundingSphere();
          p.geometry.dispose();
          const dims = measureGeometryDimensions(nextGeo);
          return {
            ...p,
            geometry: nextGeo,
            dimensionsMm: dims,
            cutRecord: undefined,
          };
        }),
      );
    },
    [],
  );

  const handleCenterSelectedPart = useCallback(() => {
    setParts((prev) => {
      const targetId = selectedPartId ?? prev[0]?.id;
      if (!targetId) return prev;
      return prev.map((p) => {
        if (p.id !== targetId) return p;
        const nextGeo = p.geometry.clone();
        nextGeo.computeBoundingBox();
        const box = nextGeo.boundingBox;
        if (box) {
          const cx = (box.min.x + box.max.x) * 0.5;
          const cz = (box.min.z + box.max.z) * 0.5;
          nextGeo.translate(-cx, -box.min.y, -cz);
          nextGeo.computeVertexNormals();
          nextGeo.computeBoundingBox();
          nextGeo.computeBoundingSphere();
        }
        p.geometry.dispose();
        const dims = measureGeometryDimensions(nextGeo);
        return { ...p, geometry: nextGeo, dimensionsMm: dims, cutRecord: undefined };
      });
    });
    showToast('Model centered and dropped to print bed (Y = 0)', 'info');
  }, [selectedPartId, showToast]);

  const handleMakeSolidSelectedPart = useCallback(() => {
    const target = parts.find((p) => p.id === selectedPartId) ?? parts[0];
    if (!target) return;
    const { geometry: filledGeo, holesFilled, addedTriangles } = makeSolidFillMesh(target.geometry);
    if (holesFilled === 0) {
      filledGeo.dispose();
      showToast(`${target.name} is already solid / watertight (0 open holes found)`, 'success');
      return;
    }
    const dims = measureGeometryDimensions(filledGeo);
    const triCount = Math.floor((filledGeo.attributes.position?.count ?? 0) / 3);
    setParts((prev) =>
      prev.map((p) => {
        if (p.id !== target.id) return p;
        p.geometry.dispose();
        return {
          ...p,
          geometry: filledGeo,
          triangleCount: triCount,
          dimensionsMm: dims,
          cutRecord: undefined,
        };
      }),
    );
    setModelStats((prev) => ({ ...prev, triangleCount: triCount, dimensionsMm: dims }));
    showToast(
      `Made solid: sealed ${holesFilled} open hole${holesFilled === 1 ? '' : 's'} (+${addedTriangles} cap tris) — original surface untouched`,
      'success',
    );
  }, [parts, selectedPartId, showToast]);

  // Load Runestone Guardian on mount
  useEffect(() => {
    void loadSample('guardian');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Upload .GLB, .GLTF, .STL or .OBJ file
  const handleUploadModelFile = useCallback(
    async (file: File) => {
      try {
        const { geometry: rawGeo, suggestedUnit } = await parseModelFile(file);
        const scaledGeo = scaleGeometryFromRaw(rawGeo, suggestedUnit);
        const cleanName = file.name.replace(/\.(glb|gltf|stl|obj)$/i, '') || 'Uploaded Model';
        const part = makeInitialPart(cleanName, scaledGeo);
        const keep = new Set([scaledGeo]);

        setParts((prev) => {
          for (const p of prev) {
            if (!keep.has(p.geometry)) p.geometry.dispose();
          }
          return [part];
        });
        setUndoStack((prev) => {
          disposeUnusedUndoGeometries(prev, keep);
          return [];
        });
        setRawUploadedGeo((prev) => {
          if (prev) prev.dispose();
          return rawGeo;
        });

        setSelectedSample(null);
        setImportUnit(suggestedUnit);
        setCutOperations([]);
        setSelectedPartId(part.id);
        setSelectedFittingId(null);
        setExplodeMm(0);
        setShowCutPlane(true);
        setClickToAddFitting(false);

        scaledGeo.computeBoundingBox();
        const center =
          scaledGeo.boundingBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3(0, 50, 0);
        setCutPlanePoint([
          Number(center.x.toFixed(1)),
          Number(center.y.toFixed(1)),
          Number(center.z.toFixed(1)),
        ]);
        setCutPlaneNormal([0, 1, 0]);

        setModelStats({
          name: cleanName,
          source: 'upload',
          rawUnit: suggestedUnit,
          triangleCount: part.triangleCount,
          dimensionsMm: part.dimensionsMm,
        });

        frameGeometry(scaledGeo);
        showToast(
          `Loaded ${file.name} (${part.dimensionsMm.join('×')} mm, units: ${suggestedUnit})`,
          'success',
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to parse model file.', 'error');
      }
    },
    [disposeUnusedUndoGeometries, frameGeometry, showToast],
  );

  // Change import unit on unsplit uploaded model
  const handleChangeImportUnit = useCallback(
    (unit: ImportUnit) => {
      if (parts.length > 1) {
        showToast('Reset to whole model before changing import units.', 'info');
        return;
      }
      if (!rawUploadedGeo) {
        setImportUnit(unit);
        return;
      }
      const scaledGeo = scaleGeometryFromRaw(rawUploadedGeo, unit);
      const part = makeInitialPart(modelStats.name, scaledGeo);
      setParts((prev) => {
        for (const p of prev) p.geometry.dispose();
        return [part];
      });
      setImportUnit(unit);
      setSelectedPartId(part.id);
      scaledGeo.computeBoundingBox();
      const center =
        scaledGeo.boundingBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3(0, 50, 0);
      setCutPlanePoint([
        Number(center.x.toFixed(1)),
        Number(center.y.toFixed(1)),
        Number(center.z.toFixed(1)),
      ]);
      setModelStats((prev) => ({
        ...prev,
        rawUnit: unit,
        dimensionsMm: part.dimensionsMm,
        triangleCount: part.triangleCount,
      }));
      frameGeometry(scaledGeo);
    },
    [frameGeometry, modelStats.name, parts.length, rawUploadedGeo, showToast],
  );

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) ?? parts[0] ?? null,
    [parts, selectedPartId],
  );

  // Live slice preview(s) while Cut Plane is visible (supports cutting all visible parts or just selected part)
  const slicePreviews = useMemo(() => {
    if (!showCutPlane || parts.length === 0) return [];
    const p0 = new THREE.Vector3(...cutPlanePoint);
    const n = new THREE.Vector3(...cutPlaneNormal);
    if (n.lengthSq() < 1e-6) return [];
    const targets = cutAllParts
      ? parts.filter((p) => p.visible)
      : selectedPart
        ? [selectedPart]
        : [];
    const out: { part: SplitPart; result: ReturnType<typeof sliceGeometryByPlane> }[] = [];
    for (const part of targets) {
      const result = sliceGeometryByPlane(part.geometry, p0, n, {
        shape: cutterShape,
        sizeMm: cutPlaneSizeMm,
        bounded: boundedCut,
      });
      if (result.posTris.length > 0 && result.negTris.length > 0 && result.islands.length > 0) {
        out.push({ part, result });
      }
    }
    return out;
  }, [
    showCutPlane,
    parts,
    cutAllParts,
    selectedPart,
    cutPlanePoint,
    cutPlaneNormal,
    cutterShape,
    cutPlaneSizeMm,
    boundedCut,
  ]);

  const previewIslands = useMemo(
    () => slicePreviews.flatMap((sp) => sp.result.islands),
    [slicePreviews],
  );

  const previewFittings = useMemo(() => {
    if (previewIslands.length === 0) return [];
    return autoPlaceFittingsForIslands(previewIslands, {
      countPerIsland: autoCountPerIsland,
      diameterMm: fittingDiameterMm,
      depthMm: fittingDepthMm,
      shrinkageMm,
      style: fittingStyle,
      toleranceMode,
      cutId: 'preview',
    });
  }, [
    previewIslands,
    autoCountPerIsland,
    fittingDiameterMm,
    fittingDepthMm,
    shrinkageMm,
    fittingStyle,
    toleranceMode,
  ]);

  // Active cut operation owning the selected part (or most recent cut)
  const activeCutId = useMemo(() => {
    if (selectedPart?.cutRecord?.cutId) return selectedPart.cutRecord.cutId;
    return cutOperations[cutOperations.length - 1]?.id ?? null;
  }, [selectedPart, cutOperations]);

  const activeFittings = useMemo(() => {
    if (!activeCutId) return [];
    return cutOperations.find((c) => c.id === activeCutId)?.fittings ?? [];
  }, [activeCutId, cutOperations]);

  const allFittings = useMemo(
    () => cutOperations.flatMap((c) => c.fittings),
    [cutOperations],
  );

  // Rebuild parts geometry for a given cutId when fittings change
  const applyUpdatedCutFittings = useCallback(
    (targetCutId: string, updatedFittings: PushFitFitting[]) => {
      setCutOperations((prev) =>
        prev.map((op) => (op.id === targetCutId ? { ...op, fittings: updatedFittings } : op)),
      );

      setParts((prevParts) => {
        const undoGeos = new Set<THREE.BufferGeometry>();
        for (const snap of undoStack) {
          for (const sp of snap.parts) undoGeos.add(sp.geometry);
        }

        return prevParts.map((part) => {
          const rec = part.cutRecord;
          if (!rec || rec.cutId !== targetCutId) return part;

          const frame = {
            p0: rec.planePoint,
            normal: rec.planeNormal,
            uAxis: rec.uAxis,
            vAxis: rec.vAxis,
          };
          const nextGeo = buildWatertightCappedPart(
            rec.baseTris,
            rec.islands,
            frame,
            rec.side,
            updatedFittings,
          );
          if (!undoGeos.has(part.geometry)) {
            part.geometry.dispose();
          }
          const triCount = Math.floor((nextGeo.attributes.position?.count ?? 0) / 3);
          return {
            ...part,
            geometry: nextGeo,
            triangleCount: triCount,
            dimensionsMm: measureGeometryDimensions(nextGeo),
          };
        });
      });
    },
    [undoStack],
  );

  // Execute Split across all intersected target parts (supports unlimited sequential multi-cuts)
  const handleSplitNow = useCallback(() => {
    if (slicePreviews.length === 0) {
      showToast('Move the cut plane so it intersects the model cleanly.', 'error');
      return;
    }

    const batchStamp = Date.now().toString(36);
    const newCutOps: CutOperation[] = [];
    const replacements = new Map<string, [SplitPart, SplitPart]>();
    let totalFittings = 0;
    let colorCursor = parts.length;
    let firstNewPartId: string | null = null;
    let firstNewFittingId: string | null = null;

    slicePreviews.forEach(({ part, result }, sIdx) => {
      const cutId = `cut-${batchStamp}-${sIdx}`;
      const fittings = autoPlaceFittingsForIslands(result.islands, {
        countPerIsland: autoCountPerIsland,
        diameterMm: fittingDiameterMm,
        depthMm: fittingDepthMm,
        shrinkageMm,
        style: fittingStyle,
        toleranceMode,
        cutId,
      });
      totalFittings += fittings.length;
      if (!firstNewFittingId && fittings[0]) firstNewFittingId = fittings[0].id;

      const posGeo = buildWatertightCappedPart(
        result.posTris,
        result.islands,
        result.frame,
        'pos',
        fittings,
      );
      const negGeo = buildWatertightCappedPart(
        result.negTris,
        result.islands,
        result.frame,
        'neg',
        fittings,
      );

      const parentDir = new THREE.Vector3(...part.explodeOffsetDir);
      const posDir = parentDir.clone().add(result.frame.normal);
      if (posDir.lengthSq() < 1e-4) posDir.copy(result.frame.normal);
      else posDir.normalize();

      const negDir = parentDir.clone().addScaledVector(result.frame.normal, -1);
      if (negDir.lengthSq() < 1e-4) negDir.copy(result.frame.normal).negate();
      else negDir.normalize();

      const posColor = part.colorHex;
      const negColor = PART_COLORS[colorCursor++ % PART_COLORS.length];

      const baseName = part.name.replace(/ \([A-Z0-9]+\)$/, '');
      const posPart: SplitPart = {
        id: `${cutId}-pos`,
        name: `${baseName} (A)`,
        colorHex: posColor,
        visible: true,
        geometry: posGeo,
        triangleCount: Math.floor((posGeo.attributes.position?.count ?? 0) / 3),
        dimensionsMm: measureGeometryDimensions(posGeo),
        explodeOffsetDir: [posDir.x, posDir.y, posDir.z],
        cutRecord: {
          cutId,
          side: 'pos',
          baseTris: result.posTris,
          islands: result.islands,
          planePoint: result.frame.p0.clone(),
          planeNormal: result.frame.normal.clone(),
          uAxis: result.frame.uAxis.clone(),
          vAxis: result.frame.vAxis.clone(),
        },
      };

      const negPart: SplitPart = {
        id: `${cutId}-neg`,
        name: `${baseName} (B)`,
        colorHex: negColor,
        visible: true,
        geometry: negGeo,
        triangleCount: Math.floor((negGeo.attributes.position?.count ?? 0) / 3),
        dimensionsMm: measureGeometryDimensions(negGeo),
        explodeOffsetDir: [negDir.x, negDir.y, negDir.z],
        cutRecord: {
          cutId,
          side: 'neg',
          baseTris: result.negTris,
          islands: result.islands,
          planePoint: result.frame.p0.clone(),
          planeNormal: result.frame.normal.clone(),
          uAxis: result.frame.uAxis.clone(),
          vAxis: result.frame.vAxis.clone(),
        },
      };

      if (!firstNewPartId) firstNewPartId = posPart.id;
      replacements.set(part.id, [posPart, negPart]);

      newCutOps.push({
        id: cutId,
        planePoint: [result.frame.p0.x, result.frame.p0.y, result.frame.p0.z],
        planeNormal: [result.frame.normal.x, result.frame.normal.y, result.frame.normal.z],
        uAxis: [result.frame.uAxis.x, result.frame.uAxis.y, result.frame.uAxis.z],
        vAxis: [result.frame.vAxis.x, result.frame.vAxis.y, result.frame.vAxis.z],
        fittings,
      });
    });

    setUndoStack((prev) => [
      ...prev,
      {
        parts,
        cutOperations,
        selectedPartId,
        selectedFittingId,
      },
    ]);

    const nextParts: SplitPart[] = [];
    for (const p of parts) {
      const rep = replacements.get(p.id);
      if (rep) nextParts.push(rep[0], rep[1]);
      else nextParts.push(p);
    }

    setCutOperations((prev) => [...prev, ...newCutOps]);
    setParts(nextParts);

    if (firstNewPartId) setSelectedPartId(firstNewPartId);
    setSelectedFittingId(firstNewFittingId);
    setShowCutPlane(false);
    setExplodeMm((prev) => (prev < 12 ? 22 : prev));
    showToast(
      `Cut complete: now ${nextParts.length} parts (${totalFittings} push-fit fittings). Click "+ Another Cut" to split further.`,
      'success',
    );
  }, [
    autoCountPerIsland,
    cutOperations,
    fittingDepthMm,
    fittingDiameterMm,
    fittingStyle,
    parts,
    selectedFittingId,
    selectedPartId,
    shrinkageMm,
    showToast,
    slicePreviews,
    toleranceMode,
  ]);

  const handleStartAnotherCut = useCallback(() => {
    setExplodeMm(0);
    setGizmoTarget('cut');
    setShowCutPlane(true);
    const absY = Math.abs(cutPlaneNormal[1]);
    const absX = Math.abs(cutPlaneNormal[0]);
    if (absY >= 0.7) setCutPlaneNormal([1, 0, 0]);
    else if (absX >= 0.7) setCutPlaneNormal([0, 0, 1]);
    else setCutPlaneNormal([0, 1, 0]);
    showToast('Cut plane ready — drag or rotate to place your next cut', 'info');
  }, [cutPlaneNormal, showToast]);

  const handleUndoSplit = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevSnap = undoStack[undoStack.length - 1];
    const keep = new Set(prevSnap.parts.map((p) => p.geometry));
    for (const s of undoStack.slice(0, -1)) {
      for (const p of s.parts) keep.add(p.geometry);
    }

    setParts((curParts) => {
      for (const p of curParts) {
        if (!keep.has(p.geometry)) p.geometry.dispose();
      }
      return prevSnap.parts;
    });
    setCutOperations(prevSnap.cutOperations);
    setSelectedPartId(prevSnap.selectedPartId);
    setSelectedFittingId(prevSnap.selectedFittingId);
    setUndoStack((prev) => prev.slice(0, -1));
    setClickToAddFitting(false);
    if (prevSnap.parts.length === 1) {
      setExplodeMm(0);
      setShowCutPlane(true);
    }
    showToast('Reverted last split.', 'info');
  }, [showToast, undoStack]);

  const handleResetModel = useCallback(() => {
    if (selectedSample) {
      loadSample(selectedSample);
      return;
    }
    if (rawUploadedGeo) {
      const scaledGeo = scaleGeometryFromRaw(rawUploadedGeo, importUnit);
      const part = makeInitialPart(modelStats.name, scaledGeo);
      const keep = new Set([scaledGeo]);
      setParts((prev) => {
        for (const p of prev) {
          if (!keep.has(p.geometry)) p.geometry.dispose();
        }
        return [part];
      });
      setUndoStack((prev) => {
        disposeUnusedUndoGeometries(prev, keep);
        return [];
      });
      setCutOperations([]);
      setSelectedPartId(part.id);
      setSelectedFittingId(null);
      setExplodeMm(0);
      setShowCutPlane(true);
      setClickToAddFitting(false);
      showToast('Reset to unsplit whole model.', 'info');
    }
  }, [
    disposeUnusedUndoGeometries,
    importUnit,
    loadSample,
    modelStats.name,
    rawUploadedGeo,
    selectedSample,
    showToast,
  ]);

  // Fitting property updaters (live update active cut parts)
  const updateActiveCutFittings = useCallback(
    (updater: (fittings: PushFitFitting[]) => PushFitFitting[]) => {
      if (!activeCutId) return;
      const op = cutOperations.find((c) => c.id === activeCutId);
      if (!op) return;
      const nextFittings = updater(op.fittings);
      applyUpdatedCutFittings(activeCutId, nextFittings);
    },
    [activeCutId, applyUpdatedCutFittings, cutOperations],
  );

  const handleChangeShrinkageMm = useCallback(
    (val: number) => {
      setShrinkageMm(val);
      updateActiveCutFittings((list) => list.map((f) => ({ ...f, shrinkageMm: val })));
    },
    [updateActiveCutFittings],
  );

  const handleChangeToleranceMode = useCallback(
    (mode: ToleranceMode) => {
      setToleranceMode(mode);
      updateActiveCutFittings((list) => list.map((f) => ({ ...f, toleranceMode: mode })));
    },
    [updateActiveCutFittings],
  );

  const handleChangeFittingStyle = useCallback(
    (style: FittingStyle) => {
      setFittingStyle(style);
      updateActiveCutFittings((list) => list.map((f) => ({ ...f, style })));
    },
    [updateActiveCutFittings],
  );

  const handleChangeFittingDiameterMm = useCallback(
    (dia: number) => {
      setFittingDiameterMm(dia);
      updateActiveCutFittings((list) => list.map((f) => ({ ...f, diameterMm: dia })));
    },
    [updateActiveCutFittings],
  );

  const handleChangeFittingDepthMm = useCallback(
    (depth: number) => {
      setFittingDepthMm(depth);
      updateActiveCutFittings((list) => list.map((f) => ({ ...f, depthMm: depth })));
    },
    [updateActiveCutFittings],
  );

  const handleChangeAutoCountPerIsland = useCallback(
    (count: number) => {
      setAutoCountPerIsland(count);
      if (!activeCutId) return;
      const ownerPart = parts.find((p) => p.cutRecord?.cutId === activeCutId);
      if (!ownerPart?.cutRecord) return;
      const regen = autoPlaceFittingsForIslands(ownerPart.cutRecord.islands, {
        countPerIsland: count,
        diameterMm: fittingDiameterMm,
        depthMm: fittingDepthMm,
        shrinkageMm,
        style: fittingStyle,
        toleranceMode,
        cutId: activeCutId,
      });
      setSelectedFittingId(regen[0]?.id ?? null);
      applyUpdatedCutFittings(activeCutId, regen);
    },
    [
      activeCutId,
      applyUpdatedCutFittings,
      fittingDepthMm,
      fittingDiameterMm,
      fittingStyle,
      parts,
      shrinkageMm,
      toleranceMode,
    ],
  );

  const handleReAutoPlaceFittings = useCallback(() => {
    handleChangeAutoCountPerIsland(autoCountPerIsland);
  }, [autoCountPerIsland, handleChangeAutoCountPerIsland]);

  const handleFlipSelectedFitting = useCallback(() => {
    if (!selectedFittingId) return;
    updateActiveCutFittings((list) =>
      list.map((f) =>
        f.id === selectedFittingId ? { ...f, maleOnPosSide: !f.maleOnPosSide } : f,
      ),
    );
  }, [selectedFittingId, updateActiveCutFittings]);

  const handleFlipAllActiveFittings = useCallback(() => {
    updateActiveCutFittings((list) =>
      list.map((f) => ({ ...f, maleOnPosSide: !f.maleOnPosSide })),
    );
  }, [updateActiveCutFittings]);

  const handleDeleteFitting = useCallback(
    (id: string) => {
      updateActiveCutFittings((list) => list.filter((f) => f.id !== id));
      if (selectedFittingId === id) setSelectedFittingId(null);
    },
    [selectedFittingId, updateActiveCutFittings],
  );

  const handleAddFittingAtWorldPoint = useCallback(
    (worldPoint: THREE.Vector3) => {
      if (!activeCutId) return;
      const ownerPart = parts.find((p) => p.cutRecord?.cutId === activeCutId);
      const rec = ownerPart?.cutRecord;
      if (!rec) return;

      const rel = worldPoint.clone().sub(rec.planePoint);
      const u = rel.dot(rec.uAxis);
      const v = rel.dot(rec.vAxis);
      const pt = { x: u, y: v };

      const targetIsland =
        rec.islands.find((isl) => pointInPolygon(pt, isl.outer)) ?? rec.islands[0];
      if (!targetIsland) {
        showToast('Clicked outside the cut cross-section face.', 'error');
        return;
      }

      const clearance = minDistanceToLoops(pt, targetIsland.outer, targetIsland.holes);
      const maxAllowed = Math.max(2.0, (clearance - shrinkageMm - 0.5) * 2);
      if (maxAllowed < 2.5) {
        showToast('Too close to cut edge — click closer to the center of the cut face.', 'error');
        return;
      }

      const safeDia = Number(Math.min(fittingDiameterMm, maxAllowed).toFixed(2));
      const newFit: PushFitFitting = {
        id: `${activeCutId}-fit-${Date.now().toString(36)}`,
        islandId: targetIsland.id,
        u: Number(u.toFixed(2)),
        v: Number(v.toFixed(2)),
        diameterMm: safeDia,
        depthMm: fittingDepthMm,
        shrinkageMm,
        style: fittingStyle,
        toleranceMode,
        maleOnPosSide: true,
      };

      updateActiveCutFittings((list) => [...list, newFit]);
      setSelectedFittingId(newFit.id);
      setClickToAddFitting(false);
      showToast(`Added ${safeDia.toFixed(1)} mm ${fittingStyle} fitting.`, 'success');
    },
    [
      activeCutId,
      fittingDepthMm,
      fittingDiameterMm,
      fittingStyle,
      parts,
      shrinkageMm,
      showToast,
      toleranceMode,
      updateActiveCutFittings,
    ],
  );

  // Cut plane axis presets & scrubber
  const handlePresetCutAxis = useCallback(
    (axis: 'y' | 'x' | 'z') => {
      setShowCutPlane(true);
      const target = selectedPart ?? parts[0];
      let center = new THREE.Vector3(0, 50, 0);
      if (target) {
        target.geometry.computeBoundingBox();
        if (target.geometry.boundingBox) {
          center = target.geometry.boundingBox.getCenter(new THREE.Vector3());
        }
      }
      setCutPlanePoint([
        Number(center.x.toFixed(1)),
        Number(center.y.toFixed(1)),
        Number(center.z.toFixed(1)),
      ]);
      if (axis === 'y') setCutPlaneNormal([0, 1, 0]);
      else if (axis === 'x') setCutPlaneNormal([1, 0, 0]);
      else setCutPlaneNormal([0, 0, 1]);
    },
    [parts, selectedPart],
  );

  const handleChangeCutOffset = useCallback(
    (val: number) => {
      setShowCutPlane(true);
      const absX = Math.abs(cutPlaneNormal[0]);
      const absY = Math.abs(cutPlaneNormal[1]);
      const absZ = Math.abs(cutPlaneNormal[2]);
      const idx = absY >= absX && absY >= absZ ? 1 : absX >= absZ ? 0 : 2;
      setCutPlanePoint((prev) => {
        const next: [number, number, number] = [...prev];
        next[idx] = val;
        return next;
      });
    },
    [cutPlaneNormal],
  );

  const handleSelectTab = useCallback((tab: SplitterTab) => {
    setActiveTab(tab);
    setDockCollapsed(false);
    if (tab === 'cut') {
      setShowCutPlane(true);
      setClickToAddFitting(false);
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'w' || e.key === 'W') {
        setCutGizmoMode('translate');
      } else if (e.key === 'e' || e.key === 'E') {
        setCutGizmoMode('rotate');
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.key === 'Enter' && activeTab === 'cut' && showCutPlane) {
        handleSplitNow();
      } else if (e.key === 'Escape') {
        setClickToAddFitting(false);
        setEmailModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, handleSplitNow, showCutPlane]);

  // Export handlers
  const handleExportSinglePart = useCallback(
    (partId: string) => {
      const part = parts.find((p) => p.id === partId);
      if (!part) return;
      const filename = downloadSinglePart(part, exportFormat);
      showToast(`Exported ${filename}`, 'success');
    },
    [exportFormat, parts, showToast],
  );

  const handleExportAllZip = useCallback(() => {
    if (parts.length === 0) return;
    const filename = downloadPartsZip(modelStats.name, parts, allFittings, exportFormat);
    showToast(`Exported ${filename} (${parts.length} parts + tolerance manifest)`, 'success');
  }, [allFittings, exportFormat, modelStats.name, parts, showToast]);

  // Gmail handlers
  const handleGoogleSignIn = useCallback(async () => {
    setIsSigningInGmail(true);
    try {
      const { user, accessToken } = await signInWithGoogleForGmail();
      setGmailUser(user);
      setHasGmailToken(Boolean(accessToken));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Sign-In failed.', 'error');
    } finally {
      setIsSigningInGmail(false);
    }
  }, [showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    await signOutGmail();
    setGmailUser(null);
    setHasGmailToken(false);
  }, []);

  const handleSendEmailConfirmed = useCallback(
    async ({
      to,
      subject,
      target,
    }: {
      to: string;
      subject: string;
      target: EmailZipTarget;
    }) => {
      let attachmentFilename: string;
      let attachmentBytes: Uint8Array;
      let bodyText: string;

      if (target === 'app-source') {
        const res = await fetch('/splitfit-app.zip');
        if (!res.ok) {
          throw new Error('Could not fetch splitfit-app.zip bundle.');
        }
        attachmentFilename = 'splitfit-app.zip';
        attachmentBytes = new Uint8Array(await res.arrayBuffer());
        bodyText =
          'Attached is the Model Splitter 3D push-fit web app source package (splitfit-app.zip).';
      } else {
        const built = buildPartsZipBytes(modelStats.name, parts, allFittings, exportFormat);
        attachmentFilename = built.zipFilename;
        attachmentBytes = built.bytes;
        bodyText = [
          `Attached is your Model Splitter 3D assembly package (${attachmentFilename}).`,
          '',
          `Model: ${modelStats.name}`,
          `Parts: ${parts.length} (${exportFormat.toUpperCase()})`,
          `Push-Fit Shrinkage Allowance: ${shrinkageMm.toFixed(2)} mm (${toleranceMode})`,
          `Fittings Included: ${allFittings.length}`,
        ].join('\n');
      }

      await sendZipViaGmail({
        to,
        subject,
        bodyText,
        attachmentFilename,
        attachmentBytes,
      });
      showToast(`Emailed ${attachmentFilename} to ${to}`, 'success');
    },
    [
      allFittings,
      exportFormat,
      modelStats.name,
      parts,
      shrinkageMm,
      showToast,
      toleranceMode,
    ],
  );

  const bundleFilename = useMemo(() => {
    const base =
      modelStats.name
        .replace(/\.(stl|obj)$/i, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_') || 'split_assembly';
    return `${base}_split_${exportFormat}.zip`;
  }, [exportFormat, modelStats.name]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0e15] text-[#f1f5f9] select-none">
      {/* Full-Bleed Real-Time 3D Print Bed Viewport */}
      <SplitterViewport
        ref={viewportRef}
        parts={parts}
        selectedPartId={selectedPart?.id ?? null}
        explodeMm={explodeMm}
        showCutPlane={showCutPlane}
        cutPlanePoint={cutPlanePoint}
        cutPlaneNormal={cutPlaneNormal}
        cutPlaneSizeMm={cutPlaneSizeMm}
        cutterShape={cutterShape}
        cutGizmoMode={cutGizmoMode}
        gizmoTarget={gizmoTarget}
        previewIslands={previewIslands}
        previewFittings={previewFittings}
        activeFittings={activeFittings}
        selectedFittingId={selectedFittingId}
        clickToAddFitting={clickToAddFitting}
        wireframe={wireframe}
        xrayMode={xrayMode}
        showGrid={showGrid}
        autoRotate={autoRotate}
        exposure={exposure}
        lightingPreset={lightingPreset}
        onCutPlaneTransform={(pt, norm) => {
          setCutPlanePoint(pt);
          setCutPlaneNormal(norm);
        }}
        onTransformSelectedPart={handleTransformSelectedPart}
        onSelectPart={(id) => {
          setSelectedPartId(id);
          const part = parts.find((p) => p.id === id);
          if (part?.cutRecord) {
            const firstFit = cutOperations.find((c) => c.id === part.cutRecord?.cutId)?.fittings[0];
            if (firstFit) setSelectedFittingId(firstFit.id);
          }
        }}
        onSelectFitting={(id) => {
          setSelectedFittingId(id);
          setActiveTab('fittings');
          setDockCollapsed(false);
        }}
        onAddFittingAtWorldPoint={handleAddFittingAtWorldPoint}
        onDropFiles={(fileList) => {
          const file = fileList[0];
          if (file) void handleUploadModelFile(file);
        }}
      />

      {/* Top Studio Bar */}
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        modelStats={modelStats}
        partCount={parts.length}
        fittingCount={allFittings.length}
        shrinkageMm={shrinkageMm}
        onExportZip={handleExportAllZip}
      />

      {/* Transient Non-Blocking Feedback Banner */}
      {toast && (
        <div
          role="status"
          className={`pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-30 rounded-lg border px-4 py-2 text-xs font-medium shadow-xl ${
            toast.tone === 'error'
              ? 'border-rose-500/50 bg-[#1a1017] text-rose-200'
              : toast.tone === 'success'
                ? 'border-emerald-400/50 bg-[#0d1c19] text-emerald-300'
                : 'border-[#222c42] bg-[#111622] text-[#f1f5f9]'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Collapsible Bottom Inspector Dock */}
      <BottomDock
        activeTab={activeTab}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        modelStats={modelStats}
        selectedSample={selectedSample}
        importUnit={importUnit}
        canChangeUnit={parts.length <= 1 && rawUploadedGeo !== null}
        onChangeImportUnit={handleChangeImportUnit}
        onSelectSample={loadSample}
        onUploadModelFile={handleUploadModelFile}
        parts={parts}
        selectedPartId={selectedPart?.id ?? null}
        onSelectPart={(id) => setSelectedPartId(id)}
        onTogglePartVisibility={(id) =>
          setParts((prev) =>
            prev.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p)),
          )
        }
        canUndo={undoStack.length > 0}
        onUndoSplit={handleUndoSplit}
        onResetModel={handleResetModel}
        onClearModel={handleClearModel}
        onRemovePart={handleRemovePart}
        onCenterSelectedPart={handleCenterSelectedPart}
        onMakeSolidSelectedPart={handleMakeSolidSelectedPart}
        gizmoTarget={gizmoTarget}
        onChangeGizmoTarget={setGizmoTarget}
        showCutPlane={showCutPlane}
        onToggleShowCutPlane={() => setShowCutPlane((v) => !v)}
        cutPlanePoint={cutPlanePoint}
        cutPlaneNormal={cutPlaneNormal}
        cutPlaneSizeMm={cutPlaneSizeMm}
        onChangeCutPlaneSizeMm={setCutPlaneSizeMm}
        cutterShape={cutterShape}
        onChangeCutterShape={(shape) => {
          setCutterShape(shape);
          if (shape !== 'plane') setBoundedCut(true);
        }}
        boundedCut={boundedCut}
        onToggleBoundedCut={() => setBoundedCut((v) => !v)}
        cutAllParts={cutAllParts}
        onToggleCutAllParts={() => setCutAllParts((v) => !v)}
        cutGizmoMode={cutGizmoMode}
        onChangeCutGizmoMode={setCutGizmoMode}
        onPresetCutAxis={handlePresetCutAxis}
        onChangeCutOffset={handleChangeCutOffset}
        previewIslandCount={previewIslands.length}
        previewFittingCount={previewFittings.length}
        canSplitNow={Boolean(showCutPlane && slicePreviews.length > 0)}
        onSplitNow={handleSplitNow}
        onStartAnotherCut={handleStartAnotherCut}
        explodeMm={explodeMm}
        onChangeExplodeMm={setExplodeMm}
        shrinkageMm={shrinkageMm}
        onChangeShrinkageMm={handleChangeShrinkageMm}
        toleranceMode={toleranceMode}
        onChangeToleranceMode={handleChangeToleranceMode}
        fittingStyle={fittingStyle}
        onChangeFittingStyle={handleChangeFittingStyle}
        fittingDiameterMm={fittingDiameterMm}
        onChangeFittingDiameterMm={handleChangeFittingDiameterMm}
        fittingDepthMm={fittingDepthMm}
        onChangeFittingDepthMm={handleChangeFittingDepthMm}
        autoCountPerIsland={autoCountPerIsland}
        onChangeAutoCountPerIsland={handleChangeAutoCountPerIsland}
        activeFittings={activeFittings}
        selectedFittingId={selectedFittingId}
        onSelectFitting={setSelectedFittingId}
        clickToAddFitting={clickToAddFitting}
        onToggleClickToAddFitting={() => setClickToAddFitting((v) => !v)}
        onReAutoPlaceFittings={handleReAutoPlaceFittings}
        onFlipSelectedFitting={handleFlipSelectedFitting}
        onFlipAllActiveFittings={handleFlipAllActiveFittings}
        onDeleteFitting={handleDeleteFitting}
        wireframe={wireframe}
        onToggleWireframe={() => setWireframe((v) => !v)}
        xrayMode={xrayMode}
        onToggleXray={() => setXrayMode((v) => !v)}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((v) => !v)}
        autoRotate={autoRotate}
        onToggleAutoRotate={() => setAutoRotate((v) => !v)}
        exposure={exposure}
        onChangeExposure={setExposure}
        lightingPreset={lightingPreset}
        onChangeLightingPreset={setLightingPreset}
        onReframeCamera={() => {
          if (selectedPart) frameGeometry(selectedPart.geometry);
        }}
        exportFormat={exportFormat}
        onChangeExportFormat={setExportFormat}
        onExportSinglePart={handleExportSinglePart}
        onExportAllZip={handleExportAllZip}
        onOpenEmailModal={() => {
          setHasGmailToken(Boolean(getCachedGmailToken()));
          setEmailModalOpen(true);
        }}
      />

      {/* Gmail ZIP Sender Modal */}
      <SendEmailModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        user={gmailUser}
        hasToken={hasGmailToken}
        isSigningIn={isSigningInGmail}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        defaultRecipient="SamWallis1349@gmail.com"
        bundleFilename={bundleFilename}
        onSendConfirmed={handleSendEmailConfirmed}
      />
    </div>
  );
}
