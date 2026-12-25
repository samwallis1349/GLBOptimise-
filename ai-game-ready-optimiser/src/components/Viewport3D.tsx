import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cloneSceneDeep, disposeObject3D } from '../shared/glb/loaderAndAnalyser';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

interface Viewport3DProps {
  modelScene: THREE.Group | null;
  animations?: THREE.AnimationClip[];
  viewMode: 'textured' | 'wireframe';
  playAnimation?: boolean;
  heightClass?: string;
  backgroundHex?: string;
  gridPrimary?: number;
  gridSecondary?: number;
  syncedCameraPose?: CameraPose | null;
  onCameraMove?: (pose: CameraPose) => void;
  ariaLabel?: string;
}

const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(35, 31, 43, 0.24)');
  grad.addColorStop(0.55, 'rgba(35, 31, 43, 0.08)');
  grad.addColorStop(1, 'rgba(35, 31, 43, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Viewport3D({
  modelScene,
  animations = [],
  viewMode,
  playAnimation = false,
  heightClass = 'h-[360px] sm:h-[400px]',
  backgroundHex = '#080a10',
  gridPrimary = 0x222c42,
  gridSecondary = 0x151b29,
  syncedCameraPose = null,
  onCameraMove,
  ariaLabel = 'Interactive 3D model viewport',
}: Viewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const onCameraMoveRef = useRef(onCameraMove);
  onCameraMoveRef.current = onCameraMove;

  const isApplyingExternalPoseRef = useRef(false);
  const playAnimRef = useRef(playAnimation);
  playAnimRef.current = playAnimation;

  const sceneBundleRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    modelContainer: THREE.Group;
    shadowPlane: THREE.Mesh;
    gridHelper: THREE.GridHelper;
    mixer: THREE.AnimationMixer | null;
    requestRender: () => void;
    setViewMode: (mode: 'textured' | 'wireframe') => void;
  } | null>(null);

  // Initialize Three.js WebGL context once per mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(100, container.clientWidth);
    const height = Math.max(100, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(backgroundHex);
    scene.fog = new THREE.Fog(backgroundHex, 14, 34);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 100);
    camera.position.set(2.4, 1.8, 3.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setContextLost(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(canvas);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => setContextLost(false);
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);

    // Studio RoomEnvironment reflection map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Balanced 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xf6f8ff, 0xd8cfc2, 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(4.5, 6.5, 5.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -3.5;
      keyLight.shadow.camera.right = 3.5;
      keyLight.shadow.camera.top = 3.5;
      keyLight.shadow.camera.bottom = -3.5;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd7e4ff, 0.95);
    rimLight.position.set(-4.5, 3.2, -4.5);
    scene.add(rimLight);

    // Subtle studio grid & contact shadow (updated live when website colour scheme changes)
    const gridHelper = new THREE.GridHelper(10, 24, gridPrimary, gridSecondary);
    gridHelper.position.y = -0.002;
    scene.add(gridHelper);

    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(2.8, 2.8);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    scene.add(shadowPlane);

    const modelContainer = new THREE.Group();
    scene.add(modelContainer);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.6;
    controls.maxDistance = 16;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 0.95, 0);
    controls.update();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const delta = Math.min(clock.getDelta(), 0.08);
        if (playAnimRef.current && bundle.mixer) {
          bundle.mixer.update(delta);
        }
        const dampingActive = controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || playAnimRef.current || dampingActive)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const setViewMode = (mode: 'textured' | 'wireframe') => {
      modelContainer.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : mesh.material
            ? [mesh.material]
            : [];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if ('wireframe' in std) {
            std.wireframe = mode === 'wireframe';
          }
        }
      });
      requestRender();
    };

    const bundle = {
      scene,
      camera,
      renderer,
      controls,
      modelContainer,
      shadowPlane,
      gridHelper,
      mixer: null as THREE.AnimationMixer | null,
      requestRender,
      setViewMode,
    };
    sceneBundleRef.current = bundle;

    const handleControlChange = () => {
      requestRender();
      if (!isApplyingExternalPoseRef.current && onCameraMoveRef.current) {
        onCameraMoveRef.current({
          position: [camera.position.x, camera.position.y, camera.position.z],
          target: [controls.target.x, controls.target.y, controls.target.z],
        });
      }
    };
    controls.addEventListener('change', handleControlChange);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const w = Math.max(100, Math.round(entry.contentRect.width));
      const h = Math.max(100, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      requestRender();
    });
    resizeObserver.observe(container);

    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      disposeObject3D(modelContainer);
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      bundle.gridHelper.geometry.dispose();
      (bundle.gridHelper.material as THREE.Material).dispose();
      envTex.dispose();
      renderer.dispose();
      sceneBundleRef.current = null;
    };
  }, []);

  // React live to Asset Bench colour scheme changes without rebuilding the WebGL context
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    bundle.scene.background = new THREE.Color(backgroundHex);
    bundle.scene.fog = new THREE.Fog(backgroundHex, 14, 34);
    bundle.scene.remove(bundle.gridHelper);
    bundle.gridHelper.geometry.dispose();
    (bundle.gridHelper.material as THREE.Material).dispose();
    const nextGrid = new THREE.GridHelper(10, 24, gridPrimary, gridSecondary);
    nextGrid.position.y = -0.002;
    bundle.scene.add(nextGrid);
    bundle.gridHelper = nextGrid;
    bundle.requestRender();
  }, [backgroundHex, gridPrimary, gridSecondary]);

  // Swap model scene cleanly when asset changes
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;

    while (bundle.modelContainer.children.length > 0) {
      const child = bundle.modelContainer.children[0];
      bundle.modelContainer.remove(child);
      disposeObject3D(child);
    }
    bundle.mixer = null;

    if (!modelScene) {
      bundle.requestRender();
      return;
    }

    const cloned = cloneSceneDeep(modelScene);
    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = !isSoftwareGl;
        mesh.receiveShadow = !isSoftwareGl;
      }
    });
    bundle.modelContainer.add(cloned);

    // Frame camera automatically around model bounding sphere
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);

    bundle.shadowPlane.scale.setScalar(Math.max(0.6, maxDim * 0.72));
    bundle.controls.target.copy(center);
    bundle.camera.position.set(
      center.x + maxDim * 1.15,
      center.y + maxDim * 0.52,
      center.z + maxDim * 1.65,
    );
    bundle.controls.update();

    if (animations.length > 0) {
      const mixer = new THREE.AnimationMixer(cloned);
      const action = mixer.clipAction(animations[0]);
      action.play();
      bundle.mixer = mixer;
    }

    bundle.setViewMode(viewMode);
    bundle.requestRender();
  }, [modelScene, animations]);

  // Sync wireframe / textured mode
  useEffect(() => {
    sceneBundleRef.current?.setViewMode(viewMode);
  }, [viewMode]);

  // Trigger render loop when playAnimation toggles
  useEffect(() => {
    if (playAnimation) {
      sceneBundleRef.current?.requestRender();
    }
  }, [playAnimation]);

  // Apply external synced camera pose (for Before/After side-by-side viewer)
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle || !syncedCameraPose) return;

    const [px, py, pz] = syncedCameraPose.position;
    const [tx, ty, tz] = syncedCameraPose.target;

    const distPos = bundle.camera.position.distanceTo(new THREE.Vector3(px, py, pz));
    const distTarget = bundle.controls.target.distanceTo(new THREE.Vector3(tx, ty, tz));
    if (distPos < 0.001 && distTarget < 0.001) return;

    isApplyingExternalPoseRef.current = true;
    bundle.camera.position.set(px, py, pz);
    bundle.controls.target.set(tx, ty, tz);
    bundle.controls.update();
    bundle.requestRender();
    isApplyingExternalPoseRef.current = false;
  }, [syncedCameraPose]);

  if (contextLost) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl bg-[var(--ab-viewport)] border border-[var(--ab-border)] text-sm text-[var(--ab-ink-2)] ${heightClass}`}
      >
        WebGL preview paused — click Reset or reload to restore 3D view.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      className={`w-full overflow-hidden rounded-xl bg-[var(--ab-viewport)] select-none ${heightClass}`}
    />
  );
}
