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
import {
  applySocketTransform,
  prepareLoadedCharacter,
  readSocketTransform,
} from '../three/boneUtils';
import { bakeAndExportGLB } from '../three/gltfPipeline';
import type {
  GizmoMode,
  GizmoSpace,
  LightingPreset,
  SocketItemEntry,
  SocketTransform,
  VerificationReport,
} from '../types/baker';

export interface ViewportHandle {
  setCharacter: (root: THREE.Object3D, animations: THREE.AnimationClip[]) => void;
  setTargetBone: (boneUuid: string, socketName: string) => void;
  syncItems: (items: SocketItemEntry[], activeItemId: string | null) => void;
  enterTempBakePreview: (bakedRoot: THREE.Object3D, bakedAnimations: THREE.AnimationClip[]) => void;
  exitTempBakePreview: () => void;
  focusOnPalm: () => void;
  resetCamera: () => void;
  seekAnimation: (timeSec: number) => void;
  getMaxAnisotropy: () => number;
  exportBakedGLB: (opts: {
    includeAnimations: boolean;
    resetToBindPose: boolean;
    socketName: string;
    attachedItemCount: number;
  }) => Promise<{ buffer: ArrayBuffer; report: VerificationReport }>;
}

interface Viewport3DProps {
  gizmoMode: GizmoMode;
  gizmoSpace: GizmoSpace;
  showGizmo: boolean;
  showSkeleton: boolean;
  showPalmAxes: boolean;
  showGrid: boolean;
  wireframe: boolean;
  doubleSided: boolean;
  autoRotate: boolean;
  exposure: number;
  lightingPreset: LightingPreset;
  activeClipIndex: number;
  isPlaying: boolean;
  playbackSpeed: number;
  isTempBaked: boolean;
  onItemTransformChange: (itemId: string, transform: SocketTransform) => void;
  onAnimationTimeUpdate: (timeSec: number, durationSec: number) => void;
  onDropFiles: (files: FileList) => void;
}

// Reusable math temporaries (zero per-frame GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();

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

export const Viewport3D = forwardRef<ViewportHandle, Viewport3DProps>(function Viewport3D(
  props,
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Latest props ref so the Three.js loop reads fresh values without re-mounting
  const propsRef = useRef(props);
  propsRef.current = props;

  // Mutable scene state stored in ref
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    orbitControls: OrbitControls;
    transformControls: TransformControls;
    characterHolder: THREE.Group;
    characterRoot: THREE.Object3D | null;
    animations: THREE.AnimationClip[];
    mixer: THREE.AnimationMixer | null;
    currentAction: THREE.AnimationAction | null;
    socketGroup: THREE.Group;
    targetBone: THREE.Object3D | null;
    skeletonHelper: THREE.SkeletonHelper | null;
    palmAxesGroup: THREE.Group;
    gridHelper: THREE.GridHelper;
    groundDisc: THREE.Mesh;
    keyLight: THREE.DirectionalLight;
    fillLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    charHeight: number;
    charCenter: THREE.Vector3;
    activeItemId: string | null;
    isTempBaked: boolean;
    savedEditState: {
      characterRoot: THREE.Object3D;
      animations: THREE.AnimationClip[];
      targetBone: THREE.Object3D | null;
    } | null;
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
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A1120');
    scene.fog = new THREE.FogExp2('#0A1120', 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const aspect = (container.clientWidth || 1280) / (container.clientHeight || 720);
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.02, 200);
    camera.position.set(1.65, 1.45, 2.75);

    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.07;
    orbitControls.target.set(0, 0.95, 0);
    orbitControls.minDistance = 0.12;
    orbitControls.maxDistance = 40;
    orbitControls.maxPolarAngle = Math.PI * 0.52;

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.7);
    transformControls.setMode(propsRef.current.gizmoMode);
    transformControls.setSpace(propsRef.current.gizmoSpace);
    const tcHelper = transformControls.getHelper();
    scene.add(tcHelper);

    // Lighting Rig (Warm Key, Cool Hemisphere Fill, Cool Rim)
    const fillLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
    scene.add(fillLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(3.5, 5.5, 4.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -2.5;
    keyLight.shadow.camera.right = 2.5;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-3.2, 2.8, -3.5);
    scene.add(rimLight);

    // Studio Ground Disc & Grid (separated from characterHolder so never exported)
    const groundGeo = new THREE.CircleGeometry(6, 64);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x121720,
      roughness: 0.88,
      metalness: 0.12,
    });
    const groundDisc = new THREE.Mesh(groundGeo, groundMat);
    groundDisc.rotation.x = -Math.PI / 2;
    groundDisc.position.y = -0.002;
    groundDisc.receiveShadow = true;
    scene.add(groundDisc);

    const gridHelper = new THREE.GridHelper(10, 20, 0x334155, 0x1e293b);
    gridHelper.position.y = 0.001;
    scene.add(gridHelper);

    // Character & Socket Containers
    const characterHolder = new THREE.Group();
    characterHolder.name = '__ViewportCharacterHolder';
    scene.add(characterHolder);

    const socketGroup = new THREE.Group();
    socketGroup.name = 'Socket_RightPalm';

    // Editor-only Palm Axes & Target Marker (never inside characterRoot!)
    const palmAxesGroup = new THREE.Group();
    const axesHelper = new THREE.AxesHelper(0.16);
    const palmRingGeo = new THREE.OctahedronGeometry(0.022, 0);
    const palmRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      wireframe: true,
      depthTest: false,
    });
    const palmRing = new THREE.Mesh(palmRingGeo, palmRingMat);
    palmRing.renderOrder = 999;
    palmAxesGroup.add(axesHelper);
    palmAxesGroup.add(palmRing);
    palmAxesGroup.visible = propsRef.current.showPalmAxes;
    scene.add(palmAxesGroup);

    const engineState = {
      renderer,
      scene,
      camera,
      orbitControls,
      transformControls,
      characterHolder,
      characterRoot: null as THREE.Object3D | null,
      animations: [] as THREE.AnimationClip[],
      mixer: null as THREE.AnimationMixer | null,
      currentAction: null as THREE.AnimationAction | null,
      socketGroup,
      targetBone: null as THREE.Object3D | null,
      skeletonHelper: null as THREE.SkeletonHelper | null,
      palmAxesGroup,
      gridHelper,
      groundDisc,
      keyLight,
      fillLight,
      rimLight,
      charHeight: 1.8,
      charCenter: new THREE.Vector3(0, 0.9, 0),
      activeItemId: null as string | null,
      isTempBaked: false,
      savedEditState: null as {
        characterRoot: THREE.Object3D;
        animations: THREE.AnimationClip[];
        targetBone: THREE.Object3D | null;
      } | null,
      camTransition: {
        active: false,
        targetPos: new THREE.Vector3(),
        targetLook: new THREE.Vector3(),
      },
    };
    engineRef.current = engineState;

    const onOrbitStart = () => {
      engineState.camTransition.active = false;
    };
    orbitControls.addEventListener('start', onOrbitStart);

    const onTcDraggingChanged = (event: { value: unknown }) => {
      orbitControls.enabled = !event.value;
      if (event.value) {
        engineState.camTransition.active = false;
      }
    };
    transformControls.addEventListener('dragging-changed', onTcDraggingChanged);

    const onTcObjectChange = () => {
      const attached = transformControls.object;
      const activeId = engineState.activeItemId;
      if (attached && activeId) {
        propsRef.current.onItemTransformChange(
          activeId,
          readSocketTransform(attached, true),
        );
      }
    };
    transformControls.addEventListener('objectChange', onTcObjectChange);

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

    // Animation & Render Loop
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let lastUiSync = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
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

      // Advance animation mixer and immediately sync world matrices so socketed props lock cleanly
      if (engineState.mixer && engineState.currentAction) {
        if (p.isPlaying) {
          engineState.mixer.update(delta * p.playbackSpeed);
          engineState.characterRoot?.updateMatrixWorld(true);
        }
        const now = performance.now();
        if (now - lastUiSync > 65) {
          lastUiSync = now;
          const clip = engineState.currentAction.getClip();
          p.onAnimationTimeUpdate(engineState.currentAction.time, clip.duration || 1);
        }
      }

      // Smooth damped camera transitions
      if (engineState.camTransition.active) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          engineState.camTransition.targetPos.x,
          7,
          delta,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          engineState.camTransition.targetPos.y,
          7,
          delta,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          engineState.camTransition.targetPos.z,
          7,
          delta,
        );
        orbitControls.target.x = THREE.MathUtils.damp(
          orbitControls.target.x,
          engineState.camTransition.targetLook.x,
          7,
          delta,
        );
        orbitControls.target.y = THREE.MathUtils.damp(
          orbitControls.target.y,
          engineState.camTransition.targetLook.y,
          7,
          delta,
        );
        orbitControls.target.z = THREE.MathUtils.damp(
          orbitControls.target.z,
          engineState.camTransition.targetLook.z,
          7,
          delta,
        );

        if (
          camera.position.distanceTo(engineState.camTransition.targetPos) < 0.005 &&
          orbitControls.target.distanceTo(engineState.camTransition.targetLook) < 0.005
        ) {
          engineState.camTransition.active = false;
        }
      }

      orbitControls.autoRotate = !isSoftwareGl && p.autoRotate && !transformControls.dragging;
      orbitControls.autoRotateSpeed = 1.6;
      orbitControls.update();

      // Track target Right Palm bone world transform for editor-only AxesHelper
      if (!engineState.isTempBaked && !p.isTempBaked && engineState.targetBone && p.showPalmAxes) {
        engineState.targetBone.updateWorldMatrix(true, false);
        engineState.targetBone.getWorldPosition(_v1);
        engineState.targetBone.getWorldQuaternion(_q1);
        palmAxesGroup.position.copy(_v1);
        palmAxesGroup.quaternion.copy(_q1);
        palmAxesGroup.visible = true;
      } else {
        palmAxesGroup.visible = false;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      orbitControls.removeEventListener('start', onOrbitStart);
      transformControls.removeEventListener('dragging-changed', onTcDraggingChanged);
      transformControls.removeEventListener('objectChange', onTcObjectChange);
      transformControls.detach();
      transformControls.dispose();
      orbitControls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      envTexture.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      palmRingGeo.dispose();
      palmRingMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Sync visual/gizmo/lighting/animation props into the live Three.js scene
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    eng.transformControls.setMode(props.gizmoMode);
    eng.transformControls.setSpace(props.gizmoSpace);
    eng.transformControls.getHelper().visible =
      !props.isTempBaked && props.showGizmo && Boolean(eng.transformControls.object);

    if (eng.skeletonHelper) {
      eng.skeletonHelper.visible = props.showSkeleton;
    }

    eng.gridHelper.visible = props.showGrid;
    eng.renderer.toneMappingExposure = props.exposure;

    // Lighting presets
    if (props.lightingPreset === 'studio') {
      eng.scene.background = new THREE.Color('#0A1120');
      (eng.scene.fog as THREE.FogExp2).color.set('#0A1120');
      eng.keyLight.color.setHex(0xfff1dc);
      eng.keyLight.intensity = 2.2;
      eng.fillLight.color.setHex(0xdbeafe);
      eng.fillLight.groundColor.setHex(0x1e293b);
      eng.fillLight.intensity = 0.75;
      eng.rimLight.color.setHex(0x93c5fd);
      eng.rimLight.intensity = 1.15;
    } else if (props.lightingPreset === 'warm-rim') {
      eng.scene.background = new THREE.Color('#110F10');
      (eng.scene.fog as THREE.FogExp2).color.set('#110F10');
      eng.keyLight.color.setHex(0xffedd5);
      eng.keyLight.intensity = 2.0;
      eng.fillLight.color.setHex(0x94a3b8);
      eng.fillLight.groundColor.setHex(0x271e1b);
      eng.fillLight.intensity = 0.55;
      eng.rimLight.color.setHex(0xf59e0b);
      eng.rimLight.intensity = 2.1;
    } else {
      eng.scene.background = new THREE.Color('#0D1628');
      (eng.scene.fog as THREE.FogExp2).color.set('#0D1628');
      eng.keyLight.color.setHex(0xffffff);
      eng.keyLight.intensity = 1.85;
      eng.fillLight.color.setHex(0xf1f5f9);
      eng.fillLight.groundColor.setHex(0x334155);
      eng.fillLight.intensity = 1.0;
      eng.rimLight.color.setHex(0x38bdf8);
      eng.rimLight.intensity = 1.1;
    }

    // Wireframe & DoubleSided inspection flags
    if (eng.characterRoot) {
      eng.characterRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const rawMat = (obj as THREE.Mesh).material;
          const mats: THREE.Material[] = Array.isArray(rawMat) ? rawMat : [rawMat];
          for (const m of mats) {
            if (!m) continue;
            if ('wireframe' in m) {
              (m as THREE.MeshStandardMaterial).wireframe = props.wireframe;
            }
            m.side = props.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
            m.needsUpdate = true;
          }
        }
      });
    }
  }, [
    props.gizmoMode,
    props.gizmoSpace,
    props.showGizmo,
    props.isTempBaked,
    props.showSkeleton,
    props.showGrid,
    props.exposure,
    props.lightingPreset,
    props.wireframe,
    props.doubleSided,
  ]);

  // Switch active animation clip
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !eng.mixer) return;

    if (eng.currentAction) {
      eng.currentAction.stop();
      eng.currentAction = null;
    }

    if (props.activeClipIndex >= 0 && props.activeClipIndex < eng.animations.length) {
      const clip = eng.animations[props.activeClipIndex];
      const action = eng.mixer.clipAction(clip);
      action.reset();
      action.play();
      eng.currentAction = action;
      props.onAnimationTimeUpdate(0, clip.duration || 1);
    } else {
      // Bind Pose (T-Pose)
      eng.characterRoot?.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
          (obj as THREE.SkinnedMesh).skeleton?.pose();
        }
      });
      props.onAnimationTimeUpdate(0, 0);
    }
  }, [props.activeClipIndex]);

  useImperativeHandle(ref, () => ({
    getMaxAnisotropy: () => {
      return engineRef.current?.renderer.capabilities.getMaxAnisotropy() ?? 4;
    },

    setCharacter: (root: THREE.Object3D, animations: THREE.AnimationClip[]) => {
      const eng = engineRef.current;
      if (!eng) return;

      eng.transformControls.detach();
      if (eng.skeletonHelper) {
        eng.scene.remove(eng.skeletonHelper);
        eng.skeletonHelper.dispose();
        eng.skeletonHelper = null;
      }
      if (eng.mixer) {
        eng.mixer.stopAllAction();
        eng.mixer = null;
        eng.currentAction = null;
      }
      if (eng.socketGroup.parent) {
        eng.socketGroup.parent.remove(eng.socketGroup);
      }

      eng.characterHolder.clear();
      eng.characterRoot = root;
      eng.animations = animations;
      eng.targetBone = null;
      eng.isTempBaked = false;
      eng.savedEditState = null;
      eng.characterHolder.add(root);

      const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();
      const { height, center } = prepareLoadedCharacter(root, maxAniso);
      eng.charHeight = height;
      eng.charCenter.copy(center);

      // Adapt scene scale (lights, grid, axes, near/far planes) to character height
      const scaleFactor = Math.max(height / 1.8, 0.05);
      eng.keyLight.position.set(3.5 * scaleFactor, 5.5 * scaleFactor, 4.0 * scaleFactor);
      eng.keyLight.shadow.camera.left = -2.2 * scaleFactor;
      eng.keyLight.shadow.camera.right = 2.2 * scaleFactor;
      eng.keyLight.shadow.camera.top = 2.6 * scaleFactor;
      eng.keyLight.shadow.camera.bottom = -1.2 * scaleFactor;
      eng.keyLight.shadow.camera.far = 25 * scaleFactor;
      eng.keyLight.shadow.camera.updateProjectionMatrix();

      eng.groundDisc.scale.setScalar(scaleFactor);
      eng.gridHelper.scale.setScalar(scaleFactor);
      eng.palmAxesGroup.scale.setScalar(scaleFactor);

      eng.camera.near = Math.max(0.005, 0.02 * scaleFactor);
      eng.camera.far = Math.max(100, 120 * scaleFactor);
      eng.camera.updateProjectionMatrix();
      eng.orbitControls.minDistance = 0.08 * scaleFactor;
      eng.orbitControls.maxDistance = 30 * scaleFactor;

      // Skeleton helper (stored in scene, never in characterRoot)
      const skelHelper = new THREE.SkeletonHelper(root);
      skelHelper.visible = propsRef.current.showSkeleton;
      eng.scene.add(skelHelper);
      eng.skeletonHelper = skelHelper;

      // Mixer
      eng.mixer = new THREE.AnimationMixer(root);
      const clipIdx = propsRef.current.activeClipIndex;
      if (clipIdx >= 0 && clipIdx < animations.length) {
        const action = eng.mixer.clipAction(animations[clipIdx]);
        action.play();
        eng.currentAction = action;
      }

      // Frame full character cleanly
      eng.camTransition.targetLook.copy(center);
      eng.camTransition.targetPos.set(
        center.x + height * 0.85,
        center.y + height * 0.25,
        center.z + height * 1.55,
      );
      eng.camTransition.active = true;
    },

    setTargetBone: (boneUuid: string, socketName: string) => {
      const eng = engineRef.current;
      if (!eng || !eng.characterRoot) return;

      let found: THREE.Object3D | null = null;
      eng.characterRoot.traverse((obj) => {
        if (obj.uuid === boneUuid) {
          found = obj;
        }
      });

      if (eng.socketGroup.parent) {
        eng.socketGroup.parent.remove(eng.socketGroup);
      }

      eng.socketGroup.name = socketName.trim() || 'Socket_RightPalm';
      eng.socketGroup.position.set(0, 0, 0);
      eng.socketGroup.rotation.set(0, 0, 0);
      eng.socketGroup.scale.set(1, 1, 1);

      if (found) {
        eng.targetBone = found;
        (found as THREE.Object3D).add(eng.socketGroup);
      } else {
        eng.targetBone = eng.characterRoot;
        eng.characterRoot.add(eng.socketGroup);
      }
      eng.characterRoot.updateMatrixWorld(true);
    },

    syncItems: (items: SocketItemEntry[], activeItemId: string | null) => {
      const eng = engineRef.current;
      if (!eng) return;

      eng.activeItemId = activeItemId;
      eng.socketGroup.clear();

      let activeObj: THREE.Object3D | null = null;
      for (const item of items) {
        item.object3D.visible = item.visible;
        applySocketTransform(item.object3D, item.transform);
        eng.socketGroup.add(item.object3D);
        if (item.id === activeItemId) {
          activeObj = item.object3D;
        }
      }

      if (activeObj && propsRef.current.showGizmo && !eng.isTempBaked && !propsRef.current.isTempBaked) {
        eng.transformControls.attach(activeObj);
        eng.transformControls.getHelper().visible = true;
      } else {
        eng.transformControls.detach();
        eng.transformControls.getHelper().visible = false;
      }
    },

    enterTempBakePreview: (bakedRoot: THREE.Object3D, bakedAnimations: THREE.AnimationClip[]) => {
      const eng = engineRef.current;
      if (!eng) return;

      const savedTime = eng.currentAction ? eng.currentAction.time : 0;

      // Preserve original live edit session on first entry
      if (!eng.savedEditState && eng.characterRoot) {
        eng.savedEditState = {
          characterRoot: eng.characterRoot,
          animations: eng.animations,
          targetBone: eng.targetBone,
        };
      }

      eng.transformControls.detach();
      eng.transformControls.getHelper().visible = false;
      eng.palmAxesGroup.visible = false;

      if (eng.skeletonHelper) {
        eng.scene.remove(eng.skeletonHelper);
        eng.skeletonHelper.dispose();
        eng.skeletonHelper = null;
      }
      if (eng.mixer) {
        eng.mixer.stopAllAction();
        eng.mixer = null;
        eng.currentAction = null;
      }

      // Detach live character from holder without disturbing its internal socketGroup hierarchy
      eng.characterHolder.clear();
      eng.characterRoot = bakedRoot;
      eng.animations = bakedAnimations;
      eng.isTempBaked = true;
      eng.characterHolder.add(bakedRoot);

      const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();
      prepareLoadedCharacter(bakedRoot, maxAniso);

      // Preserve current wireframe / doubleSided inspection flags on the baked preview
      bakedRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const rawMat = (obj as THREE.Mesh).material;
          const mats: THREE.Material[] = Array.isArray(rawMat) ? rawMat : [rawMat];
          for (const m of mats) {
            if (!m) continue;
            if ('wireframe' in m) {
              (m as THREE.MeshStandardMaterial).wireframe = propsRef.current.wireframe;
            }
            m.side = propsRef.current.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
            m.needsUpdate = true;
          }
        }
      });

      const skelHelper = new THREE.SkeletonHelper(bakedRoot);
      skelHelper.visible = propsRef.current.showSkeleton;
      eng.scene.add(skelHelper);
      eng.skeletonHelper = skelHelper;

      eng.mixer = new THREE.AnimationMixer(bakedRoot);
      const clipIdx = propsRef.current.activeClipIndex;
      if (clipIdx >= 0 && clipIdx < bakedAnimations.length) {
        const clip = bakedAnimations[clipIdx];
        const action = eng.mixer.clipAction(clip);
        action.play();
        action.time = clip.duration > 0 ? savedTime % clip.duration : 0;
        eng.mixer.update(0);
        eng.currentAction = action;
      }
      bakedRoot.updateMatrixWorld(true);
    },

    exitTempBakePreview: () => {
      const eng = engineRef.current;
      if (!eng || !eng.savedEditState) return;

      const savedTime = eng.currentAction ? eng.currentAction.time : 0;
      const { characterRoot, animations, targetBone } = eng.savedEditState;

      if (eng.skeletonHelper) {
        eng.scene.remove(eng.skeletonHelper);
        eng.skeletonHelper.dispose();
        eng.skeletonHelper = null;
      }
      if (eng.mixer) {
        eng.mixer.stopAllAction();
        eng.mixer = null;
        eng.currentAction = null;
      }

      eng.characterHolder.clear();
      eng.characterRoot = characterRoot;
      eng.animations = animations;
      eng.targetBone = targetBone;
      eng.isTempBaked = false;
      eng.savedEditState = null;
      eng.characterHolder.add(characterRoot);

      // Ensure socketGroup is still attached to targetBone
      const expectedParent = targetBone ?? characterRoot;
      if (eng.socketGroup.parent !== expectedParent) {
        expectedParent.add(eng.socketGroup);
      }

      const skelHelper = new THREE.SkeletonHelper(characterRoot);
      skelHelper.visible = propsRef.current.showSkeleton;
      eng.scene.add(skelHelper);
      eng.skeletonHelper = skelHelper;

      eng.mixer = new THREE.AnimationMixer(characterRoot);
      const clipIdx = propsRef.current.activeClipIndex;
      if (clipIdx >= 0 && clipIdx < animations.length) {
        const clip = animations[clipIdx];
        const action = eng.mixer.clipAction(clip);
        action.play();
        action.time = clip.duration > 0 ? savedTime % clip.duration : 0;
        eng.mixer.update(0);
        eng.currentAction = action;
      }
      characterRoot.updateMatrixWorld(true);
    },

    focusOnPalm: () => {
      const eng = engineRef.current;
      if (!eng) return;

      if (eng.targetBone) {
        eng.targetBone.updateWorldMatrix(true, false);
        eng.targetBone.getWorldPosition(_v1);
        const dist = Math.max(eng.charHeight * 0.42, 0.25);
        eng.camTransition.targetLook.copy(_v1);
        eng.camTransition.targetPos.set(_v1.x - dist * 0.65, _v1.y + dist * 0.35, _v1.z + dist * 0.95);
        eng.camTransition.active = true;
      }
    },

    resetCamera: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const h = eng.charHeight;
      const c = eng.charCenter;
      eng.camTransition.targetLook.copy(c);
      eng.camTransition.targetPos.set(c.x + h * 0.85, c.y + h * 0.25, c.z + h * 1.55);
      eng.camTransition.active = true;
    },

    seekAnimation: (timeSec: number) => {
      const eng = engineRef.current;
      if (!eng || !eng.mixer || !eng.currentAction) return;
      eng.currentAction.time = timeSec;
      eng.mixer.update(0);
      eng.characterRoot?.updateMatrixWorld(true);
      _v2.set(0, 0, 0);
    },

    exportBakedGLB: async (opts) => {
      const eng = engineRef.current;
      const sourceRoot = eng?.savedEditState?.characterRoot ?? eng?.characterRoot;
      const sourceAnimations = eng?.savedEditState?.animations ?? eng?.animations ?? [];
      if (!eng || !sourceRoot) {
        throw new Error('No character is currently loaded in the viewport.');
      }
      return bakeAndExportGLB({
        characterRoot: sourceRoot,
        animations: sourceAnimations,
        includeAnimations: opts.includeAnimations,
        resetToBindPose: opts.resetToBindPose,
        socketName: opts.socketName,
        attachedItemCount: opts.attachedItemCount,
      });
    },
  }));

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#0A1120]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          props.onDropFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Drag & Drop Target Overlay */}
      {isDragOver && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#060A13]/80 border-2 border-dashed border-red-500/80 m-4 rounded-xl">
          <div className="text-center px-6 py-4">
            <p className="font-display text-xl font-semibold text-red-400">
              Drop GLB / GLTF File to Load
            </p>
            <p className="text-sm text-slate-300 mt-1">
              Drop a rigged character or a weapon/prop item to attach to the right palm socket
            </p>
          </div>
        </div>
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#060A13]/95 p-6">
          <div className="max-w-md rounded-xl border border-white/10 bg-[#0D1628] p-6 text-center">
            <h2 className="font-display text-lg font-semibold text-white">
              WebGL Rendering Paused
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              The graphics context was interrupted. Waiting for GPU recovery or reload the page to restore the 3D baker.
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
