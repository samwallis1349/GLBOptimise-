import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CapturedView, CardinalViewName } from '../variants/aiMultiViewSegmenter';
import { buildSelectionOverlayGeometry } from '../variants/surfaceSelectionEngine';
import type {
  ActiveSurfaceSelection,
  DetectedPart,
  ViewportToolMode,
} from '../variants/types';

export interface SurfaceHitPayload {
  mesh: THREE.Mesh;
  faceIndex: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface VariantViewportHandle {
  captureSnapshot: () => string | null;
  captureFourViews: () => CapturedView[];
  resetCamera: () => void;
  requestRender: () => void;
}

interface VariantViewport3DProps {
  modelRoot: THREE.Group | null;
  parts: DetectedPart[];
  renderTrigger: number;
  toolMode: ViewportToolMode;
  brushRadius: number;
  activeSelection: ActiveSurfaceSelection | null;
  selectionRevision: number;
  onSelectPart: (partId: string | null) => void;
  onSurfaceClick: (hit: SurfaceHitPayload) => void;
  onSurfaceBrush: (hit: SurfaceHitPayload, mode: 'add' | 'erase') => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|mesa offscreen|software|basic render/i.test(
      rendererStr
    );
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function computeWorldNormal(hit: THREE.Intersection): THREE.Vector3 {
  const n = hit.face?.normal ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
  const normalMat = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
  return n.applyMatrix3(normalMat).normalize();
}

export const VariantViewport3D = forwardRef<VariantViewportHandle, VariantViewport3DProps>(
  function VariantViewport3D(
    {
      modelRoot,
      parts,
      renderTrigger,
      toolMode,
      brushRadius,
      activeSelection,
      selectionRevision,
      onSelectPart,
      onSurfaceClick,
      onSurfaceBrush,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const partsRef = useRef<DetectedPart[]>(parts);
    partsRef.current = parts;
    const toolModeRef = useRef<ViewportToolMode>(toolMode);
    toolModeRef.current = toolMode;
    const brushRadiusRef = useRef<number>(brushRadius);
    brushRadiusRef.current = brushRadius;
    const onSelectPartRef = useRef(onSelectPart);
    onSelectPartRef.current = onSelectPart;
    const onSurfaceClickRef = useRef(onSurfaceClick);
    onSurfaceClickRef.current = onSurfaceClick;
    const onSurfaceBrushRef = useRef(onSurfaceBrush);
    onSurfaceBrushRef.current = onSurfaceBrush;

    const threeRef = useRef<{
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
      controls: OrbitControls;
      modelMount: THREE.Group;
      overlayGroup: THREE.Group;
      overlayMesh: THREE.Mesh | null;
      overlayMat: THREE.MeshBasicMaterial;
      brushRing: THREE.Mesh;
      brushRingMat: THREE.MeshBasicMaterial;
      shadowMesh: THREE.Mesh;
      stageProps: THREE.Object3D[];
      requestRender: () => void;
      fitCamera: () => void;
    } | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        captureSnapshot: () => {
          const ctx = threeRef.current;
          if (!ctx) return null;
          const prevOverlayVis = ctx.overlayGroup.visible;
          const prevBrushVis = ctx.brushRing.visible;
          ctx.overlayGroup.visible = false;
          ctx.brushRing.visible = false;
          try {
            ctx.renderer.render(ctx.scene, ctx.camera);
            return ctx.renderer.domElement.toDataURL('image/png');
          } catch {
            return null;
          } finally {
            ctx.overlayGroup.visible = prevOverlayVis;
            ctx.brushRing.visible = prevBrushVis;
            ctx.requestRender();
          }
        },
        captureFourViews: () => {
          const ctx = threeRef.current;
          if (!ctx || ctx.modelMount.children.length === 0) return [];
          const { scene, renderer, camera, modelMount, stageProps, overlayGroup, brushRing } = ctx;

          const box = new THREE.Box3().setFromObject(modelMount);
          if (box.isEmpty()) return [];

          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const halfSpan = Math.max(size.x, size.y, size.z, 0.5) * 0.62;
          const dist = Math.max(size.x, size.y, size.z, 1) * 3.0;

          const ortho = new THREE.OrthographicCamera(
            -halfSpan,
            halfSpan,
            halfSpan,
            -halfSpan,
            0.05,
            dist * 4
          );

          const prevSize = new THREE.Vector2();
          renderer.getSize(prevSize);
          const prevPixelRatio = renderer.getPixelRatio();
          const prevBg = scene.background;
          const prevVisibility = stageProps.map((o) => o.visible);
          const prevOverlayVis = overlayGroup.visible;
          const prevBrushVis = brushRing.visible;

          const captureSize = 512;
          const captured: CapturedView[] = [];

          try {
            stageProps.forEach((o) => {
              o.visible = false;
            });
            overlayGroup.visible = false;
            brushRing.visible = false;
            scene.background = new THREE.Color('#131926');
            renderer.setPixelRatio(1);
            renderer.setSize(captureSize, captureSize, false);

            const angles: Array<{ view: CardinalViewName; dir: [number, number, number] }> = [
              { view: 'front', dir: [0, 0, 1] },
              { view: 'right', dir: [1, 0, 0] },
              { view: 'back', dir: [0, 0, -1] },
              { view: 'left', dir: [-1, 0, 0] },
            ];

            const vpMat = new THREE.Matrix4();

            for (const ang of angles) {
              ortho.position.set(
                center.x + ang.dir[0] * dist,
                center.y + ang.dir[1] * dist,
                center.z + ang.dir[2] * dist
              );
              ortho.up.set(0, 1, 0);
              ortho.lookAt(center);
              ortho.updateMatrixWorld(true);
              ortho.updateProjectionMatrix();

              vpMat.multiplyMatrices(ortho.projectionMatrix, ortho.matrixWorldInverse);
              renderer.render(scene, ortho);
              const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.88);

              captured.push({
                view: ang.view,
                dataUrl,
                viewProjMatrix: Array.from(vpMat.elements),
                cameraDir: ang.dir,
              });
            }
          } catch {
            // Return whatever views succeeded
          } finally {
            stageProps.forEach((o, i) => {
              o.visible = prevVisibility[i];
            });
            overlayGroup.visible = prevOverlayVis;
            brushRing.visible = prevBrushVis;
            scene.background = prevBg;
            renderer.setPixelRatio(prevPixelRatio);
            renderer.setSize(prevSize.x, prevSize.y, false);
            renderer.render(scene, camera);
          }

          return captured;
        },
        resetCamera: () => {
          const ctx = threeRef.current;
          if (!ctx) return;
          ctx.fitCamera();
          ctx.requestRender();
        },
        requestRender: () => {
          threeRef.current?.requestRender();
        },
      }),
      []
    );

    // Initialize WebGL scene once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 320);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#080B12');

      const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
      camera.position.set(3.2, 2.35, 3.6);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
        preserveDrawingBuffer: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.shadowMap.enabled = !isSoftwareGl;
      if (!isSoftwareGl) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.outline = 'none';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Studio PBR Environment on every device
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();

      // Three-point studio lighting
      const hemiLight = new THREE.HemisphereLight('#FFFBF2', '#121826', 0.58);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight('#FFF3E0', 2.15);
      keyLight.position.set(4.5, 6.2, 4.0);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 1;
        keyLight.shadow.camera.far = 18;
        keyLight.shadow.camera.left = -3.5;
        keyLight.shadow.camera.right = 3.5;
        keyLight.shadow.camera.top = 3.5;
        keyLight.shadow.camera.bottom = -3.5;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight('#FCA5A5', 0.55);
      rimLight.position.set(-4.2, 3.6, -3.5);
      scene.add(rimLight);

      // Grounded studio stage floor + navy-gold grid
      const floorGeo = new THREE.PlaneGeometry(24, 24);
      const floorMat = new THREE.MeshStandardMaterial({
        color: '#090D16',
        roughness: 0.92,
        metalness: 0.06,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.002;
      floor.receiveShadow = !isSoftwareGl;
      scene.add(floor);

      const grid = new THREE.GridHelper(10, 20, '#2B2318', '#141926');
      grid.position.y = 0.001;
      scene.add(grid);

      // Contact shadow disc
      const shadowTex = createContactShadowTexture();
      const shadowGeo = new THREE.PlaneGeometry(3.4, 3.4);
      const shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      });
      const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.y = 0.002;
      scene.add(shadowMesh);

      const modelMount = new THREE.Group();
      scene.add(modelMount);

      // Live Triangle Selection Overlay Group (gold translucent highlight with polygonOffset)
      const overlayGroup = new THREE.Group();
      scene.add(overlayGroup);
      const overlayMat = new THREE.MeshBasicMaterial({
        color: '#F59E0B',
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      // Live 3D Brush Ring Cursor hugging the mesh surface cleanly
      const brushRingGeo = new THREE.RingGeometry(0.82, 1.0, 36);
      const brushRingMat = new THREE.MeshBasicMaterial({
        color: '#F59E0B',
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        depthTest: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      });
      const brushRing = new THREE.Mesh(brushRingGeo, brushRingMat);
      brushRing.visible = false;
      brushRing.renderOrder = 20;
      scene.add(brushRing);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.enablePan = true;
      controls.minDistance = 1.1;
      controls.maxDistance = 11;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
      controls.target.set(0, 0.55, 0);
      controls.update();

      // On-demand render scheduler
      let rafId: number | null = null;
      let dirty = true;

      const renderNow = () => {
        rafId = null;
        if (controls.enableDamping) {
          const moved = controls.update();
          if (moved) dirty = true;
        }
        renderer.render(scene, camera);
        if (dirty && controls.enableDamping) {
          dirty = false;
          rafId = window.requestAnimationFrame(renderNow);
        }
      };

      const requestRender = () => {
        dirty = true;
        if (rafId !== null) return;
        rafId = window.requestAnimationFrame(renderNow);
      };

      const fitCamera = () => {
        if (modelMount.children.length === 0) return;
        const box = new THREE.Box3().setFromObject(modelMount);
        if (box.isEmpty()) return;

        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 1);

        shadowMesh.scale.set(
          Math.max(0.6, size.x * 0.45),
          Math.max(0.6, size.z * 0.45),
          1
        );

        const dist = maxDim * 1.55;
        camera.position.set(center.x + dist * 0.85, center.y + dist * 0.58, center.z + dist * 0.92);
        controls.target.set(center.x, center.y, center.z);
        controls.update();
      };

      controls.addEventListener('change', requestRender);

      // Raycasting for Orbit click, Click-Grow surface selection, and 3D Add/Erase Brush
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const zAxis = new THREE.Vector3(0, 0, 1);
      const tmpQuat = new THREE.Quaternion();

      let downX = 0;
      let downY = 0;
      let isBrushing = false;
      let lastMoveTs = 0;

      const raycastModel = (e: PointerEvent): THREE.Intersection | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return null;
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(modelMount.children, true);
        for (const h of hits) {
          if (h.object instanceof THREE.Mesh && typeof h.faceIndex === 'number') {
            return h;
          }
        }
        return null;
      };

      const positionBrushRing = (hit: THREE.Intersection | null) => {
        const mode = toolModeRef.current;
        if ((mode !== 'brush-add' && mode !== 'brush-erase') || !hit) {
          if (brushRing.visible) {
            brushRing.visible = false;
            requestRender();
          }
          return;
        }

        const worldNormal = computeWorldNormal(hit);
        const r = brushRadiusRef.current;
        brushRing.scale.set(r, r, 1);
        brushRing.position.copy(hit.point).addScaledVector(worldNormal, 0.0015);
        tmpQuat.setFromUnitVectors(zAxis, worldNormal);
        brushRing.quaternion.copy(tmpQuat);
        brushRingMat.color.set(mode === 'brush-erase' ? '#F05252' : '#F59E0B');
        brushRing.visible = true;
        requestRender();
      };

      const handlePointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
        const mode = toolModeRef.current;

        if (e.button === 0 && (mode === 'brush-add' || mode === 'brush-erase')) {
          const hit = raycastModel(e);
          if (hit && hit.object instanceof THREE.Mesh && typeof hit.faceIndex === 'number') {
            isBrushing = true;
            controls.enabled = false;
            positionBrushRing(hit);
            onSurfaceBrushRef.current(
              {
                mesh: hit.object,
                faceIndex: hit.faceIndex,
                point: hit.point.clone(),
                normal: computeWorldNormal(hit),
              },
              mode === 'brush-add' ? 'add' : 'erase'
            );
          }
        }
      };

      const handlePointerMove = (e: PointerEvent) => {
        const mode = toolModeRef.current;
        if (mode !== 'brush-add' && mode !== 'brush-erase') {
          if (brushRing.visible) {
            brushRing.visible = false;
            requestRender();
          }
          return;
        }

        const now = performance.now();
        if (now - lastMoveTs < 24) return;
        lastMoveTs = now;

        const hit = raycastModel(e);
        positionBrushRing(hit);

        if (
          isBrushing &&
          hit &&
          hit.object instanceof THREE.Mesh &&
          typeof hit.faceIndex === 'number'
        ) {
          onSurfaceBrushRef.current(
            {
              mesh: hit.object,
              faceIndex: hit.faceIndex,
              point: hit.point.clone(),
              normal: computeWorldNormal(hit),
            },
            mode === 'brush-add' ? 'add' : 'erase'
          );
        }
      };

      const handlePointerUp = (e: PointerEvent) => {
        if (isBrushing) {
          isBrushing = false;
          controls.enabled = true;
          return;
        }

        if (e.button !== 0) return;
        const dragDist = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (dragDist > 5) return;

        const mode = toolModeRef.current;
        if (mode === 'brush-add' || mode === 'brush-erase') return;

        const hit = raycastModel(e);

        if (mode === 'select-grow') {
          if (hit && hit.object instanceof THREE.Mesh && typeof hit.faceIndex === 'number') {
            onSurfaceClickRef.current({
              mesh: hit.object,
              faceIndex: hit.faceIndex,
              point: hit.point.clone(),
              normal: computeWorldNormal(hit),
            });
          }
          return;
        }

        // Standard Orbit mode: select detected part
        if (!hit) {
          onSelectPartRef.current(null);
          return;
        }

        const mesh = hit.object as THREE.Mesh;
        const faceMatIdx = hit.face?.materialIndex ?? null;
        const matched =
          partsRef.current.find(
            (p) =>
              p.isSurfaceRegion &&
              p.meshUuid === mesh.uuid &&
              p.triangleIndices?.includes(hit.faceIndex!)
          ) ??
          partsRef.current.find(
            (p) =>
              !p.isSurfaceRegion &&
              p.meshUuid === mesh.uuid &&
              (p.materialIndex === null || p.materialIndex === faceMatIdx)
          ) ??
          partsRef.current.find((p) => p.meshUuid === mesh.uuid);

        onSelectPartRef.current(matched ? matched.id : null);
      };

      const handlePointerLeave = () => {
        if (isBrushing) {
          isBrushing = false;
          controls.enabled = true;
        }
        if (brushRing.visible) {
          brushRing.visible = false;
          requestRender();
        }
      };

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointermove', handlePointerMove);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);
      renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      });
      resizeObserver.observe(container);

      threeRef.current = {
        scene,
        camera,
        renderer,
        controls,
        modelMount,
        overlayGroup,
        overlayMesh: null,
        overlayMat,
        brushRing,
        brushRingMat,
        shadowMesh,
        stageProps: [floor, grid, shadowMesh],
        requestRender,
        fitCamera,
      };

      requestRender();

      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        controls.removeEventListener('change', requestRender);
        controls.dispose();
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        if (threeRef.current?.overlayMesh) {
          threeRef.current.overlayMesh.geometry.dispose();
        }
        overlayMat.dispose();
        brushRingGeo.dispose();
        brushRingMat.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        shadowGeo.dispose();
        shadowMat.dispose();
        shadowTex.dispose();
        envRT.dispose();
        renderer.dispose();
        threeRef.current = null;
      };
    }, []);

    // Mount / swap modelRoot into scene when changed
    useEffect(() => {
      const ctx = threeRef.current;
      if (!ctx) return;

      while (ctx.modelMount.children.length > 0) {
        ctx.modelMount.remove(ctx.modelMount.children[0]);
      }

      if (modelRoot) {
        ctx.modelMount.add(modelRoot);
        ctx.fitCamera();
      }
      ctx.requestRender();
    }, [modelRoot]);

    // Sync Live 3D Golden Triangle Selection Overlay Mesh whenever selection changes
    useEffect(() => {
      const ctx = threeRef.current;
      if (!ctx) return;

      if (ctx.overlayMesh) {
        ctx.overlayGroup.remove(ctx.overlayMesh);
        ctx.overlayMesh.geometry.dispose();
        ctx.overlayMesh = null;
      }

      if (modelRoot && activeSelection && activeSelection.triangles.size > 0) {
        let targetMesh: THREE.Mesh | null = null;
        modelRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.uuid === activeSelection.meshUuid) {
            targetMesh = obj;
          }
        });

        if (targetMesh) {
          const mesh = targetMesh as THREE.Mesh;
          // Flush entire scene hierarchy (scene -> modelMount -> modelRoot -> mesh) before reading matrixWorld
          ctx.scene.updateMatrixWorld(true);
          const overlayGeom = buildSelectionOverlayGeometry(mesh, activeSelection.triangles);
          if (overlayGeom) {
            // Bake exact world-space vertex positions directly so the highlight sits 100% flush on the part (never hovers!)
            overlayGeom.applyMatrix4(mesh.matrixWorld);
            overlayGeom.computeBoundingSphere();
            const ovMesh = new THREE.Mesh(overlayGeom, ctx.overlayMat);
            ovMesh.renderOrder = 10;
            ctx.overlayGroup.add(ovMesh);
            ctx.overlayMesh = ovMesh;
          }
        }
      }

      ctx.requestRender();
    }, [modelRoot, activeSelection, selectionRevision]);

    // Hide brush cursor when switching out of brush mode
    useEffect(() => {
      const ctx = threeRef.current;
      if (!ctx) return;
      if (toolMode !== 'brush-add' && toolMode !== 'brush-erase') {
        ctx.brushRing.visible = false;
        ctx.requestRender();
      }
    }, [toolMode]);

    // Trigger repaint when variation or selected part changes
    useEffect(() => {
      threeRef.current?.requestRender();
    }, [renderTrigger]);

    const cursorClass =
      toolMode === 'select-grow'
        ? 'cursor-crosshair'
        : toolMode === 'brush-add' || toolMode === 'brush-erase'
          ? 'cursor-cell'
          : 'cursor-grab active:cursor-grabbing';

    return (
      <div className="relative w-full h-full bg-[#080B12] overflow-hidden select-none">
        <div ref={containerRef} className={`w-full h-full ${cursorClass}`} />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#080B12]/95 text-center p-6">
            <div className="max-w-xs space-y-2">
              <p className="text-sm font-semibold text-white">3D Viewport Context Interrupted</p>
              <p className="text-xs text-neutral-400">
                WebGL graphics context was temporarily lost. Reload the model or refresh to restore.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);
