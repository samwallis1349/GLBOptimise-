import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildPlaneFrame } from '../three/meshSplitter';
import type {
  CutGizmoMode,
  CutIsland,
  CutterShape,
  GizmoTarget,
  LightingPreset,
  PushFitFitting,
  SplitPart,
} from '../types/splitter';

export interface ViewportHandle {
  frameModel: (boundsSizeMm: number, center: THREE.Vector3) => void;
}

interface SplitterViewportProps {
  parts: SplitPart[];
  selectedPartId: string | null;
  explodeMm: number;

  // Cut plane state
  showCutPlane: boolean;
  cutPlanePoint: [number, number, number];
  cutPlaneNormal: [number, number, number];
  cutPlaneSizeMm: number;
  cutterShape: CutterShape;
  cutGizmoMode: CutGizmoMode;
  gizmoTarget: GizmoTarget;
  previewIslands: CutIsland[];
  previewFittings: PushFitFitting[];

  // Existing split fittings for inspection & clicking
  activeFittings: PushFitFitting[];
  selectedFittingId: string | null;
  clickToAddFitting: boolean;

  // Rendering options
  wireframe: boolean;
  xrayMode: boolean;
  showGrid: boolean;
  autoRotate: boolean;
  exposure: number;
  lightingPreset: LightingPreset;

  // Callbacks
  onCutPlaneTransform: (point: [number, number, number], normal: [number, number, number]) => void;
  onTransformSelectedPart: (
    partId: string,
    deltaPos: [number, number, number],
    deltaQuat: [number, number, number, number],
    pivot: [number, number, number],
  ) => void;
  onSelectPart: (partId: string) => void;
  onSelectFitting: (fittingId: string) => void;
  onAddFittingAtWorldPoint: (worldPoint: THREE.Vector3) => void;
  onDropFiles: (files: FileList) => void;
}

function buildCutterGeometries(shape: CutterShape, sizeMm: number) {
  const s = Math.max(20, sizeMm);
  const r = s * 0.5;
  let borderPts: THREE.Vector3[];
  let fillGeo: THREE.BufferGeometry;

  if (shape === 'circle') {
    const segs = 48;
    borderPts = [];
    for (let i = 0; i < segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      borderPts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    fillGeo = new THREE.CircleGeometry(r, segs);
  } else if (shape === 'hex') {
    borderPts = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      borderPts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    fillGeo = new THREE.CircleGeometry(r, 6);
  } else if (shape === 'oval') {
    const segs = 48;
    const rx = r;
    const ry = r * 0.62;
    const shape2D = new THREE.Shape();
    borderPts = [];
    for (let i = 0; i < segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      borderPts.push(new THREE.Vector3(x, y, 0));
      if (i === 0) shape2D.moveTo(x, y);
      else shape2D.lineTo(x, y);
    }
    shape2D.closePath();
    fillGeo = new THREE.ShapeGeometry(shape2D);
  } else if (shape === 'blade') {
    const hw = r;
    const hh = r * 0.52;
    borderPts = [
      new THREE.Vector3(-hw, -hh, 0),
      new THREE.Vector3(hw, -hh, 0),
      new THREE.Vector3(hw, hh, 0),
      new THREE.Vector3(-hw, hh, 0),
    ];
    fillGeo = new THREE.PlaneGeometry(s, s * 0.52);
  } else {
    borderPts = [
      new THREE.Vector3(-r, -r, 0),
      new THREE.Vector3(r, -r, 0),
      new THREE.Vector3(r, r, 0),
      new THREE.Vector3(-r, r, 0),
    ];
    fillGeo = new THREE.PlaneGeometry(s, s);
  }

  return {
    fillGeo,
    borderGeo: new THREE.BufferGeometry().setFromPoints(borderPts),
  };
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const SplitterViewport = forwardRef<ViewportHandle, SplitterViewportProps>(
  function SplitterViewport(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [isDragOver, setIsDragOver] = useState(false);

    const propsRef = useRef(props);
    propsRef.current = props;

    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      orbitControls: OrbitControls;
      transformControls: TransformControls;
      partsGroup: THREE.Group;
      partMeshMap: Map<string, { mesh: THREE.Mesh; dir: THREE.Vector3; currentExplode: number }>;
      cutPlaneAnchor: THREE.Group;
      modelGizmoAnchor: THREE.Group;
      modelDragOrigin: { pos: THREE.Vector3; quat: THREE.Quaternion; partId: string | null };
      cutPlaneMesh: THREE.Mesh;
      cutPlaneBorder: THREE.LineLoop;
      contourPreviewGroup: THREE.Group;
      fittingMarkersGroup: THREE.Group;
      gridHelper: THREE.GridHelper;
      groundDisc: THREE.Mesh;
      keyLight: THREE.DirectionalLight;
      fillLight: THREE.HemisphereLight;
      rimLight: THREE.DirectionalLight;
      camTransition: {
        active: boolean;
        targetPos: THREE.Vector3;
        targetLook: THREE.Vector3;
      };
    } | null>(null);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = propsRef.current.exposure;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);

      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => setContextLost(false);
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#0b0e15');
      scene.fog = new THREE.FogExp2('#0b0e15', 0.00055);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      const aspect = (container.clientWidth || 1280) / (container.clientHeight || 720);
      const camera = new THREE.PerspectiveCamera(42, aspect, 1, 5000);
      camera.position.set(145, 130, 210);

      const orbitControls = new OrbitControls(camera, renderer.domElement);
      orbitControls.enableDamping = !isSoftwareGl;
      orbitControls.dampingFactor = 0.07;
      orbitControls.target.set(0, 58, 0);
      orbitControls.minDistance = 20;
      orbitControls.maxDistance = 2200;
      orbitControls.maxPolarAngle = Math.PI * 0.56;

      const transformControls = new TransformControls(camera, renderer.domElement);
      transformControls.setSize(0.75);
      transformControls.setMode(propsRef.current.cutGizmoMode);
      scene.add(transformControls.getHelper());

      // Lighting Rig
      const fillLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
      scene.add(fillLight);

      const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
      keyLight.position.set(180, 280, 220);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 20;
      keyLight.shadow.camera.far = 1000;
      keyLight.shadow.camera.left = -160;
      keyLight.shadow.camera.right = 160;
      keyLight.shadow.camera.top = 180;
      keyLight.shadow.camera.bottom = -120;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.1);
      rimLight.position.set(-180, 140, -200);
      scene.add(rimLight);

      // Print Bed Disc & 220mm Millimeter Grid (10mm minor squares)
      const groundGeo = new THREE.CircleGeometry(340, 64);
      const groundMat = new THREE.MeshStandardMaterial({
        color: 0x0f131d,
        roughness: 0.9,
        metalness: 0.1,
      });
      const groundDisc = new THREE.Mesh(groundGeo, groundMat);
      groundDisc.rotation.x = -Math.PI / 2;
      groundDisc.position.y = -0.4;
      groundDisc.receiveShadow = true;
      scene.add(groundDisc);

      const gridHelper = new THREE.GridHelper(240, 24, 0x334155, 0x1c2334);
      gridHelper.position.y = -0.1;
      scene.add(gridHelper);

      const partsGroup = new THREE.Group();
      scene.add(partsGroup);

      // Interactive Cut Plane Visual
      const cutPlaneAnchor = new THREE.Group();
      const planeSize = 170;
      const cutPlaneGeo = new THREE.PlaneGeometry(planeSize, planeSize);
      const cutPlaneMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const cutPlaneMesh = new THREE.Mesh(cutPlaneGeo, cutPlaneMat);
      cutPlaneAnchor.add(cutPlaneMesh);

      const borderPts = [
        new THREE.Vector3(-planeSize / 2, -planeSize / 2, 0),
        new THREE.Vector3(planeSize / 2, -planeSize / 2, 0),
        new THREE.Vector3(planeSize / 2, planeSize / 2, 0),
        new THREE.Vector3(-planeSize / 2, planeSize / 2, 0),
      ];
      const cutPlaneBorder = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(borderPts),
        new THREE.LineBasicMaterial({ color: 0xf59e0b }),
      );
      cutPlaneAnchor.add(cutPlaneBorder);
      scene.add(cutPlaneAnchor);

      const modelGizmoAnchor = new THREE.Group();
      scene.add(modelGizmoAnchor);

      const contourPreviewGroup = new THREE.Group();
      scene.add(contourPreviewGroup);

      const fittingMarkersGroup = new THREE.Group();
      scene.add(fittingMarkersGroup);

      const state = {
        renderer,
        scene,
        camera,
        orbitControls,
        transformControls,
        partsGroup,
        partMeshMap: new Map<
          string,
          { mesh: THREE.Mesh; dir: THREE.Vector3; currentExplode: number }
        >(),
        cutPlaneAnchor,
        modelGizmoAnchor,
        modelDragOrigin: {
          pos: new THREE.Vector3(),
          quat: new THREE.Quaternion(),
          partId: null as string | null,
        },
        cutPlaneMesh,
        cutPlaneBorder,
        contourPreviewGroup,
        fittingMarkersGroup,
        gridHelper,
        groundDisc,
        keyLight,
        fillLight,
        rimLight,
        camTransition: {
          active: false,
          targetPos: new THREE.Vector3(),
          targetLook: new THREE.Vector3(),
        },
      };
      engineRef.current = state;

      transformControls.attach(cutPlaneAnchor);

      const onOrbitStart = () => {
        state.camTransition.active = false;
      };
      orbitControls.addEventListener('start', onOrbitStart);

      const onDraggingChanged = (e: { value: unknown }) => {
        orbitControls.enabled = !e.value;
        if (e.value) state.camTransition.active = false;
      };
      transformControls.addEventListener('dragging-changed', onDraggingChanged);

      let lastPlaneEmit = 0;
      const emitCutPlane = () => {
        const pos = cutPlaneAnchor.position;
        const normal = new THREE.Vector3(0, 0, 1)
          .applyQuaternion(cutPlaneAnchor.quaternion)
          .normalize();
        propsRef.current.onCutPlaneTransform(
          [
            Number(pos.x.toFixed(2)),
            Number(pos.y.toFixed(2)),
            Number(pos.z.toFixed(2)),
          ],
          [
            Number(normal.x.toFixed(4)),
            Number(normal.y.toFixed(4)),
            Number(normal.z.toFixed(4)),
          ],
        );
      };

      const applyModelLivePreview = () => {
        const orig = state.modelDragOrigin;
        if (!orig.partId) return;
        const entry = state.partMeshMap.get(orig.partId);
        if (!entry) return;
        const dPos = modelGizmoAnchor.position.clone().sub(orig.pos);
        const dQuat = modelGizmoAnchor.quaternion.clone();
        const basePos = entry.dir.clone().multiplyScalar(entry.currentExplode);
        // Rotate around pivot (orig.pos): p' = pivot + dQuat*(p - pivot) + dPos
        const rotatedOffset = orig.pos.clone().negate().applyQuaternion(dQuat).add(orig.pos);
        entry.mesh.position.copy(basePos).add(rotatedOffset).add(dPos);
        entry.mesh.quaternion.copy(dQuat);
      };

      const commitModelTransform = () => {
        const orig = state.modelDragOrigin;
        if (!orig.partId) return;
        const dPos = modelGizmoAnchor.position.clone().sub(orig.pos);
        const dQuat = modelGizmoAnchor.quaternion.clone();
        const moved = dPos.lengthSq() > 1e-6 || Math.abs(dQuat.w) < 0.999999;
        const entry = state.partMeshMap.get(orig.partId);
        if (entry) {
          entry.mesh.position.copy(entry.dir).multiplyScalar(entry.currentExplode);
          entry.mesh.quaternion.identity();
        }
        if (moved) {
          propsRef.current.onTransformSelectedPart(
            orig.partId,
            [dPos.x, dPos.y, dPos.z],
            [dQuat.x, dQuat.y, dQuat.z, dQuat.w],
            [orig.pos.x, orig.pos.y, orig.pos.z],
          );
        }
      };

      const onTcChange = () => {
        if (!transformControls.dragging) return;
        if (propsRef.current.gizmoTarget === 'model') {
          applyModelLivePreview();
          return;
        }
        const now = performance.now();
        if (now - lastPlaneEmit > 45) {
          lastPlaneEmit = now;
          emitCutPlane();
        }
      };
      const onTcMouseUp = () => {
        if (propsRef.current.gizmoTarget === 'model') {
          commitModelTransform();
        } else {
          emitCutPlane();
        }
      };
      transformControls.addEventListener('objectChange', onTcChange);
      transformControls.addEventListener('mouseUp', onTcMouseUp);

      // Click Raycasting for selecting parts, selecting fittings, or click-to-add fitting on cut face
      const raycaster = new THREE.Raycaster();
      const mouse = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };

      const onPointerUp = (e: PointerEvent) => {
        const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (moved > 5 || transformControls.dragging) return;

        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);

        // 1. Check fitting markers first
        if (fittingMarkersGroup.visible && fittingMarkersGroup.children.length > 0) {
          const markerHits = raycaster.intersectObjects(fittingMarkersGroup.children, true);
          if (markerHits.length > 0) {
            const fitId = markerHits[0].object.userData.fittingId as string | undefined;
            if (fitId) {
              propsRef.current.onSelectFitting(fitId);
              return;
            }
          }
        }

        // 2. Check parts
        const partMeshes = Array.from(state.partMeshMap.values()).map((v) => v.mesh);
        const hits = raycaster.intersectObjects(partMeshes, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const partId = hit.object.userData.partId as string | undefined;
          if (propsRef.current.clickToAddFitting && partId) {
            // Undo explode offset before projecting hit point to cut plane
            const entry = state.partMeshMap.get(partId);
            const rawWorldPoint = hit.point.clone();
            if (entry) {
              rawWorldPoint.addScaledVector(entry.dir, -entry.currentExplode);
            }
            propsRef.current.onAddFittingAtWorldPoint(rawWorldPoint);
          } else if (partId) {
            propsRef.current.onSelectPart(partId);
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth || 1280;
        const h = container.clientHeight || 720;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      let frameId = 0;
      let disposed = false;
      const clock = new THREE.Clock();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const s = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (s === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function tick() {
        if (disposed) return;
        const delta = Math.min(clock.getDelta(), 0.1);
        const p = propsRef.current;

        // Smooth damped exploded assembly separation
        for (const entry of state.partMeshMap.values()) {
          entry.currentExplode = THREE.MathUtils.damp(
            entry.currentExplode,
            p.explodeMm,
            10,
            delta,
          );
          entry.mesh.position.copy(entry.dir).multiplyScalar(entry.currentExplode);
        }

        if (state.camTransition.active) {
          camera.position.x = THREE.MathUtils.damp(
            camera.position.x,
            state.camTransition.targetPos.x,
            7,
            delta,
          );
          camera.position.y = THREE.MathUtils.damp(
            camera.position.y,
            state.camTransition.targetPos.y,
            7,
            delta,
          );
          camera.position.z = THREE.MathUtils.damp(
            camera.position.z,
            state.camTransition.targetPos.z,
            7,
            delta,
          );
          orbitControls.target.x = THREE.MathUtils.damp(
            orbitControls.target.x,
            state.camTransition.targetLook.x,
            7,
            delta,
          );
          orbitControls.target.y = THREE.MathUtils.damp(
            orbitControls.target.y,
            state.camTransition.targetLook.y,
            7,
            delta,
          );
          orbitControls.target.z = THREE.MathUtils.damp(
            orbitControls.target.z,
            state.camTransition.targetLook.z,
            7,
            delta,
          );

          if (
            camera.position.distanceTo(state.camTransition.targetPos) < 0.25 &&
            orbitControls.target.distanceTo(state.camTransition.targetLook) < 0.25
          ) {
            state.camTransition.active = false;
          }
        }

        orbitControls.autoRotate = !isSoftwareGl && p.autoRotate && !transformControls.dragging;
        orbitControls.autoRotateSpeed = 1.4;
        orbitControls.update();

        renderer.render(scene, camera);

        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        orbitControls.removeEventListener('start', onOrbitStart);
        transformControls.removeEventListener('dragging-changed', onDraggingChanged);
        transformControls.removeEventListener('objectChange', onTcChange);
        transformControls.removeEventListener('mouseUp', onTcMouseUp);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        transformControls.detach();
        transformControls.dispose();
        orbitControls.dispose();
        envTexture.dispose();
        groundGeo.dispose();
        groundMat.dispose();
        cutPlaneGeo.dispose();
        cutPlaneMat.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        engineRef.current = null;
      };
    }, []);

    // Rebuild part meshes when parts list / materials / wireframe / selection change
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      const prevExplodes = new Map<string, number>();
      for (const [id, entry] of eng.partMeshMap.entries()) {
        prevExplodes.set(id, entry.currentExplode);
        // Geometry is owned and disposed by SplitPart state
        (entry.mesh.material as THREE.Material).dispose();
      }
      eng.partsGroup.clear();
      eng.partMeshMap.clear();

      for (const part of props.parts) {
        const isSelected = part.id === props.selectedPartId;
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(part.colorHex),
          roughness: 0.44,
          metalness: 0.08,
          wireframe: props.wireframe,
          transparent: props.xrayMode,
          opacity: props.xrayMode ? 0.55 : 1,
          emissive: isSelected && props.parts.length > 1 ? new THREE.Color(0x3a2400) : new THREE.Color(0x000000),
          side: THREE.FrontSide,
        });
        const mesh = new THREE.Mesh(part.geometry, mat);
        mesh.name = part.name;
        mesh.visible = part.visible;
        mesh.castShadow = !props.xrayMode;
        mesh.receiveShadow = true;
        mesh.userData.partId = part.id;

        const dir = new THREE.Vector3(
          part.explodeOffsetDir[0],
          part.explodeOffsetDir[1],
          part.explodeOffsetDir[2],
        );
        const curExp = prevExplodes.get(part.id) ?? props.explodeMm;
        mesh.position.copy(dir).multiplyScalar(curExp);

        eng.partsGroup.add(mesh);
        eng.partMeshMap.set(part.id, { mesh, dir, currentExplode: curExp });
      }
    }, [props.parts, props.selectedPartId, props.wireframe, props.xrayMode]);

    // Sync Cut Plane position/orientation & live contour / fitting preview
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      eng.cutPlaneAnchor.visible = props.showCutPlane && props.parts.length > 0;
      eng.transformControls.setMode(props.cutGizmoMode);

      if (props.gizmoTarget === 'model') {
        const selPart =
          props.parts.find((p) => p.id === props.selectedPartId) ?? props.parts[0] ?? null;
        if (selPart) {
          if (!eng.transformControls.dragging) {
            selPart.geometry.computeBoundingBox();
            const center = selPart.geometry.boundingBox
              ? selPart.geometry.boundingBox.getCenter(new THREE.Vector3())
              : new THREE.Vector3();
            eng.modelGizmoAnchor.position.copy(center);
            eng.modelGizmoAnchor.quaternion.identity();
            eng.modelDragOrigin = {
              pos: center.clone(),
              quat: new THREE.Quaternion(),
              partId: selPart.id,
            };
          }
          if (eng.transformControls.object !== eng.modelGizmoAnchor) {
            eng.transformControls.attach(eng.modelGizmoAnchor);
          }
          eng.transformControls.getHelper().visible = true;
        } else {
          eng.transformControls.getHelper().visible = false;
        }
      } else {
        if (eng.transformControls.object !== eng.cutPlaneAnchor) {
          eng.transformControls.attach(eng.cutPlaneAnchor);
        }
        eng.transformControls.getHelper().visible = props.showCutPlane && props.parts.length > 0;
      }

      if (!eng.transformControls.dragging) {
        eng.cutPlaneAnchor.position.set(
          props.cutPlanePoint[0],
          props.cutPlanePoint[1],
          props.cutPlanePoint[2],
        );
        const targetNormal = new THREE.Vector3(
          props.cutPlaneNormal[0],
          props.cutPlaneNormal[1],
          props.cutPlaneNormal[2],
        ).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          targetNormal,
        );
        eng.cutPlaneAnchor.quaternion.copy(q);
      }

      // Clear & rebuild live cut contour + auto-placed push-fit ghost previews
      eng.contourPreviewGroup.clear();
      eng.contourPreviewGroup.visible = props.showCutPlane;

      if (props.showCutPlane && props.previewIslands.length > 0) {
        const frame = buildPlaneFrame(
          new THREE.Vector3(...props.cutPlanePoint),
          new THREE.Vector3(...props.cutPlaneNormal),
        );

        const lineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
        for (const island of props.previewIslands) {
          const pts3D = island.outer.map((pt) =>
            frame.p0
              .clone()
              .addScaledVector(frame.uAxis, pt.x)
              .addScaledVector(frame.vAxis, pt.y),
          );
          const loop = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(pts3D),
            lineMat,
          );
          loop.renderOrder = 10;
          eng.contourPreviewGroup.add(loop);
        }

        // Preview fitting pins on cut plane
        for (const f of props.previewFittings) {
          const r = f.diameterMm * 0.5;
          const pinGeo = new THREE.CylinderGeometry(r, r, f.depthMm, 16);
          const pinMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            wireframe: true,
          });
          const pinMesh = new THREE.Mesh(pinGeo, pinMat);
          const pos3D = frame.p0
            .clone()
            .addScaledVector(frame.uAxis, f.u)
            .addScaledVector(frame.vAxis, f.v);
          pinMesh.position.copy(pos3D);
          pinMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), frame.normal);
          eng.contourPreviewGroup.add(pinMesh);
        }
      }
    }, [
      props.showCutPlane,
      props.cutPlanePoint,
      props.cutPlaneNormal,
      props.cutGizmoMode,
      props.gizmoTarget,
      props.parts,
      props.selectedPartId,
      props.previewIslands,
      props.previewFittings,
    ]);

    // Sync cut plane shape & size dynamically
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const { fillGeo, borderGeo } = buildCutterGeometries(props.cutterShape, props.cutPlaneSizeMm);
      eng.cutPlaneMesh.geometry.dispose();
      eng.cutPlaneBorder.geometry.dispose();
      eng.cutPlaneMesh.geometry = fillGeo;
      eng.cutPlaneBorder.geometry = borderGeo;
    }, [props.cutterShape, props.cutPlaneSizeMm]);

    // Sync clickable fitting markers on active cut parts
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      eng.fittingMarkersGroup.clear();
      const selectedPart = props.parts.find((p) => p.id === props.selectedPartId);
      const cutRec = selectedPart?.cutRecord;

      if (!cutRec || props.activeFittings.length === 0) {
        eng.fittingMarkersGroup.visible = false;
        return;
      }

      eng.fittingMarkersGroup.visible = true;
      const explodeVec = new THREE.Vector3(
        selectedPart.explodeOffsetDir[0],
        selectedPart.explodeOffsetDir[1],
        selectedPart.explodeOffsetDir[2],
      ).multiplyScalar(props.explodeMm);

      for (const f of props.activeFittings) {
        const isSel = f.id === props.selectedFittingId;
        const pos3D = cutRec.planePoint
          .clone()
          .addScaledVector(cutRec.uAxis, f.u)
          .addScaledVector(cutRec.vAxis, f.v)
          .add(explodeVec);

        const ringGeo = new THREE.TorusGeometry(f.diameterMm * 0.55, 0.55, 8, 24);
        const ringMat = new THREE.MeshBasicMaterial({
          color: isSel ? 0xf59e0b : 0x38bdf8,
          depthTest: false,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(pos3D);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), cutRec.planeNormal);
        ring.renderOrder = 25;
        ring.userData.fittingId = f.id;
        eng.fittingMarkersGroup.add(ring);
      }
    }, [
      props.parts,
      props.selectedPartId,
      props.activeFittings,
      props.selectedFittingId,
      props.explodeMm,
    ]);

    // Sync lighting, grid, exposure
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      eng.gridHelper.visible = props.showGrid;
      eng.renderer.toneMappingExposure = props.exposure;

      if (props.lightingPreset === 'studio') {
        eng.scene.background = new THREE.Color('#0b0e15');
        (eng.scene.fog as THREE.FogExp2).color.set('#0b0e15');
        eng.keyLight.color.setHex(0xfff1dc);
        eng.keyLight.intensity = 2.1;
        eng.fillLight.color.setHex(0xdbeafe);
        eng.fillLight.groundColor.setHex(0x1e293b);
        eng.fillLight.intensity = 0.75;
        eng.rimLight.color.setHex(0x93c5fd);
        eng.rimLight.intensity = 1.1;
      } else if (props.lightingPreset === 'warm-rim') {
        eng.scene.background = new THREE.Color('#110F10');
        (eng.scene.fog as THREE.FogExp2).color.set('#110F10');
        eng.keyLight.color.setHex(0xffedd5);
        eng.keyLight.intensity = 1.9;
        eng.fillLight.color.setHex(0x94a3b8);
        eng.fillLight.groundColor.setHex(0x271e1b);
        eng.fillLight.intensity = 0.55;
        eng.rimLight.color.setHex(0xf59e0b);
        eng.rimLight.intensity = 2.1;
      } else {
        eng.scene.background = new THREE.Color('#131922');
        (eng.scene.fog as THREE.FogExp2).color.set('#131922');
        eng.keyLight.color.setHex(0xffffff);
        eng.keyLight.intensity = 1.85;
        eng.fillLight.color.setHex(0xf1f5f9);
        eng.fillLight.groundColor.setHex(0x334155);
        eng.fillLight.intensity = 1.0;
        eng.rimLight.color.setHex(0x38bdf8);
        eng.rimLight.intensity = 1.1;
      }
    }, [props.showGrid, props.exposure, props.lightingPreset]);

    useImperativeHandle(ref, () => ({
      frameModel: (boundsSizeMm: number, center: THREE.Vector3) => {
        const eng = engineRef.current;
        if (!eng) return;
        const dist = Math.max(boundsSizeMm * 1.75, 45);
        eng.camTransition.targetLook.copy(center);
        eng.camTransition.targetPos.set(
          center.x + dist * 0.72,
          center.y + dist * 0.52,
          center.z + dist * 0.95,
        );
        eng.camTransition.active = true;

        // Adapt shadow frustum & grid scale cleanly
        const s = Math.max(boundsSizeMm / 120, 0.3);
        eng.keyLight.position.set(180 * s, 280 * s, 220 * s);
        eng.keyLight.shadow.camera.left = -160 * s;
        eng.keyLight.shadow.camera.right = 160 * s;
        eng.keyLight.shadow.camera.top = 180 * s;
        eng.keyLight.shadow.camera.bottom = -120 * s;
        eng.keyLight.shadow.camera.far = 1200 * s;
        eng.keyLight.shadow.camera.updateProjectionMatrix();

        eng.cutPlaneAnchor.scale.setScalar(Math.max(boundsSizeMm / 120, 0.5));
        eng.orbitControls.minDistance = Math.max(5, boundsSizeMm * 0.15);
        eng.orbitControls.maxDistance = Math.max(800, boundsSizeMm * 12);
      },
    }));

    return (
      <div
        className={`relative w-full h-full overflow-hidden bg-[#0b0e15] ${
          props.clickToAddFitting ? 'cursor-crosshair' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            props.onDropFiles(e.dataTransfer.files);
          }
        }}
      >
        <div ref={mountRef} className="w-full h-full" />

        {isDragOver && (
          <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#0b0e15]/85 border-2 border-dashed border-amber-500/80 m-4 rounded-xl">
            <div className="text-center px-6 py-4">
              <p className="font-display text-xl font-semibold text-amber-400">
                Drop .STL or .OBJ Model to Split
              </p>
              <p className="text-sm text-[#94a3b8] mt-1">
                Model will be loaded on the millimeter print bed ready for push-fit slicing
              </p>
            </div>
          </div>
        )}

        {contextLost && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0b0e15]/95 p-6">
            <div className="max-w-md rounded-xl border border-[#1f283d] bg-[#111622] p-6 text-center">
              <h2 className="font-display text-lg font-semibold text-[#f1f5f9]">
                WebGL Rendering Paused
              </h2>
              <p className="mt-2 text-sm text-[#94a3b8]">
                The graphics context was interrupted. Waiting for GPU recovery or reload the page.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
