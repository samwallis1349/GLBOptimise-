import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Box,
  Bone,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sun,
} from 'lucide-react';
import type { AnimationName, CharacterProject, LightingPreset } from '../factory/types';
import {
  buildProceduralCharacter,
  loadExternalGlbCharacter,
  type RiggedCharacterHandle,
} from '../factory/generation/characterBuilder';
import { applyAnimationAtPhase, ANIMATION_LIBRARY } from '../factory/animation/animationEngine';
import { setSkeletonOverlayVisible } from '../factory/rigging/rigEngine';

interface CharacterViewportProps {
  character: CharacterProject;
  activeAnimation: AnimationName;
  onCharacterHandleReady: (handle: RiggedCharacterHandle) => void;
  isGenerating?: boolean;
}

const isSoftwareWebGL = (() => {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

function createPedestal(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Subtle dark graphite stage disc
  const discGeo = new THREE.CylinderGeometry(1.18, 1.24, 0.045, 48);
  const discMat = new THREE.MeshStandardMaterial({
    color: '#1f1c16',
    roughness: 0.58,
    metalness: 0.35,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = -0.025;
  disc.receiveShadow = true;
  group.add(disc);
  disposables.push(discGeo, discMat);

  // Soft radial contact shadow plane directly beneath feet
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  if (sCtx) {
    const grad = sCtx.createRadialGradient(128, 128, 10, 128, 128, 120);
    grad.addColorStop(0, 'rgba(0,0,0,0.72)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 256, 256);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowGeo = new THREE.PlaneGeometry(1.45, 1.45);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.004;
  group.add(shadowPlane);
  disposables.push(shadowTex, shadowGeo, shadowMat);

  // Luminous golden outer pedestal ring (AssetBench signature motif)
  const ringGeo = new THREE.TorusGeometry(1.06, 0.014, 12, 72);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffcf5c' });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.008;
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  // Inner soft gold halo ring
  const innerRingGeo = new THREE.RingGeometry(0.92, 1.18, 64);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: '#f5a623',
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.006;
  group.add(innerRing);
  disposables.push(innerRingGeo, innerRingMat);

  // Subtle vertical golden studio rim aura cylinder around back edge
  const auraCanvas = document.createElement('canvas');
  auraCanvas.width = 64;
  auraCanvas.height = 128;
  const aCtx = auraCanvas.getContext('2d');
  if (aCtx) {
    const grad = aCtx.createLinearGradient(0, 128, 0, 0);
    grad.addColorStop(0, 'rgba(245, 178, 42, 0.42)');
    grad.addColorStop(0.45, 'rgba(245, 160, 30, 0.12)');
    grad.addColorStop(1, 'rgba(245, 160, 30, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, 64, 128);
  }
  const auraTex = new THREE.CanvasTexture(auraCanvas);
  const auraGeo = new THREE.CylinderGeometry(1.08, 1.08, 0.9, 48, 1, true);
  const auraMat = new THREE.MeshBasicMaterial({
    map: auraTex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    opacity: 0.55,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.y = 0.45;
  group.add(auraMesh);
  disposables.push(auraTex, auraGeo, auraMat);

  return {
    group,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export const CharacterViewport: React.FC<CharacterViewportProps> = ({
  character,
  activeAnimation,
  onCharacterHandleReady,
  isGenerating,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [frame, setFrame] = useState(1);
  const [totalFrames, setTotalFrames] = useState(30);
  const [lighting, setLighting] = useState<LightingPreset>('studio_gold');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [isIsoCamera, setIsIsoCamera] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Refs synced into WebGL animation loop without tearing down canvas
  const isPlayingRef = useRef(isPlaying);
  const activeAnimRef = useRef(activeAnimation);
  const phaseRef = useRef(0);
  const frameRef = useRef(1);
  const handleRef = useRef<RiggedCharacterHandle | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const lightsRef = useRef<{
    hemi?: THREE.HemisphereLight;
    key?: THREE.DirectionalLight;
    rim?: THREE.DirectionalLight;
    fill?: THREE.PointLight;
  }>({});
  const onReadyRef = useRef(onCharacterHandleReady);
  onReadyRef.current = onCharacterHandleReady;

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    activeAnimRef.current = activeAnimation;
    const meta = ANIMATION_LIBRARY.find((a) => a.id === activeAnimation);
    setTotalFrames(meta?.frames ?? 30);
    phaseRef.current = 0;
    frameRef.current = 1;
    setFrame(1);
    setIsPlaying(true);
    isPlayingRef.current = true;
    if (handleRef.current) {
      applyAnimationAtPhase(handleRef.current, activeAnimation, 0);
    }
  }, [activeAnimation]);

  // Mount Three.js studio scene once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#11100e');
    scene.fog = new THREE.FogExp2('#11100e', 0.065);
    sceneRef.current = scene;

    const width = el.clientWidth || 640;
    const height = el.clientHeight || 520;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(0, 1.28, 3.85);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareWebGL,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareWebGL;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Studio environment reflection map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight('#f2ece1', '#1c1812', 0.85);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff2db', 2.1);
    key.position.set(2.8, 4.6, 3.4);
    key.castShadow = !isSoftwareWebGL;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 14;
    key.shadow.camera.left = -2;
    key.shadow.camera.right = 2;
    key.shadow.camera.top = 2.5;
    key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#ffba42', 1.85);
    rim.position.set(-2.5, 2.8, -3.2);
    scene.add(rim);

    const fill = new THREE.PointLight('#f59e0b', 1.35, 6);
    fill.position.set(0, 0.35, 1.35);
    scene.add(fill);

    lightsRef.current = { hemi, key, rim, fill };

    const pedestal = createPedestal();
    scene.add(pedestal.group);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.92, 0);
    controls.enableDamping = !isSoftwareWebGL;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 1.9;
    controls.maxDistance = 6.8;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.update();
    controlsRef.current = controls;

    // Resize observer for fluid layout responsiveness
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(100, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(el);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (handleRef.current && isPlayingRef.current) {
        const clip = ANIMATION_LIBRARY.find((a) => a.id === activeAnimRef.current);
        const dur = clip?.durationSec ?? 1.0;
        const framesTotal = clip?.frames ?? 30;
        phaseRef.current = (phaseRef.current + delta / dur) % 1;
        applyAnimationAtPhase(handleRef.current, activeAnimRef.current, phaseRef.current);

        const currentFrame = Math.floor(phaseRef.current * framesTotal) + 1;
        if (currentFrame !== frameRef.current) {
          frameRef.current = currentFrame;
          setFrame(currentFrame);
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareWebGL) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (isSoftwareWebGL) frameId = window.setTimeout(tick, 30);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      pedestal.dispose();
      envTex.dispose();
      if (handleRef.current) {
        scene.remove(handleRef.current.root);
        handleRef.current.dispose();
        handleRef.current = null;
      }
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Load or rebuild character mesh whenever character identity/style/GLB changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;

    const mountNewCharacter = async () => {
      let nextHandle: RiggedCharacterHandle;
      const remoteGlb = character.meshyRefs.riggedGlbUrl || character.meshyRefs.glbUrl;
      if (remoteGlb) {
        try {
          nextHandle = await loadExternalGlbCharacter(remoteGlb);
        } catch {
          nextHandle = buildProceduralCharacter(character);
        }
      } else {
        nextHandle = buildProceduralCharacter(character);
      }

      if (cancelled) {
        nextHandle.dispose();
        return;
      }

      if (handleRef.current) {
        scene.remove(handleRef.current.root);
        handleRef.current.dispose();
      }

      scene.add(nextHandle.root);
      handleRef.current = nextHandle;
      setSkeletonOverlayVisible(nextHandle, showSkeleton);
      applyAnimationAtPhase(nextHandle, activeAnimRef.current, phaseRef.current);
      onReadyRef.current(nextHandle);
    };

    mountNewCharacter();
    return () => {
      cancelled = true;
    };
  }, [character.id, character.style, character.seed, character.meshyRefs.glbUrl, character.meshyRefs.riggedGlbUrl]);

  // Lighting preset updates
  useEffect(() => {
    const { hemi, key, rim, fill } = lightsRef.current;
    if (!hemi || !key || !rim || !fill) return;
    if (lighting === 'studio_gold') {
      hemi.intensity = 0.85;
      key.color.set('#fff2db');
      key.intensity = 2.1;
      rim.color.set('#ffba42');
      rim.intensity = 1.85;
      fill.intensity = 1.35;
    } else if (lighting === 'neutral_day') {
      hemi.intensity = 1.2;
      key.color.set('#ffffff');
      key.intensity = 2.0;
      rim.color.set('#cde4ff');
      rim.intensity = 1.05;
      fill.intensity = 0.4;
    } else {
      hemi.intensity = 0.45;
      key.color.set('#ffe2b0');
      key.intensity = 1.85;
      rim.color.set('#ff9924');
      rim.intensity = 2.65;
      fill.intensity = 1.8;
    }
  }, [lighting]);

  // Toggle skeleton bones overlay
  useEffect(() => {
    if (handleRef.current) {
      setSkeletonOverlayVisible(handleRef.current, showSkeleton);
    }
  }, [showSkeleton]);

  const resetCamera = (iso = false) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    setIsIsoCamera(iso);
    if (iso) {
      cam.position.set(2.85, 2.75, 2.85);
      ctrl.target.set(0, 0.88, 0);
    } else {
      cam.position.set(0, 1.28, 3.85);
      ctrl.target.set(0, 0.92, 0);
    }
    ctrl.update();
  };

  const handleScrub = (nextFrame: number) => {
    setIsPlaying(false);
    isPlayingRef.current = false;
    setFrame(nextFrame);
    frameRef.current = nextFrame;
    const phase = (nextFrame - 1) / Math.max(1, totalFrames);
    phaseRef.current = phase;
    if (handleRef.current) {
      applyAnimationAtPhase(handleRef.current, activeAnimRef.current, phase);
    }
  };

  const toggleFullscreen = () => {
    const target = containerRef.current;
    if (!target) return;
    if (!document.fullscreenElement) {
      target.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const cycleLighting = () => {
    const order: LightingPreset[] = ['studio_gold', 'neutral_day', 'dramatic_rim'];
    const idx = order.indexOf(lighting);
    setLighting(order[(idx + 1) % order.length]);
  };

  const lightingLabel =
    lighting === 'studio_gold' ? 'Gold' : lighting === 'neutral_day' ? 'Day' : 'Rim';

  const progressPct = Math.max(0, Math.min(100, ((frame - 1) / Math.max(1, totalFrames - 1)) * 100));

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col w-full h-full min-h-[430px] lg:min-h-[505px] rounded-[22px] overflow-hidden bg-[#100f0d] border border-white/14 shadow-[inset_0_0_50px_rgba(0,0,0,0.72)]"
    >
      {/* Top viewport HUD bar (matches mockup: crisp 3D left, icon actions right) */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 right-3.5 z-10 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => resetCamera(!isIsoCamera)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#161512]/80 hover:bg-[#1e1d19] border border-white/10 text-xs font-semibold text-stone-100 hover:border-amber-400/50 transition-colors cursor-pointer whitespace-nowrap"
            title="Switch between 3D Perspective and Isometric Camera Angle"
          >
            <Box className="w-4 h-4 text-stone-100" />
            <span>{isIsoCamera ? 'Iso' : '3D'}</span>
          </button>

          <button
            type="button"
            onClick={cycleLighting}
            className="w-8 h-8 rounded-xl bg-[#161512]/80 hover:bg-[#1e1d19] border border-white/10 flex items-center justify-center text-stone-300 hover:text-amber-300 hover:border-amber-400/50 transition-colors cursor-pointer"
            title={`Cycle studio lighting (${lightingLabel})`}
            aria-label={`Cycle studio lighting (${lightingLabel})`}
          >
            <Sun className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowSkeleton((v) => !v)}
            className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              showSkeleton
                ? 'bg-amber-400/20 border-amber-400/70 text-amber-200'
                : 'bg-[#161512]/80 hover:bg-[#1e1d19] border-white/10 text-stone-300 hover:text-amber-300 hover:border-amber-400/50'
            }`}
            title="Toggle 18-bone humanoid rig overlay"
            aria-label="Toggle rig overlay"
          >
            <Bone className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => resetCamera(false)}
            className="w-8 h-8 rounded-xl bg-[#161512]/85 hover:bg-[#1e1d19] border border-white/14 flex items-center justify-center text-stone-200 hover:border-amber-400/60 hover:text-amber-300 transition-colors cursor-pointer"
            title="Reset camera framing"
            aria-label="Reset camera framing"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="w-8 h-8 rounded-xl bg-[#161512]/85 hover:bg-[#1e1d19] border border-white/14 flex items-center justify-center text-stone-200 hover:border-amber-400/60 hover:text-amber-300 transition-colors cursor-pointer"
            title="Toggle fullscreen viewport"
            aria-label="Toggle fullscreen viewport"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Dedicated empty Three.js WebGL canvas mount */}
      <div ref={mountRef} className="w-full flex-1 cursor-grab active:cursor-grabbing" />

      {/* Generating overlay */}
      {isGenerating && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#10100e]/80">
          <div className="w-10 h-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin mb-3" />
          <p className="text-sm font-medium text-amber-200">Processing Character Pipeline…</p>
          <p className="text-xs text-stone-400 mt-1">Building geometry, validating rig, and preparing clips</p>
        </div>
      )}

      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#10100e]/90 p-6 text-center">
          <p className="text-sm font-medium text-amber-200">3D WebGL context paused</p>
          <p className="text-xs text-stone-400 mt-1">Click reset camera to restore the interactive viewport.</p>
        </div>
      )}

      {/* Seamless Bottom Animation Timeline Scrubber (matching mockup) */}
      <div className="relative z-10 flex items-center gap-3.5 px-4 py-3 bg-gradient-to-t from-[#0e0d0b] via-[#11100e]/95 to-transparent">
        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="w-10 h-10 rounded-full bg-[#1a1917] border border-white/18 flex items-center justify-center text-stone-100 hover:border-amber-400/70 hover:text-amber-300 transition-colors shrink-0 cursor-pointer"
          aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
          title={`${isPlaying ? 'Pause' : 'Play'} ${activeAnimation}`}
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>

        <div className="flex-1 relative flex items-center">
          <div className="pointer-events-none absolute left-0 right-0 h-[5px] rounded-full bg-white/14 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#f5a623] to-[#ffd55c]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={1}
            max={totalFrames}
            value={frame}
            onChange={(e) => handleScrub(Number(e.target.value))}
            className="ab-slider relative z-10 w-full !bg-transparent"
            aria-label="Animation timeline scrubber"
          />
        </div>

        <span className="font-mono-tabular text-xs font-medium text-stone-200 min-w-[46px] text-right shrink-0">
          {frame} / {totalFrames}
        </span>
      </div>
    </div>
  );
};
