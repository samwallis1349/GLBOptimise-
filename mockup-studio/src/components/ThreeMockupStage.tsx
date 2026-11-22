import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ColorSwatch, DesignAsset, PlacementConfig, ProductId } from '../types';
import { exportArtworkForPod } from '../utils/mockupCompositor';
import {
  createContactShadowTexture,
  createCottonJerseyPBRMaps,
  createFabricBumpTexture,
  createMatteMicroGrainTexture,
  createNeckLabelTexture,
  createRibKnitNormalTexture,
  createStudioFloorTexture,
} from '../three/proceduralTextures';
import {
  buildCapModel,
  buildHoodieModel,
  buildMugModel,
  buildPhoneCaseModel,
  buildPosterModel,
  buildStudioTurntable,
  buildToteModel,
  buildTShirtModel,
  ProductModelHandle,
} from '../three/productModels';
import {
  buildEnvatoGarmentRig,
  EnvatoPhotoPresetKey,
  GARMENT_ENVATO_PRESETS,
  HoodiePhotoStyle,
  SinglePhotoStyle,
  TShirtPhotoStyle,
} from '../three/envatoGarmentShader';
import {
  createProductContactShadowMap,
  createProductShadowOverlayMap,
  PRODUCT_SHADOW_PROFILES,
  SHADOW_PRESET_MULTIPLIER,
  ShadowDepthPreset,
} from '../three/dynamicShadowOverlay';
import { BACKDROP_MAP, BACKDROP_SCENES, BackdropId } from '../data/backdrops';

export type CameraPreset = 'front' | 'hero' | 'side' | 'back';
export type TShirtViewMode = TShirtPhotoStyle | 'orbit3d';
export type HoodieViewMode = HoodiePhotoStyle | 'orbit3d';
export type SinglePhotoViewMode = SinglePhotoStyle | 'orbit3d';
export type { ShadowDepthPreset, BackdropId };

export interface ThreeMockupStageHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  captureSnapshot: () => string | null;
}

interface ThreeMockupStageProps {
  productId: ProductId;
  tshirtViewMode: TShirtViewMode;
  hoodieViewMode: HoodieViewMode;
  capViewMode: SinglePhotoViewMode;
  toteViewMode: SinglePhotoViewMode;
  shadowDepth: ShadowDepthPreset;
  backdropId: BackdropId;
  movePrintMode: boolean;
  design: DesignAsset;
  swatch: ColorSwatch;
  placement: PlacementConfig;
  onChangePlacement: (next: Partial<PlacementConfig>) => void;
  autoSpin: boolean;
}

// Pre-allocated scratch math objects (zero GC allocations inside render loop)
const _camGoal = new THREE.Vector3();
const _targetGoal = new THREE.Vector3();
const _moteDummy = new THREE.Object3D();
const _lightGoal = new THREE.Vector3();
const _localKeyDir = new THREE.Vector3();
const _invModelQuat = new THREE.Quaternion();
const _worldQuat = new THREE.Quaternion();

const PRESET_OFFSETS: Record<CameraPreset, [number, number, number]> = {
  front: [0, 0.1, 3.65],
  hero: [1.38, 0.32, 3.45],
  side: [3.2, 0.2, 1.25],
  back: [0, 0.22, -3.65],
};

function detectSoftwareWebGL(): boolean {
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
}

export const ThreeMockupStage = React.forwardRef<
  ThreeMockupStageHandle,
  ThreeMockupStageProps
>(
  (
    {
      productId,
      tshirtViewMode,
      hoodieViewMode,
      capViewMode,
      toteViewMode,
      shadowDepth,
      backdropId,
      movePrintMode,
      design,
      swatch,
      placement,
      onChangePlacement,
      autoSpin,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement>(null);
    const [contextLost, setContextLost] = useState(false);

    const activeEnvatoPresetKey: EnvatoPhotoPresetKey | null =
      productId === 'tshirt' && tshirtViewMode !== 'orbit3d'
        ? (`tshirt:${tshirtViewMode}` as EnvatoPhotoPresetKey)
        : productId === 'hoodie' && hoodieViewMode !== 'orbit3d'
          ? (`hoodie:${hoodieViewMode}` as EnvatoPhotoPresetKey)
          : productId === 'cap' && capViewMode !== 'orbit3d'
            ? (`cap:${capViewMode}` as EnvatoPhotoPresetKey)
            : productId === 'tote' && toteViewMode !== 'orbit3d'
              ? (`tote:${toteViewMode}` as EnvatoPhotoPresetKey)
              : null;
    const isEnvatoPhoto = activeEnvatoPresetKey !== null;

    // Mutable refs for live updates without ever tearing down WebGLRenderer
    const stateRef = useRef({
      productId,
      tshirtViewMode,
      hoodieViewMode,
      capViewMode,
      toteViewMode,
      shadowDepth,
      backdropId,
      activeEnvatoPresetKey,
      isEnvatoPhoto,
      movePrintMode,
      design,
      swatch,
      placement,
      autoSpin,
      onChangePlacement,
    });
    stateRef.current = {
      productId,
      tshirtViewMode,
      hoodieViewMode,
      capViewMode,
      toteViewMode,
      shadowDepth,
      backdropId,
      activeEnvatoPresetKey,
      isEnvatoPhoto,
      movePrintMode,
      design,
      swatch,
      placement,
      autoSpin,
      onChangePlacement,
    };

    const dragRef = useRef<{
      active: boolean;
      startX: number;
      startY: number;
      startOffsetX: number;
      startOffsetY: number;
    } | null>(null);
    const lightTargetRef = useRef({ x: 0, y: 0 });
    const lightCurrentRef = useRef({ x: 0, y: 0 });

    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      requestRender: () => void;
      transitionToPreset: (preset: CameraPreset) => void;
      applyArtworkTexture: (d: DesignAsset, cutout: boolean) => void;
      syncModelTransforms: () => void;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      setCameraPreset(preset: CameraPreset) {
        engineRef.current?.transitionToPreset(preset);
      },
      captureSnapshot() {
        const eng = engineRef.current;
        if (!eng) return null;
        eng.renderer.render(eng.scene, eng.camera);
        return eng.renderer.domElement.toDataURL('image/png');
      },
    }));

    // Mount Three.js scene ONCE in isolated container
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const width = container.clientWidth || 440;
      const height = container.clientHeight || 390;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.position = 'absolute';
      renderer.domElement.style.inset = '0';
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      const scene = new THREE.Scene();
      const bgColor = new THREE.Color('#060A13');
      const obsidianFog = new THREE.FogExp2(0x060a13, 0.068);
      scene.background = bgColor;
      scene.fog = obsidianFog;

      // Mandatory studio environment map via RoomEnvironment on every device
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.72;
      roomEnv.dispose();
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 80);
      camera.position.set(0, 1.06, 3.35);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 1.06, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.065;
      controls.enablePan = false;
      controls.minDistance = 2.1;
      controls.maxDistance = 6.8;
      controls.minPolarAngle = 0.25;
      controls.maxPolarAngle = Math.PI * 0.52;
      controls.update();

      // Balanced Studio PBR 3-Point + Official AssetBench Molten-Gold & Forge-Red Lighting Rig
      const hemiLight = new THREE.HemisphereLight(0xfde68a, 0x0b101d, 0.68);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
      keyLight.position.set(-3.2, 4.6, 3.6);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.8;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2.8;
      keyLight.shadow.camera.right = 2.8;
      keyLight.shadow.camera.top = 3.2;
      keyLight.shadow.camera.bottom = -1.6;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const goldRim = new THREE.SpotLight(0xffaa1d, 17, 12, Math.PI * 0.36, 0.75, 1.6);
      goldRim.position.set(-3.4, 2.4, -1.8);
      goldRim.target.position.set(0, 1.1, 0);
      scene.add(goldRim);
      scene.add(goldRim.target);

      const redRim = new THREE.SpotLight(0xee3e38, 15, 12, Math.PI * 0.38, 0.78, 1.6);
      redRim.position.set(3.5, 2.1, -1.5);
      redRim.target.position.set(0, 1.0, 0);
      scene.add(redRim);
      scene.add(redRim.target);

      const frontFill = new THREE.DirectionalLight(0xeef3fa, 0.68);
      frontFill.position.set(1.2, 1.8, 4.2);
      scene.add(frontFill);

      // Procedural Textures (100% zero-404)
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const cottonPbr = createCottonJerseyPBRMaps(maxAniso);
      const ribNormalMap = createRibKnitNormalTexture(maxAniso);
      const neckLabelTex = createNeckLabelTexture();
      const fleeceBump = createFabricBumpTexture(1.35);
      const matteGrain = createMatteMicroGrainTexture();
      const contactShadowTex = createContactShadowTexture();
      const floorTex = createStudioFloorTexture(maxAniso);

      // Ground plane with subtle AssetBench engineering blueprint floor
      const studioFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 26),
        new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.76,
          metalness: 0.24,
        })
      );
      studioFloor.rotation.x = -Math.PI / 2;
      studioFloor.position.y = -0.22;
      studioFloor.receiveShadow = true;
      scene.add(studioFloor);

      // Procedural per-product Dynamic Shadow Overlay maps (surface fold/seam shadows + silhouette ground contact shadows)
      const productIds: ProductId[] = ['tshirt', 'hoodie', 'cap', 'tote', 'mug', 'phonecase', 'poster'];
      const productShadowMaps = {} as Record<ProductId, THREE.CanvasTexture>;
      const productContactMaps = {} as Record<ProductId, THREE.CanvasTexture>;
      productIds.forEach((pid) => {
        productShadowMaps[pid] = createProductShadowOverlayMap(pid, maxAniso);
        productContactMaps[pid] = createProductContactShadowMap(pid);
      });

      // Central turntable stage pivot (y = 0 is top deck of pedestal)
      const stagePivot = new THREE.Group();
      scene.add(stagePivot);

      const turntable = buildStudioTurntable(contactShadowTex);
      stagePivot.add(turntable.group);

      // Build all 7 composite multi-part procedural 3D product models wired to their bespoke shadow overlay map
      const initHex = stateRef.current.swatch.hex;
      const models: Record<ProductId, ProductModelHandle> = {
        tshirt: buildTShirtModel(cottonPbr, ribNormalMap, neckLabelTex, productShadowMaps.tshirt, initHex),
        hoodie: buildHoodieModel(cottonPbr, ribNormalMap, fleeceBump, productShadowMaps.hoodie, initHex),
        cap: buildCapModel(cottonPbr, productShadowMaps.cap, initHex),
        tote: buildToteModel(cottonPbr, fleeceBump, productShadowMaps.tote, initHex),
        mug: buildMugModel(productShadowMaps.mug, initHex),
        phonecase: buildPhoneCaseModel(matteGrain, productShadowMaps.phonecase, initHex),
        poster: buildPosterModel(matteGrain, productShadowMaps.poster, initHex),
      };

      (Object.values(models) as ProductModelHandle[]).forEach((m) => {
        m.group.visible = false;
        stagePivot.add(m.group);
      });

      // Envato Elements-grade 3-pass photorealistic garment rig (Pass 1 wrinkle buffer + Pass 2 ink/fabric + Pass 3 additive lighting)
      const envatoRig = buildEnvatoGarmentRig(initHex);
      scene.add(envatoRig.group);

      // Preload all Envato studio photography garment blanks (T-Shirt + Hoodie) + Pass 1 baked wrinkle/AO maps
      const envatoTextures: Partial<Record<EnvatoPhotoPresetKey, THREE.Texture>> = {};
      const envatoWrinkleTargets: Partial<Record<EnvatoPhotoPresetKey, THREE.WebGLRenderTarget>> = {};
      const backdropTextures: Partial<Record<BackdropId, THREE.Texture>> = {};
      const textureLoader = new THREE.TextureLoader();

      function fitBackdropCover(tex: THREE.Texture) {
        const img = tex.image as { width?: number; height?: number } | undefined;
        if (!img?.width || !img?.height) return;
        const w = mountRef.current?.clientWidth || width;
        const h = mountRef.current?.clientHeight || height;
        if (w <= 0 || h <= 0) return;
        const canvasAspect = w / h;
        const imageAspect = img.width / img.height;
        if (canvasAspect > imageAspect) {
          const scaleY = imageAspect / canvasAspect;
          tex.repeat.set(1, scaleY);
          tex.offset.set(0, (1 - scaleY) * 0.5);
        } else {
          const scaleX = canvasAspect / imageAspect;
          tex.repeat.set(scaleX, 1);
          tex.offset.set((1 - scaleX) * 0.5, 0);
        }
        tex.needsUpdate = true;
      }

      function applyBackdropState() {
        const bId = stateRef.current.backdropId;
        const isPoster = stateRef.current.productId === 'poster';
        const spec = BACKDROP_MAP[bId] ?? BACKDROP_MAP.obsidian;
        const l = spec.lighting;

        hemiLight.color.setHex(l.hemiSky);
        hemiLight.groundColor.setHex(l.hemiGround);
        hemiLight.intensity = isPoster ? l.hemiIntensity * 0.48 : l.hemiIntensity;
        keyLight.color.setHex(l.keyColor);
        goldRim.color.setHex(l.goldRimColor);
        goldRim.intensity = isPoster ? l.goldRimIntensity * 0.72 : l.goldRimIntensity;
        redRim.color.setHex(l.redRimColor);
        redRim.intensity = isPoster ? l.redRimIntensity * 0.72 : l.redRimIntensity;
        frontFill.color.setHex(l.frontFillColor);
        frontFill.intensity = isPoster ? l.frontFillIntensity * 0.2 : l.frontFillIntensity;
        scene.environmentIntensity = isPoster ? l.envIntensity * 0.42 : l.envIntensity;
        renderer.toneMappingExposure = isPoster ? Math.min(l.exposure, 0.95) : l.exposure;

        const tex = backdropTextures[bId];
        if (bId !== 'obsidian' && tex) {
          fitBackdropCover(tex);
          scene.background = tex;
          scene.fog = null;
          studioFloor.visible = false;
          moteInstanced.visible = false;
        } else {
          scene.background = bgColor;
          scene.fog = obsidianFog;
          studioFloor.visible = !stateRef.current.isEnvatoPhoto;
          moteInstanced.visible = true;
        }
      }

      // InstancedMesh ambient studio bokeh/polyhedron motes
      const moteCount = 32;
      const moteGeo = new THREE.OctahedronGeometry(0.034, 0);
      const moteMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.36,
      });
      const moteInstanced = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
      const moteColor = new THREE.Color();
      for (let i = 0; i < moteCount; i++) {
        const angle = (i / moteCount) * Math.PI * 2;
        const radius = 3.2 + (i % 5) * 0.9;
        const y = 0.25 + ((i * 1.37) % 3.0);
        _moteDummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        _moteDummy.rotation.set(i * 0.5, i * 0.9, 0);
        _moteDummy.scale.setScalar(0.6 + (i % 4) * 0.22);
        _moteDummy.updateMatrix();
        moteInstanced.setMatrixAt(i, _moteDummy.matrix);
        moteColor.set(i % 2 === 0 ? '#ffb020' : '#ee3e38');
        moteInstanced.setColorAt(i, moteColor);
      }
      moteInstanced.instanceMatrix.needsUpdate = true;
      if (moteInstanced.instanceColor) moteInstanced.instanceColor.needsUpdate = true;
      moteInstanced.computeBoundingSphere();
      scene.add(moteInstanced);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // On-demand coalesced rendering with software-WebGL afterDraw pacing
      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;
      let transitionActive = false;
      let lastTime = performance.now();
      let currentArtworkTexture: THREE.Texture | null = null;
      let artworkLoadToken = 0;

      function afterDraw(cb: () => void) {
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
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function requestRender() {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = window.requestAnimationFrame((now) => {
          if (disposed) return;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;
          renderDirty = false;

          let keepAnimating = false;

          if (stateRef.current.isEnvatoPhoto) {
            if (controls.enableDamping) {
              const dampingActive = controls.update();
              if (dampingActive) keepAnimating = true;
            } else {
              controls.update();
            }

            // Smooth softbox relighting across photographic folds while keeping the 2D photo locked front-on
            const lt = lightTargetRef.current;
            const lc = lightCurrentRef.current;
            const lAlpha = 1 - Math.exp(-8.5 * dt);
            lc.x += (lt.x - lc.x) * lAlpha;
            lc.y += (lt.y - lc.y) * lAlpha;
            if (Math.abs(lt.x - lc.x) > 0.002 || Math.abs(lt.y - lc.y) > 0.002) {
              keepAnimating = true;
            }
            envatoRig.mesh.rotation.set(0, 0, 0);
            envatoRig.uniforms.uLightShift.value.set(lc.x, lc.y);
          } else {
            if (transitionActive) {
              const alpha = 1 - Math.exp(-7.5 * dt);
              camera.position.lerp(_camGoal, alpha);
              controls.target.lerp(_targetGoal, alpha);
              if (
                camera.position.distanceToSquared(_camGoal) < 0.0004 &&
                controls.target.distanceToSquared(_targetGoal) < 0.0004
              ) {
                camera.position.copy(_camGoal);
                controls.target.copy(_targetGoal);
                transitionActive = false;
              } else {
                keepAnimating = true;
              }
            }

            if (!isSoftwareGl && stateRef.current.autoSpin) {
              stagePivot.rotation.y += dt * 0.34;
              keepAnimating = true;
            }

            if (controls.enableDamping) {
              const dampingActive = controls.update();
              if (dampingActive) keepAnimating = true;
            } else {
              controls.update();
            }

            // Smoothly adapt key light & product-silhouette contact shadow + update live local key-light vector
            const activePid = stateRef.current.productId;
            const activeProfile = PRODUCT_SHADOW_PROFILES[activePid];
            const activeBackdrop = BACKDROP_MAP[stateRef.current.backdropId] ?? BACKDROP_MAP.obsidian;
            const presetMult = SHADOW_PRESET_MULTIPLIER[stateRef.current.shadowDepth];
            const shadowAlpha = 1 - Math.exp(-8.0 * dt);

            _lightGoal.set(...activeProfile.keyLightPos);
            keyLight.position.lerp(_lightGoal, shadowAlpha);
            const targetKeyIntensity =
              activeProfile.keyLightIntensity * activeBackdrop.lighting.keyIntensityMult;
            keyLight.intensity += (targetKeyIntensity - keyLight.intensity) * shadowAlpha;

            const targetScaleX = activeProfile.contactScale[0];
            const targetScaleY = activeProfile.contactScale[1];
            const targetOffX = activeProfile.contactOffset[0];
            const targetOffZ = activeProfile.contactOffset[1];
            const targetOpacity = Math.min(0.84, activeProfile.contactOpacity * (0.76 + 0.24 * presetMult));

            turntable.contactShadowMesh.scale.x +=
              (targetScaleX - turntable.contactShadowMesh.scale.x) * shadowAlpha;
            turntable.contactShadowMesh.scale.y +=
              (targetScaleY - turntable.contactShadowMesh.scale.y) * shadowAlpha;
            turntable.contactShadowMesh.position.x +=
              (targetOffX - turntable.contactShadowMesh.position.x) * shadowAlpha;
            turntable.contactShadowMesh.position.z +=
              (targetOffZ - turntable.contactShadowMesh.position.z) * shadowAlpha;
            turntable.contactShadowMaterial.opacity +=
              (targetOpacity - turntable.contactShadowMaterial.opacity) * shadowAlpha;

            if (
              keyLight.position.distanceToSquared(_lightGoal) > 0.0005 ||
              Math.abs(targetScaleX - turntable.contactShadowMesh.scale.x) > 0.004 ||
              Math.abs(targetOpacity - turntable.contactShadowMaterial.opacity) > 0.004
            ) {
              keepAnimating = true;
            }

            // Project world key-light into active 3D product local space so fold shadows shift live on spin/orbit
            const activeModel = models[activePid];
            activeModel.group.updateWorldMatrix(true, false);
            activeModel.group.getWorldQuaternion(_worldQuat);
            _invModelQuat.copy(_worldQuat).invert();
            _localKeyDir.copy(keyLight.position).normalize().applyQuaternion(_invModelQuat);
            activeModel.shadowOverlayUniforms.uLocalKeyDir.value.copy(_localKeyDir);
          }

          renderer.render(scene, camera);

          const done = () => {
            renderBusy = false;
            if (!disposed && (renderDirty || keepAnimating)) {
              requestRender();
            }
          };

          if (isSoftwareGl) {
            afterDraw(done);
          } else {
            done();
          }
        });
      }

      // Kick off preloading all Envato studio photo blanks (T-Shirt + Hoodie) & baking Pass 1 wrinkle/AO maps
      (Object.keys(GARMENT_ENVATO_PRESETS) as EnvatoPhotoPresetKey[]).forEach((presetKey) => {
        const preset = GARMENT_ENVATO_PRESETS[presetKey];
        textureLoader.load(preset.src, (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          // Raw photographic sRGB bytes (decoded directly in Pass 1/2/3 shaders)
          tex.colorSpace = THREE.NoColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = maxAniso;
          tex.needsUpdate = true;
          envatoTextures[presetKey] = tex;

          // Pass 1: Bake high-precision multi-scale Scharr wrinkle normals, cavity AO & weave map once
          const wrinkleTarget = envatoRig.bakeWrinkleMap(renderer, tex, isSoftwareGl);
          envatoWrinkleTargets[presetKey] = wrinkleTarget;

          if (stateRef.current.activeEnvatoPresetKey === presetKey) {
            envatoRig.setGarmentTextures(tex, wrinkleTarget.texture);
            requestRender();
          }
        });
      });

      // Preload all generated lifestyle background scenes (SRGBColorSpace + aspect-correct cover fit)
      BACKDROP_SCENES.forEach((backdrop) => {
        if (!backdrop.src) return;
        textureLoader.load(backdrop.src, (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = maxAniso;
          backdropTextures[backdrop.id] = tex;
          if (stateRef.current.backdropId === backdrop.id) {
            applyBackdropState();
            requestRender();
          }
        });
      });

      function fitEnvatoCamera() {
        const aspect = Math.max(0.55, camera.aspect);
        const fitZ = aspect < 1.0 ? 3.55 / aspect : 3.52;
        camera.position.set(0, 1.06, fitZ);
        controls.target.set(0, 1.06, 0);
        camera.lookAt(0, 1.06, 0);
      }

      function transitionToPreset(preset: CameraPreset) {
        if (stateRef.current.isEnvatoPhoto) {
          fitEnvatoCamera();
          transitionActive = false;
          requestRender();
          return;
        }
        const activeModel = models[stateRef.current.productId];
        const focusY = activeModel.focusY;
        const [ox, oy, oz] = PRESET_OFFSETS[preset];
        _targetGoal.set(0, focusY, 0);
        _camGoal.set(ox, focusY + oy, oz);
        transitionActive = true;
        requestRender();
      }

      let prevSceneKey = '';

      function syncModelTransforms() {
        const {
          productId: pid,
          activeEnvatoPresetKey: presetKey,
          isEnvatoPhoto: photoActive,
          movePrintMode: movePrint,
          swatch: sw,
          placement: pl,
        } = stateRef.current;
        const targetColor = new THREE.Color(sw.hex);

        // Lock rotation on 2D Envato photo modes (Ghost/Hanger/Flat); enable full 360° orbit on 3D views
        controls.enabled = !movePrint;
        controls.enableRotate = !photoActive && !movePrint;
        controls.enableZoom = !movePrint;
        stagePivot.visible = !photoActive;
        envatoRig.group.visible = photoActive;
        applyBackdropState();

        const nextSceneKey = `${pid}:${presetKey ?? '3d'}`;
        const sceneChanged = nextSceneKey !== prevSceneKey;
        prevSceneKey = nextSceneKey;

        if (photoActive && presetKey) {
          // Crisp straight-on Envato studio photography with scroll-to-zoom inspection (no flat-card tilting)
          controls.minAzimuthAngle = 0;
          controls.maxAzimuthAngle = 0;
          controls.minPolarAngle = Math.PI * 0.5;
          controls.maxPolarAngle = Math.PI * 0.5;
          controls.minDistance = 2.15;
          controls.maxDistance = 4.9;

          const preset = GARMENT_ENVATO_PRESETS[presetKey];
          const tex = envatoTextures[presetKey] ?? null;
          const wrinkleTex = envatoWrinkleTargets[presetKey]?.texture ?? null;
          if (tex) {
            envatoRig.setGarmentTextures(tex, wrinkleTex);
          }
          envatoRig.uniforms.uGarmentColor.value.copy(targetColor);
          envatoRig.uniforms.uDisplaceStrength.value = preset.displaceStrength;
          envatoRig.uniforms.uPreserveHanger.value = preset.preserveHanger ? 1 : 0;
          envatoRig.uniforms.uCollarClipY.value = preset.collarClipY;
          envatoRig.uniforms.uPocketClipY.value = preset.pocketClipY;

          const printW = preset.printWidth * pl.scale;
          const printH = preset.printHeight * pl.scale;
          const printCx = preset.printCenterX + pl.offsetX * 0.18;
          const printCy = preset.printCenterY - pl.offsetY * 0.22;
          envatoRig.uniforms.uPrintRect.value.set(printCx, printCy, printW, printH);

          if (sceneChanged) {
            fitEnvatoCamera();
            controls.update();
          }
          transitionActive = false;
        } else {
          // Full 360-degree 3D Orbit controls
          controls.minAzimuthAngle = -Infinity;
          controls.maxAzimuthAngle = Infinity;
          controls.minPolarAngle = 0.25;
          controls.maxPolarAngle = Math.PI * 0.52;
          controls.minDistance = 2.1;
          controls.maxDistance = 6.8;

          // Update product-adaptive shadow camera frustum & turntable contact shadow silhouette
          const activeProfile = PRODUCT_SHADOW_PROFILES[pid];
          const presetMult = SHADOW_PRESET_MULTIPLIER[stateRef.current.shadowDepth];
          const fHalf = activeProfile.shadowFrustumHalfSize;
          if (keyLight.shadow.camera.right !== fHalf) {
            keyLight.shadow.camera.left = -fHalf;
            keyLight.shadow.camera.right = fHalf;
            keyLight.shadow.camera.top = fHalf + 0.4;
            keyLight.shadow.camera.bottom = -fHalf * 0.65;
            keyLight.shadow.camera.updateProjectionMatrix();
          }

          if (turntable.contactShadowMaterial.map !== productContactMaps[pid]) {
            turntable.contactShadowMaterial.map = productContactMaps[pid];
            turntable.contactShadowMaterial.needsUpdate = true;
          }

          (Object.values(models) as ProductModelHandle[]).forEach((m) => {
            m.group.visible = m.id === pid;
            if (m.id === pid) {
              m.shadowOverlayUniforms.uLightingParams.value.w = presetMult;

              if (m.onColorChange) {
                m.onColorChange(targetColor);
              } else {
                m.primaryMaterials.forEach((mat) => {
                  mat.color.copy(targetColor);
                });
              }

              if (m.updateArtworkPlacement) {
                m.updateArtworkPlacement(pl.scale, pl.offsetX, pl.offsetY);
              } else {
                m.artworkMesh.scale.set(
                  m.baseArtworkScale.x * pl.scale,
                  m.baseArtworkScale.y * pl.scale,
                  m.baseArtworkScale.z
                );
                if (m.id === 'mug') {
                  m.artworkMesh.rotation.y = pl.offsetX * 1.4;
                  m.artworkMesh.position.y = m.baseArtworkPos.y - pl.offsetY * m.offsetRangeY;
                } else {
                  m.artworkMesh.position.set(
                    m.baseArtworkPos.x + pl.offsetX * m.offsetRangeX,
                    m.baseArtworkPos.y - pl.offsetY * m.offsetRangeY,
                    m.baseArtworkPos.z
                  );
                }
              }
            }
          });
        }

        requestRender();
      }

      function applyArtworkTexture(d: DesignAsset, cutout: boolean) {
        const token = ++artworkLoadToken;
        exportArtworkForPod(d, cutout)
          .then(({ dataUrl }) => {
            if (disposed || token !== artworkLoadToken) return;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              if (disposed || token !== artworkLoadToken) return;
              const nextTex = new THREE.Texture(img);
              nextTex.colorSpace = THREE.SRGBColorSpace;
              nextTex.anisotropy = maxAniso;
              nextTex.needsUpdate = true;

              const oldTex = currentArtworkTexture;
              currentArtworkTexture = nextTex;

              (Object.values(models) as ProductModelHandle[]).forEach((m) => {
                m.artworkMaterial.map = nextTex;
                m.artworkMaterial.needsUpdate = true;
              });

              envatoRig.setArtworkTexture(nextTex);

              if (oldTex) oldTex.dispose();
              requestRender();
            };
            img.src = dataUrl;
          })
          .catch(() => {
            // Keep current texture if load fails
          });
      }

      const onControlStart = () => {
        transitionActive = false;
      };
      const onControlChange = () => {
        requestRender();
      };
      controls.addEventListener('start', onControlStart);
      controls.addEventListener('change', onControlChange);

      let lastW = width;
      let lastH = height;
      let resizeRafId = 0;

      const onResize = () => {
        resizeRafId = 0;
        if (!mountRef.current || disposed) return;
        const w = mountRef.current.clientWidth;
        const h = mountRef.current.clientHeight;
        if (w < 10 || h < 10) return;
        if (w === lastW && h === lastH) return;
        lastW = w;
        lastH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        const activeBgTex = backdropTextures[stateRef.current.backdropId];
        if (activeBgTex && stateRef.current.backdropId !== 'obsidian') {
          fitBackdropCover(activeBgTex);
        }
        if (stateRef.current.isEnvatoPhoto) {
          fitEnvatoCamera();
        }
        requestRender();
      };

      const scheduleResize = () => {
        if (disposed || resizeRafId) return;
        resizeRafId = window.requestAnimationFrame(onResize);
      };

      window.addEventListener('resize', scheduleResize);
      const resizeObserver = new ResizeObserver(scheduleResize);
      resizeObserver.observe(container);

      engineRef.current = {
        renderer,
        scene,
        camera,
        controls,
        requestRender,
        transitionToPreset,
        applyArtworkTexture,
        syncModelTransforms,
      };

      syncModelTransforms();
      applyArtworkTexture(stateRef.current.design, stateRef.current.placement.cutout);
      if (!stateRef.current.isEnvatoPhoto) {
        transitionToPreset('hero');
      }

      return () => {
        disposed = true;
        window.cancelAnimationFrame(frameId);
        if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
        window.clearTimeout(frameId);
        window.removeEventListener('resize', scheduleResize);
        resizeObserver.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.removeEventListener('change', onControlChange);
        controls.dispose();
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

        if (currentArtworkTexture) currentArtworkTexture.dispose();
        Object.values(envatoTextures).forEach((t) => t?.dispose());
        Object.values(envatoWrinkleTargets).forEach((rt) => rt?.dispose());
        Object.values(backdropTextures).forEach((t) => t?.dispose());
        envatoRig.disposeHelpers();
        cottonPbr.normalMap.dispose();
        cottonPbr.roughnessMap.dispose();
        ribNormalMap.dispose();
        neckLabelTex.dispose();
        fleeceBump.dispose();
        matteGrain.dispose();
        contactShadowTex.dispose();
        floorTex.dispose();
        Object.values(productShadowMaps).forEach((t) => t.dispose());
        Object.values(productContactMaps).forEach((t) => t.dispose());
        envTarget.dispose();

        scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.geometry?.dispose();
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((m) => m.dispose());
            } else {
              mesh.material?.dispose();
            }
          }
        });

        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        engineRef.current = null;
      };
    }, []);

    // React to product, mode, movePrintMode, swatch, or placement scale/offset updates
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.syncModelTransforms();
    }, [
      productId,
      tshirtViewMode,
      hoodieViewMode,
      capViewMode,
      toteViewMode,
      shadowDepth,
      backdropId,
      movePrintMode,
      swatch,
      placement.scale,
      placement.offsetX,
      placement.offsetY,
    ]);

    // Reframe smoothly when switching into a 3D Orbit view or changing product
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      if (!isEnvatoPhoto) {
        eng.transitionToPreset('hero');
      }
    }, [productId, isEnvatoPhoto]);

    // Update artwork texture when design or cutout toggle changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.applyArtworkTexture(design, placement.cutout);
    }, [design, placement.cutout]);

    // Trigger render loop when autoSpin toggles on
    useEffect(() => {
      if (autoSpin && !isEnvatoPhoto) {
        engineRef.current?.requestRender();
      }
    }, [autoSpin, isEnvatoPhoto]);

    // Only drag-reposition the artwork when user explicitly enables Move Print mode
    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      if (stateRef.current.isEnvatoPhoto && !stateRef.current.movePrintMode) {
        const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        lightTargetRef.current.x = Math.max(-1, Math.min(1, nx));
        lightTargetRef.current.y = Math.max(-1, Math.min(1, -ny));
        engineRef.current?.requestRender();
        return;
      }

      if (!stateRef.current.movePrintMode) return;
      const drag = dragRef.current;
      if (!drag?.active) return;

      const dx = (e.clientX - drag.startX) / (rect.width * 0.24);
      const dy = (e.clientY - drag.startY) / (rect.height * 0.28);
      stateRef.current.onChangePlacement({
        offsetX: Math.max(-0.85, Math.min(0.85, drag.startOffsetX + dx)),
        offsetY: Math.max(-0.85, Math.min(0.85, drag.startOffsetY + dy)),
      });
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!stateRef.current.movePrintMode || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        startOffsetX: stateRef.current.placement.offsetX,
        startOffsetY: stateRef.current.placement.offsetY,
      };
    };

    const handlePointerUp = () => {
      if (dragRef.current) {
        dragRef.current.active = false;
      }
      if (stateRef.current.isEnvatoPhoto) {
        lightTargetRef.current.x = 0;
        lightTargetRef.current.y = 0;
        engineRef.current?.requestRender();
      }
    };

    return (
      <div
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative w-full h-full overflow-hidden bg-[#060A13] select-none"
      >
        {/* Dedicated isolated WebGL mount container */}
        <div
          ref={mountRef}
          title={
            movePrintMode
              ? 'Drag to reposition print on garment'
              : isEnvatoPhoto
                ? 'Studio photo view · Scroll to zoom'
                : 'Drag to rotate 360° · Scroll to zoom'
          }
          className={`relative w-full h-full ${
            movePrintMode
              ? 'cursor-move'
              : isEnvatoPhoto
                ? 'cursor-default'
                : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Atmospheric AssetBench molten-gold & forge-red corner blooms (only in default Dark Studio) */}
        {backdropId === 'obsidian' && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -left-20 h-60 w-60 rounded-full bg-amber-500/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 -right-20 h-60 w-60 rounded-full bg-red-500/18 blur-3xl"
            />
          </>
        )}

        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#060A13]/95 text-center p-6">
            <p className="text-sm text-slate-300">
              WebGL 3D context paused — restoring studio viewport...
            </p>
          </div>
        )}
      </div>
    );
  }
);

ThreeMockupStage.displayName = 'ThreeMockupStage';
