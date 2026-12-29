import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { SecondaryMotionStage } from './SecondaryMotionStage';
import {
  ENGINE_FILE_TAG,
  cloneWithMap,
  colliderGeometry,
  colliderName,
  makeCollider,
  reduceTrack,
  renderMeshName,
  stripHelpers,
  writeGlb,
} from '../export/physicsExport';
import {
  ArrangerPreset,
  ArrangerPropKind,
  AutoMapResult,
  BoneColliderSpec,
  CameraPreset,
  ColliderShape,
  EngineExportFormat,
  ImportTargetRole,
  LiveTelemetry,
  PropAssetId,
  ToolId,
  WorkbenchConfig,
} from '../types/workbench';
import {
  computeCompoundBoxes,
  computeConvexHullGeometry,
  extractMeshData,
  generateRetopoCollisionMesh,
  runPhysicsDiagnostics,
} from '../physics/geometrySolvers';
import {
  CapsuleHitResult,
  SpringBoneChain,
  testCapsuleVsCapsule,
  VANGUARD_BONE_COLLIDERS,
} from '../physics/simulationSolvers';
import { CannonArrangerWorld, CannonRagdollWorld } from '../physics/cannonPhysics';
import {
  CharacterElementAnchors,
  fitCharacterMeshToRig,
  FittedBoneVolume,
} from '../physics/rigMeshFitter';
import {
  createArrangerPropMesh,
  createDetailedPropAsset,
  createMaterialPalette,
  createShieldAsset,
  createTrainingDummy,
  createVanguardCharacter,
  createWeaponAsset,
  EquipmentAssembly,
  MaterialPalette,
  VanguardRig,
} from './proceduralAssets';

// Pre-allocated scratch math helpers (zero per-frame GC)
const _vec1 = new THREE.Vector3();
const _vec2 = new THREE.Vector3();
const _vec3 = new THREE.Vector3();
const _vec4 = new THREE.Vector3();
const _quat1 = new THREE.Quaternion();
const _quat2 = new THREE.Quaternion();
const _down = new THREE.Vector3(0, -1, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const EXPORT_PREFIX_MAP: Record<EngineExportFormat, string> = {
  'unreal-ucx': 'UCX_',
  'unity-collider': 'COL_',
  'godot-colonly': '-colonly',
  'gltf-khr': 'KHR_collider_',
};

/** One recorded loop of the spring-bone step, in the file's own space. */
interface SpringBake {
  clip: THREE.AnimationClip;
  nodes: THREE.Object3D[];
}

export class PhysicsWorkbenchEngine {
  private container: HTMLElement;
  private resizeObserver: ResizeObserver;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private palette: MaterialPalette;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private config: WorkbenchConfig;
  private onTelemetry: (t: LiveTelemetry) => void;
  private onBoneSelected: (boneId: string | null) => void;
  private onContextLostChange?: (lost: boolean) => void;

  // Camera transition targets (damped, cancelled on user drag)
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;

  // Studio environment objects
  private floorGrid: THREE.GridHelper;
  private contactShadow: THREE.Mesh;

  // Shared Vanguard Rig & Equipment
  private vanguard: VanguardRig;
  private weaponAsm: EquipmentAssembly | null = null;
  private shieldAsm: EquipmentAssembly | null = null;
  private trainingDummy: { root: THREE.Group; pivot: THREE.Group };
  private dummyRecoilAngle = 0;
  private dummyRecoilVel = 0;
  private dummyRecoilAxis = new THREE.Vector3(1, 0, 0);

  // Imported Custom Character GLB (used on Character Factory, Equipment Animator, Animation Optimiser)
  private customCharacterRoot: THREE.Group | null = null;
  private customCharacterModel: THREE.Object3D | null = null;
  private customCharacterName: string | null = null;
  private customAllBones: THREE.Bone[] = [];
  private customNormScale = 1;
  // The model's own placement before it was resized for the stage; exports go back to it
  private customCharOwnMatrix = new THREE.Matrix4();
  private customPropOwnMatrix = new THREE.Matrix4();
  private customGlbClips: THREE.AnimationClip[] = [];
  private gltfLoader: GLTFLoader | null = null;
  private customCharMixer: THREE.AnimationMixer | null = null;
  private customCharClips: THREE.AnimationClip[] = [];
  private customCharAction: THREE.AnimationAction | null = null;
  private customCharBones: Record<string, THREE.Object3D> = {};
  private customCharRestLocalQuat = new Map<string, THREE.Quaternion>();
  private customCharRestLocalPos = new Map<string, THREE.Vector3>();
  private customCharRestWorldQuat = new Map<string, THREE.Quaternion>();
  private customAllBonesRestLocalQuat = new Map<THREE.Bone, THREE.Quaternion>();
  private customAllBonesRestLocalPos = new Map<THREE.Bone, THREE.Vector3>();
  private customCharPelvisRestWorldPos = new THREE.Vector3(0, 0.96, 0);
  private customRightHandSocket: THREE.Object3D | null = null;
  private customLeftHandSocket: THREE.Object3D | null = null;
  private customDynamicWeaponSocket: THREE.Object3D | null = null;
  private customCapeAnchor: THREE.Object3D | null = null;
  private customPlumeAnchor: THREE.Object3D | null = null;
  private customTasselAnchor: THREE.Object3D | null = null;
  private customColliderMeshes = new Map<string, THREE.Object3D>();
  private customHitboxMeshes = new Map<string, THREE.Mesh>();
  private customModelColMeshes: THREE.Mesh[] = [];
  private customModelHitMeshes: THREE.Mesh[] = [];
  private customFittedVolumes = new Map<string, FittedBoneVolume>();
  private customBoneWorldBounds = new Map<string, { center: THREE.Vector3; halfExtents: THREE.Vector3 }>();
  private builtInFittedVolumes = new Map<string, FittedBoneVolume>();
  private builtInBoneWorldBounds = new Map<string, { center: THREE.Vector3; halfExtents: THREE.Vector3 }>();
  private activeElementAnchors: CharacterElementAnchors | null = null;
  private customColliderHelperGroup: THREE.Group | null = null;
  private customSkeletonHelper: THREE.SkeletonHelper | null = null;
  private vanguardSkeletonGroup = new THREE.Group();
  private vanguardDynamicWeaponSocket = new THREE.Object3D();
  private lastAttachBoneKey = '';

  // Weapon Sweep Trail & Impact Visualizers
  private sweepHistory: { base: THREE.Vector3; tip: THREE.Vector3 }[] = [];
  private sweepRibbonMesh: THREE.Mesh;
  private impactMarkerGroup: THREE.Group;
  private impactNormalArrow: THREE.ArrowHelper;
  private prevWeaponTip = new THREE.Vector3();
  private weaponHitCount = 0;
  private weaponPeakImpulse = 0;
  private wasCollidingLastFrame = false;

  // Real cannon-es 6-DOF Humanoid Ragdoll
  private ragdollWorld = new CannonRagdollWorld();
  private ragdollVisualBoxes = new Map<string, THREE.LineSegments>();
  private ragdollDebugGroup = new THREE.Group();

  // Spring Bones (Cape, Plume, Tassel)
  private springGroup = new THREE.Group();
  private capeChain: SpringBoneChain;
  private plumeChain: SpringBoneChain;
  private tasselChain: SpringBoneChain;
  private springDebugLines: THREE.LineSegments;
  private springBodySpheresGroup = new THREE.Group();
  private lastBakedFrames = 0;
  private lastPrunedKeys = 0;
  private lastCompressionPct = 0;

  // Prop / Optimiser / Inspector / Retopology Stage
  private propStageGroup = new THREE.Group();
  private activePropMesh: THREE.Group | null = null;
  private colliderPreviewGroup = new THREE.Group();
  private inspectorOverlayGroup = new THREE.Group();
  private retopoPreviewGroup = new THREE.Group();
  private customGlbSource: THREE.Group | null = null;
  private customGlbName: string | null = null;

  // Real cannon-es Rigid-Body Asset Arranger Stage
  private arrangerStageGroup = new THREE.Group();
  private arrangerWorld = new CannonArrangerWorld();
  private contactDebugGroup = new THREE.Group();
  private contactArrowsPool: THREE.ArrowHelper[] = [];

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private animTime = 0;
  private telemetryTimer = 0;
  private ragdollFloorSnapWeight = 0;
  private pendingDeathRagdollHandoff = false;
  private autoDeathRagdollActive = false;
  private ragdollElapsed = 0;
  /** Straps on the character and its equipment; loaded when Secondary Motion is first opened. */
  private straps: SecondaryMotionStage | null = null;
  private strapsLoading: Promise<SecondaryMotionStage> | null = null;
  private cachedFloorMeshesRoot: THREE.Object3D | null = null;
  private cachedFloorMeshes: THREE.Mesh[] = [];

  private telemetry: LiveTelemetry = {
    diagnostics: null,
    weaponCollision: {
      isColliding: false,
      shieldBlocking: false,
      activeZone: 'Clear',
      tipSpeedMs: 0,
      peakImpulseNs: 0,
      penetrationMm: 0,
      hitCount: 0,
    },
    optimiser: {
      sourceTriangles: 0,
      colliderTriangles: 0,
      primitiveCount: 1,
      reductionPct: 0,
      volumeRatioPct: 100,
    },
    arranger: {
      bodyCount: 0,
      sleepingCount: 0,
      activeContacts: 0,
      maxStackHeightM: 0,
      peakImpactSpeedMs: 0,
      totalKineticEnergyJ: 0,
      penetrationAlert: false,
    },
    springBake: {
      chainBones: 10,
      activeCollisions: 0,
      maxTipVelocityMs: 0,
      bakedFrames: 0,
      prunedKeyframes: 0,
      compressionPct: 0,
    },
    retopo: {
      sourceTriangles: 0,
      generatedTriangles: 0,
      generatedVertices: 0,
      exportPrefix: 'UCX_',
      reductionPct: 0,
    },
    customGlbName: null,
    customCharacterName: null,
    characterBoneCount: 12,
    characterAnimNames: [],
    activeCharacterAnimIndex: 0,
    rigFit: null,
    characterThumbnail: null,
    animThumbnails: {},
    selectedBone: null,
  };

  private lastBuildKey = '';
  private lastWeaponKey = '';
  private lastShieldKey = '';

  constructor(
    container: HTMLElement,
    initialConfig: WorkbenchConfig,
    onTelemetry: (t: LiveTelemetry) => void,
    onBoneSelected: (boneId: string | null) => void,
    onContextLostChange?: (lost: boolean) => void
  ) {
    this.container = container;
    this.config = { ...initialConfig };
    this.onTelemetry = onTelemetry;
    this.onBoneSelected = onBoneSelected;
    this.onContextLostChange = onContextLostChange;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(container.clientWidth, 320);
    const initH = Math.max(container.clientHeight, 240);
    this.renderer.setSize(initW, initH);
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    // Deep AssetBench studio navy-charcoal viewport with horizon fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e15);
    this.scene.fog = new THREE.FogExp2(0x0b0e15, 0.044);

    // Studio PMREM RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, initW / initH, 0.05, 80);
    this.camera.position.set(2.9, 2.25, 3.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 0.85;
    this.controls.maxDistance = 15;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0.85, 0);
    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    // 3-Point Warm/Cool Studio Rig
    const hemiLight = new THREE.HemisphereLight(0xc2d8ff, 0x1b2130, 0.78);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
    keyLight.position.set(4.8, 8.2, 5.2);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4ff, 1.2);
    rimLight.position.set(-4.5, 4.0, -4.5);
    this.scene.add(rimLight);

    // Studio Floor, Contact Shadow & Architectural Grid (like AssetBench viewport)
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1420,
      roughness: 0.86,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.001;
    floor.receiveShadow = true;
    floor.userData = { isHelper: true };
    this.scene.add(floor);

    const contactTex = createContactShadowTexture();
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), contactMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.001;
    this.contactShadow.userData = { isHelper: true };
    this.scene.add(this.contactShadow);

    this.floorGrid = new THREE.GridHelper(18, 36, 0x324059, 0x1a2233);
    this.floorGrid.position.y = 0.0015;
    const gridMat = this.floorGrid.material as THREE.Material;
    gridMat.polygonOffset = true;
    gridMat.polygonOffsetFactor = -1;
    gridMat.polygonOffsetUnits = -1;
    this.floorGrid.userData = { isHelper: true };
    this.scene.add(this.floorGrid);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.palette = createMaterialPalette(maxAniso);

    // Vanguard Character Rig
    this.vanguard = createVanguardCharacter(this.palette);
    this.scene.add(this.vanguard.root);

    // Training Strike Dummy (Equipment Animator)
    this.trainingDummy = createTrainingDummy(this.palette);
    this.trainingDummy.root.position.set(0.05, 0, 1.18);
    this.scene.add(this.trainingDummy.root);

    // Weapon Sweep Trail Ribbon
    const ribbonGeo = new THREE.BufferGeometry();
    const ribbonVerts = new Float32Array(16 * 2 * 3);
    const ribbonIndices: number[] = [];
    for (let i = 0; i < 15; i++) {
      const a = i * 2;
      ribbonIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonVerts, 3));
    ribbonGeo.setIndex(ribbonIndices);
    this.sweepRibbonMesh = new THREE.Mesh(
      ribbonGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.sweepRibbonMesh.frustumCulled = false;
    this.sweepRibbonMesh.userData = { isHelper: true };
    this.scene.add(this.sweepRibbonMesh);

    // Impact Normal Arrow + Contact Ring
    this.impactMarkerGroup = new THREE.Group();
    this.impactMarkerGroup.add(
      new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.014, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      )
    );
    this.impactNormalArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(),
      0.48,
      0xf59e0b,
      0.12,
      0.08
    );
    this.impactMarkerGroup.add(this.impactNormalArrow);
    this.impactMarkerGroup.visible = false;
    this.impactMarkerGroup.userData = { isHelper: true };
    this.scene.add(this.impactMarkerGroup);

    // Built-in Robot Rig Skeleton Overlay (joint nodes + glowing links)
    this.vanguardSkeletonGroup.userData = { isHelper: true };
    this.vanguardSkeletonGroup.visible = false;
    this.buildVanguardSkeletonVisuals();
    this.scene.add(this.vanguardSkeletonGroup);

    // Cannon-es Ragdoll Collider Debug Wireframes
    this.ragdollDebugGroup.userData = { isHelper: true };
    this.rebuildRagdollDebugVisuals();
    this.ragdollDebugGroup.visible = false;
    this.scene.add(this.ragdollDebugGroup);

    // Spring-Bone Secondary Motion Stage
    this.capeChain = new SpringBoneChain([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.24, -0.05),
      new THREE.Vector3(0, -0.24, -0.04),
      new THREE.Vector3(0, -0.24, -0.03),
      new THREE.Vector3(0, -0.24, -0.02),
    ]);
    this.plumeChain = new SpringBoneChain([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.04, -0.14),
      new THREE.Vector3(0, -0.05, -0.14),
      new THREE.Vector3(0, -0.1, -0.13),
    ]);
    this.tasselChain = new SpringBoneChain([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.04, -0.15, 0),
      new THREE.Vector3(-0.02, -0.15, 0),
      new THREE.Vector3(0, -0.15, 0),
    ]);

    this.vanguard.capeSegments.forEach((m) => this.springGroup.add(m));
    this.vanguard.plumeSegments.forEach((m) => this.springGroup.add(m));
    this.vanguard.tasselSegments.forEach((m) => this.springGroup.add(m));

    const springLineGeo = new THREE.BufferGeometry();
    springLineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 6), 3));
    this.springDebugLines = new THREE.LineSegments(
      springLineGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8 })
    );
    this.springDebugLines.userData = { isHelper: true };
    this.springGroup.add(this.springDebugLines);

    const bodySphMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    for (let i = 0; i < 4; i++) {
      const sph = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), bodySphMat);
      sph.userData = { isHelper: true };
      this.springBodySpheresGroup.add(sph);
    }
    this.springGroup.add(this.springBodySpheresGroup);
    this.scene.add(this.springGroup);

    // Prop / Optimiser / Inspector / Retopo Stage
    this.propStageGroup.add(this.colliderPreviewGroup);
    this.propStageGroup.add(this.inspectorOverlayGroup);
    this.propStageGroup.add(this.retopoPreviewGroup);
    this.scene.add(this.propStageGroup);

    // Asset Arranger Stage + Contact Normal Pool
    this.scene.add(this.arrangerStageGroup);
    this.contactDebugGroup.userData = { isHelper: true };
    for (let i = 0; i < 32; i++) {
      const arr = new THREE.ArrowHelper(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(),
        0.34,
        0xf59e0b,
        0.09,
        0.06
      );
      arr.visible = false;
      this.contactArrowsPool.push(arr);
      this.contactDebugGroup.add(arr);
    }
    this.arrangerStageGroup.add(this.contactDebugGroup);

    this.syncEquipmentMeshes();
    this.setupArrangerStack(this.config.arrangerPreset);
    this.runBuiltInRigFit();
    this.rebuildActiveToolStage(true);
    this.frameCameraForTool(this.config.activeTool);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Capture crisp studio thumbnail of built-in AssetBench-Robot for preview cards
    this.captureCharacterThumbnail();

    // ResizeObserver ensures exact fit inside 3-column studio viewport
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.clock.start();
    this.tick();
  }

  private buildVanguardSkeletonVisuals() {
    const jointGeo = new THREE.SphereGeometry(0.026, 10, 8);
    const jointMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
    const boneNames = Object.keys(this.vanguard.bones);
    boneNames.forEach((id) => {
      const dot = new THREE.Mesh(jointGeo, jointMat);
      dot.name = `SkelJoint_${id}`;
      dot.userData = { isHelper: true, boneKey: id };
      dot.renderOrder = 25;
      this.vanguardSkeletonGroup.add(dot);
    });

    const linkGeo = new THREE.BufferGeometry();
    linkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 6), 3));
    const linkLines = new THREE.LineSegments(
      linkGeo,
      new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false })
    );
    linkLines.name = 'SkelLinks';
    linkLines.renderOrder = 24;
    linkLines.userData = { isHelper: true };
    this.vanguardSkeletonGroup.add(linkLines);
  }

  private syncVanguardSkeletonVisuals() {
    if (!this.vanguardSkeletonGroup.visible) return;
    this.vanguard.root.updateMatrixWorld(true);
    const b = this.vanguard.bones;
    for (const child of this.vanguardSkeletonGroup.children) {
      const key = child.userData.boneKey as string | undefined;
      if (key && b[key]) {
        b[key].getWorldPosition(child.position);
      }
    }
    const links = this.vanguardSkeletonGroup.getObjectByName('SkelLinks') as THREE.LineSegments | undefined;
    if (links) {
      const pairs: [string, string][] = [
        ['pelvis', 'spine'],
        ['spine', 'chest'],
        ['chest', 'head'],
        ['chest', 'l_upper_arm'],
        ['l_upper_arm', 'l_forearm'],
        ['chest', 'r_upper_arm'],
        ['r_upper_arm', 'r_forearm'],
        ['pelvis', 'l_thigh'],
        ['l_thigh', 'l_shin'],
        ['pelvis', 'r_thigh'],
        ['r_thigh', 'r_shin'],
      ];
      const attr = links.geometry.attributes.position as THREE.BufferAttribute;
      pairs.forEach(([aId, bId], idx) => {
        b[aId].getWorldPosition(_vec1);
        b[bId].getWorldPosition(_vec2);
        attr.setXYZ(idx * 2, _vec1.x, _vec1.y, _vec1.z);
        attr.setXYZ(idx * 2 + 1, _vec2.x, _vec2.y, _vec2.z);
      });
      attr.needsUpdate = true;
    }
  }

  private rebuildRagdollDebugVisuals() {
    this.disposeGroupChildren(this.ragdollDebugGroup);
    this.ragdollVisualBoxes.clear();
    const ragWireMat = new THREE.LineBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.85,
    });
    this.ragdollWorld.parts.forEach((part, id) => {
      const boxGeo = new THREE.BoxGeometry(
        part.halfExtents.x * 2,
        part.halfExtents.y * 2,
        part.halfExtents.z * 2
      );
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), ragWireMat.clone());
      boxGeo.dispose();
      wire.userData = { isHelper: true };
      this.ragdollVisualBoxes.set(id, wire);
      this.ragdollDebugGroup.add(wire);
    });
    ragWireMat.dispose();
  }

  /**
   * Pushes a cloned BufferGeometry slightly outward along its vertex normals (caching original
   * positions & normals on geo.userData) so Model Clone collision skins hug the exact silhouette
   * with zero z-fighting and respond live to the Global Box Padding slider.
   */
  private applyNormalInflation(geo: THREE.BufferGeometry, pushDist: number) {
    if (!geo.attributes.position) return;
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    // Optimised GLBs store packed, interleaved integers: unpack them, or the push writes into the wrong numbers
    for (const key of ['position', 'normal']) {
      const src = geo.attributes[key];
      if ((src as THREE.BufferAttribute).isBufferAttribute && src.array instanceof Float32Array) continue;
      const flat = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) {
        flat[i * 3] = src.getX(i);
        flat[i * 3 + 1] = src.getY(i);
        flat[i * 3 + 2] = src.getZ(i);
      }
      geo.setAttribute(key, new THREE.BufferAttribute(flat, 3));
    }
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
    if (!norm) return;

    let basePos = geo.userData.basePositions as Float32Array | undefined;
    if (!basePos || basePos.length !== pos.array.length) {
      basePos = new Float32Array(pos.array as ArrayLike<number>);
      geo.userData.basePositions = basePos;
    }

    const dst = pos.array as Float32Array;
    const nArr = norm.array as Float32Array;
    for (let i = 0; i < dst.length; i += 3) {
      dst[i] = basePos[i] + nArr[i] * pushDist;
      dst[i + 1] = basePos[i + 1] + nArr[i + 1] * pushDist;
      dst[i + 2] = basePos[i + 2] + nArr[i + 2] * pushDist;
    }
    pos.needsUpdate = true;
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }

  /**
   * Builds a bone-local duplicate BufferGeometry directly from the current model's actual meshes
   * attached to a bone (built-in robot / rigid sub-meshes) OR strongly weighted triangles of a
   * SkinnedMesh belonging to that bone.
   */
  private buildBoneModelDuplicateGeo(
    bone: THREE.Object3D,
    meshRoot: THREE.Object3D | null
  ): THREE.BufferGeometry | null {
    const positions: number[] = [];
    const normals: number[] = [];
    const tmpV = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const normalMat = new THREE.Matrix3();

    // 1. Direct rigid child meshes on this bone (without descending into child bones/equipment/helpers)
    const collectDirect = (node: THREE.Object3D, relMat: THREE.Matrix4) => {
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (child.userData?.isHelper || child.userData?.isEquipment || !child.visible) continue;
        // Stop at child skeleton bones (Bone_* on robot or THREE.Bone on GLB)
        if ((child as THREE.Bone).isBone || child.name.startsWith('Bone_') || child.name.endsWith('_hand_socket')) {
          continue;
        }
        child.updateMatrix();
        const childMat = relMat.clone().multiply(child.matrix);
        if (child instanceof THREE.Mesh && !(child as THREE.SkinnedMesh).isSkinnedMesh && child.geometry?.attributes?.position) {
          const g = child.geometry;
          if (!g.attributes.normal) g.computeVertexNormals();
          const posAttr = g.attributes.position;
          const normAttr = g.attributes.normal;
          const idx = g.index;
          normalMat.getNormalMatrix(childMat);

          const pushVert = (vi: number) => {
            tmpV.fromBufferAttribute(posAttr, vi).applyMatrix4(childMat);
            positions.push(tmpV.x, tmpV.y, tmpV.z);
            if (normAttr) {
              tmpN.fromBufferAttribute(normAttr, vi).applyMatrix3(normalMat).normalize();
              normals.push(tmpN.x, tmpN.y, tmpN.z);
            } else {
              normals.push(0, 1, 0);
            }
          };

          if (idx) {
            for (let k = 0; k < idx.count; k++) pushVert(idx.getX(k));
          } else {
            for (let k = 0; k < posAttr.count; k++) pushVert(k);
          }
        }
        collectDirect(child, childMat);
      }
    };

    collectDirect(bone, new THREE.Matrix4());

    // 2. Fallback for SkinnedMesh GLBs: extract exact triangles strongly weighted to this bone
    if (positions.length === 0 && meshRoot && (bone as THREE.Bone).isBone) {
      bone.updateMatrixWorld(true);
      const boneInv = bone.matrixWorld.clone().invert();
      const targetBones = new Set<THREE.Object3D>([bone]);
      // Include non-major leaf/twist children so fingers/visor/toes stay with their parent bone
      // Hands have no collider of their own: they belong to the forearm
      const majorBones = new Set(
        Object.entries(this.customCharBones)
          .filter(([slot]) => !slot.endsWith('_hand'))
          .map(([, b]) => b)
      );
      const addSubBones = (b: THREE.Object3D) => {
        for (const ch of b.children) {
          if ((ch as THREE.Bone).isBone && !majorBones.has(ch)) {
            targetBones.add(ch);
            addSubBones(ch);
          }
        }
      };
      addSubBones(bone);

      const meshes = this.getCharacterFloorMeshes(meshRoot);
      for (const mesh of meshes) {
        if (!(mesh as THREE.SkinnedMesh).isSkinnedMesh || !mesh.visible) continue;
        const sm = mesh as THREE.SkinnedMesh;
        const skel = sm.skeleton;
        if (!skel) continue;
        const skinIdx = sm.geometry.attributes.skinIndex;
        const skinWt = sm.geometry.attributes.skinWeight;
        if (!skinIdx || !skinWt) continue;

        const matchingBoneIndices = new Set<number>();
        skel.bones.forEach((sb, bi) => {
          if (targetBones.has(sb)) matchingBoneIndices.add(bi);
        });
        if (matchingBoneIndices.size === 0) continue;

        const belongs = (vi: number): boolean => {
          let wSum = 0;
          if (matchingBoneIndices.has(Math.round(skinIdx.getX(vi)))) wSum += skinWt.getX(vi);
          if (matchingBoneIndices.has(Math.round(skinIdx.getY(vi)))) wSum += skinWt.getY(vi);
          if (matchingBoneIndices.has(Math.round(skinIdx.getZ(vi)))) wSum += skinWt.getZ(vi);
          if (matchingBoneIndices.has(Math.round(skinIdx.getW(vi)))) wSum += skinWt.getW(vi);
          return wSum >= 0.45;
        };

        const idx = sm.geometry.index;
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(sm.geometry.attributes.position.count / 3);
        const triStep = triCount > 6000 ? Math.ceil(triCount / 6000) : 1;

        for (let t = 0; t < triCount; t += triStep) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          const hits = (belongs(i0) ? 1 : 0) + (belongs(i1) ? 1 : 0) + (belongs(i2) ? 1 : 0);
          if (hits < 2) continue;

          for (const vi of [i0, i1, i2]) {
            sm.getVertexPosition(vi, tmpV).applyMatrix4(sm.matrixWorld).applyMatrix4(boneInv);
            positions.push(tmpV.x, tmpV.y, tmpV.z);
          }
        }
      }
    }

    if (positions.length < 9) return null;
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (normals.length === positions.length) {
      out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    } else {
      out.computeVertexNormals();
    }
    return out;
  }

  private disposeCustomModelCloneColliders() {
    for (const m of this.customModelColMeshes) {
      m.parent?.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    for (const m of this.customModelHitMeshes) {
      m.parent?.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.customModelColMeshes = [];
    this.customModelHitMeshes = [];
  }

  /**
   * Duplicates the imported character's actual SkinnedMesh / Mesh geometry as a live-deforming
   * collision skin bound to the exact same skeleton, pushed slightly outward along normals.
   */
  private rebuildCustomModelCloneColliders() {
    this.disposeCustomModelCloneColliders();
    if (!this.customCharacterRoot || this.config.colliderShape !== 'mesh') return;

    const meshes = this.getCharacterFloorMeshes(this.customCharacterRoot);
    const pushWorld = 0.004 + (this.config.colliderInflation - 1.0) * 0.055;
    const wScale = new THREE.Vector3();

    for (const src of meshes) {
      if (!src.parent || !src.geometry?.attributes?.position) continue;
      src.updateMatrixWorld(true);
      src.getWorldScale(wScale);
      const avgScale = Math.max((Math.abs(wScale.x) + Math.abs(wScale.y) + Math.abs(wScale.z)) / 3, 0.0001);
      const localPush = pushWorld / avgScale;

      const wireGeo = src.geometry.clone();
      this.applyNormalInflation(wireGeo, localPush);
      const hitGeo = wireGeo.clone();
      hitGeo.userData.basePositions = wireGeo.userData.basePositions
        ? new Float32Array(wireGeo.userData.basePositions)
        : undefined;

      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        wireframe: true,
        transparent: true,
        opacity: 0.72,
        depthTest: !this.config.xrayColliders,
      });
      const hitMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        depthTest: !this.config.xrayColliders,
        side: THREE.DoubleSide,
      });

      let dupWire: THREE.Mesh;
      let dupHit: THREE.Mesh;

      if ((src as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = src as THREE.SkinnedMesh;
        const skWire = new THREE.SkinnedMesh(wireGeo, wireMat);
        skWire.bind(sm.skeleton, sm.bindMatrix);
        const skHit = new THREE.SkinnedMesh(hitGeo, hitMat);
        skHit.bind(sm.skeleton, sm.bindMatrix);
        dupWire = skWire;
        dupHit = skHit;
      } else {
        dupWire = new THREE.Mesh(wireGeo, wireMat);
        dupHit = new THREE.Mesh(hitGeo, hitMat);
      }

      for (const dup of [dupWire, dupHit]) {
        dup.name = `COL_MODEL_${src.name || 'mesh'}`;
        dup.position.copy(src.position);
        dup.quaternion.copy(src.quaternion);
        dup.scale.copy(src.scale);
        dup.frustumCulled = false;
        dup.userData = {
          isHelper: true,
          isModelCollider: true,
          avgWorldScale: avgScale,
        };
        src.parent.add(dup);
      }

      this.customModelColMeshes.push(dupWire);
      this.customModelHitMeshes.push(dupHit);
    }
  }

  private buildFittedColliderPair(
    vol: FittedBoneVolume,
    spec: BoneColliderSpec,
    shape: ColliderShape,
    sourceBone?: THREE.Object3D | null,
    meshRoot?: THREE.Object3D | null
  ): { colObj: THREE.Object3D; hitMesh: THREE.Mesh } {
    const zoneColors: Record<string, number> = {
      head: 0xf43f5e,
      torso: 0xf59e0b,
      limbs: 0x38bdf8,
    };

    const meta = {
      isHelper: true,
      boneId: spec.id,
      hitboxZone: spec.zone,
      isBox: shape === 'box' || shape === 'hull' || shape === 'sphere',
      isModelDuplicate: false,
      baseLocalPos: vol.localCenter.clone(),
      boneWorldScale: vol.boneWorldScale.clone(),
      localAxisQuat: vol.localAxisQuat.clone(),
      localHalfExtents: vol.localHalfExtents.clone(),
    };

    const makeEdgePair = (solidGeo: THREE.BufferGeometry) => {
      const edgesGeo = new THREE.EdgesGeometry(solidGeo, shape === 'box' ? 1 : 12);
      const colObj = new THREE.LineSegments(
        edgesGeo,
        new THREE.LineBasicMaterial({
          color: 0x22c55e,
          transparent: true,
          opacity: 0.92,
        })
      );
      colObj.name = `COL_${spec.id}`;
      colObj.userData = { ...meta };

      const hitMesh = new THREE.Mesh(
        solidGeo,
        new THREE.MeshBasicMaterial({
          color: zoneColors[spec.zone] ?? 0x38bdf8,
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
        })
      );
      hitMesh.name = `HITBOX_${spec.id}`;
      hitMesh.layers.set(1);
      hitMesh.userData = { ...meta };
      return { colObj, hitMesh };
    };

    const makeWirePair = (solidGeo: THREE.BufferGeometry, isDup = false) => {
      const pairMeta = isDup
        ? {
            ...meta,
            isModelDuplicate: true,
            baseLocalPos: new THREE.Vector3(0, 0, 0),
          }
        : meta;
      const colObj = new THREE.Mesh(
        solidGeo,
        new THREE.MeshBasicMaterial({
          color: 0x22c55e,
          wireframe: true,
          transparent: true,
          opacity: isDup ? 0.72 : 0.78,
        })
      );
      colObj.name = `COL_${spec.id}`;
      colObj.userData = { ...pairMeta };

      const hitGeo = solidGeo.clone();
      if (solidGeo.userData.basePositions) {
        hitGeo.userData.basePositions = new Float32Array(solidGeo.userData.basePositions);
      }
      const hitMesh = new THREE.Mesh(
        hitGeo,
        new THREE.MeshBasicMaterial({
          color: zoneColors[spec.zone] ?? 0x38bdf8,
          transparent: true,
          opacity: isDup ? 0.18 : 0.22,
          depthWrite: false,
          side: isDup ? THREE.DoubleSide : THREE.FrontSide,
        })
      );
      hitMesh.name = `HITBOX_${spec.id}`;
      hitMesh.layers.set(1);
      hitMesh.userData = { ...pairMeta };
      return { colObj, hitMesh };
    };

    if (shape === 'mesh' && sourceBone) {
      const dupGeo = this.buildBoneModelDuplicateGeo(sourceBone, meshRoot ?? null);
      if (dupGeo) {
        const avgS = Math.max(
          (vol.boneWorldScale.x + vol.boneWorldScale.y + vol.boneWorldScale.z) / 3,
          0.0001
        );
        const pushLocal = (0.004 + (this.config.colliderInflation - 1.0) * 0.055) / avgS;
        this.applyNormalInflation(dupGeo, pushLocal);
        return makeWirePair(dupGeo, true);
      }
    }

    const sx = Math.max(0.002, vol.localHalfExtents.x * 2);
    const sy = Math.max(0.002, vol.localHalfExtents.y * 2);
    const sz = Math.max(0.002, vol.localHalfExtents.z * 2);

    if (shape === 'box') {
      return makeEdgePair(new THREE.BoxGeometry(sx, sy, sz));
    }

    if (shape === 'sphere') {
      // Ellipsoid-fitted sphere enclosing the bone volume cleanly (true sphere on symmetric heads/joints!)
      const sphereGeo = new THREE.SphereGeometry(0.5, 16, 12);
      sphereGeo.scale(sx, sy, sz);
      return makeWirePair(sphereGeo);
    }

    if (shape === 'cylinder') {
      const totalH = Math.max(0.01, vol.capsuleLength + vol.capsuleRadius * 1.9);
      const cylGeo = new THREE.CylinderGeometry(
        Math.max(0.002, vol.capsuleRadius),
        Math.max(0.002, vol.capsuleRadius),
        totalH,
        14
      );
      return makeEdgePair(cylGeo);
    }

    if (shape === 'hull' && vol.localPoints.length >= 12) {
      const { geometry } = computeConvexHullGeometry(vol.localPoints, 24);
      return makeEdgePair(geometry);
    }

    // Default / 'capsule'
    const capGeo = new THREE.CapsuleGeometry(
      Math.max(0.002, vol.capsuleRadius),
      Math.max(0.005, vol.capsuleLength),
      6,
      12
    );
    return makeWirePair(capGeo);
  }

  private disposeColliderMaps(
    colMap: Map<string, THREE.Object3D>,
    hitMap: Map<string, THREE.Mesh>
  ) {
    colMap.forEach((obj) => {
      obj.parent?.remove(obj);
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
    hitMap.forEach((m) => {
      m.parent?.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    colMap.clear();
    hitMap.clear();
  }

  private runBuiltInRigFit() {
    this.vanguard.root.updateMatrixWorld(true);
    const mapped: Record<string, THREE.Object3D> = {
      ...this.vanguard.bones,
      r_hand: this.vanguard.rightHandSocket,
      l_hand: this.vanguard.leftHandSocket,
    };
    const fakeBones = Object.entries(this.vanguard.bones).map(([id, obj]) => {
      obj.name = id;
      return obj as unknown as THREE.Bone;
    });
    const fit = fitCharacterMeshToRig(this.vanguard.root, mapped, fakeBones, false);
    this.builtInFittedVolumes = fit.volumes;
    this.builtInBoneWorldBounds = fit.boneWorldBounds;
    this.activeElementAnchors = fit.elementAnchors;
    this.telemetry.rigFit = fit.summary;
    this.telemetry.characterBoneCount = Object.keys(this.vanguard.bones).length;

    // Replace hardcoded knight capsules with exact mesh-fitted Boxes / Capsules on AssetBench-Robot!
    this.disposeColliderMaps(this.vanguard.colliderMeshes, this.vanguard.hitboxMeshes);

    const ragdollMap = new Map<
      string,
      { worldCenter: THREE.Vector3; worldHalfExtents: THREE.Vector3; jointWorldPos?: THREE.Vector3 }
    >();

    VANGUARD_BONE_COLLIDERS.forEach((spec) => {
      const vol = fit.volumes.get(spec.id);
      if (!vol) return;

      const ov = this.config.boneOverrides[spec.id];
      const worldCenter = vol.worldCenter.clone();
      const worldHalfExtents = vol.worldHalfExtents.clone();
      if (ov) {
        worldCenter.x += ov.offsetX;
        worldCenter.y += ov.offsetY;
        worldCenter.z += ov.offsetZ;
        worldHalfExtents.x *= ov.scaleX;
        worldHalfExtents.y *= ov.scaleY;
        worldHalfExtents.z *= ov.scaleZ;
      }
      const targetBone = this.vanguard.bones[spec.id] ?? this.vanguard.root;
      const jointWorldPos = targetBone.getWorldPosition(new THREE.Vector3());
      ragdollMap.set(spec.id, { worldCenter, worldHalfExtents, jointWorldPos });

      const effShape: ColliderShape = ov?.shape ?? this.config.colliderShape;
      const { colObj, hitMesh } = this.buildFittedColliderPair(
        vol,
        spec,
        effShape,
        targetBone,
        this.vanguard.root
      );
      if (colObj.userData.isModelDuplicate) {
        colObj.position.set(0, 0, 0);
        hitMesh.position.set(0, 0, 0);
      } else {
        colObj.position.copy(vol.localCenter);
        hitMesh.position.copy(vol.localCenter);
        if (effShape === 'capsule' || effShape === 'cylinder') {
          colObj.quaternion.copy(vol.localAxisQuat);
          hitMesh.quaternion.copy(vol.localAxisQuat);
        }
      }
      targetBone.add(colObj, hitMesh);
      this.vanguard.colliderMeshes.set(spec.id, colObj);
      this.vanguard.hitboxMeshes.set(spec.id, hitMesh);
    });

    // Sync cannon-es ragdoll rigid bodies to the robot's exact fitted mesh bounds!
    this.ragdollWorld.rebuildFromFittedRig(ragdollMap);
    this.rebuildRagdollDebugVisuals();
    this.updateBoneSelectionVisuals();
  }

  private captureCharacterThumbnail() {
    try {
      const prevCamPos = this.camera.position.clone();
      const prevTarget = this.controls.target.clone();
      const prevAspect = this.camera.aspect;

      // Temporarily hide helpers/grid & non-character stages for crisp studio action frames
      const prevGrid = this.floorGrid.visible;
      const prevVanguard = this.vanguard.root.visible;
      const prevCustom = this.customCharacterRoot?.visible ?? false;
      const prevDummy = this.trainingDummy.root.visible;
      const prevProp = this.propStageGroup.visible;
      const prevArranger = this.arrangerStageGroup.visible;
      const prevSpring = this.springGroup.visible;
      const prevSkel = this.vanguardSkeletonGroup.visible;
      const prevCustomSkel = this.customSkeletonHelper?.visible ?? false;
      const prevRag = this.ragdollDebugGroup.visible;
      const prevWeaponVis = this.weaponAsm?.group.visible ?? false;
      const prevShieldVis = this.shieldAsm?.group.visible ?? false;
      const prevWeaponColVis = this.weaponAsm?.colliderMesh.visible ?? false;
      const prevShieldColVis = this.shieldAsm?.colliderMesh.visible ?? false;
      const prevShadowPos = this.contactShadow.position.clone();
      const prevShadowScale = this.contactShadow.scale.clone();

      this.floorGrid.visible = false;
      this.trainingDummy.root.visible = false;
      this.propStageGroup.visible = false;
      this.arrangerStageGroup.visible = false;
      this.springGroup.visible = false;
      this.vanguardSkeletonGroup.visible = false;
      this.ragdollDebugGroup.visible = false;
      if (this.customSkeletonHelper) this.customSkeletonHelper.visible = false;

      this.vanguard.colliderMeshes.forEach((m) => (m.visible = false));
      this.vanguard.hitboxMeshes.forEach((m) => (m.visible = false));
      this.customColliderMeshes.forEach((m) => (m.visible = false));
      this.customHitboxMeshes.forEach((m) => (m.visible = false));
      this.customModelColMeshes.forEach((m) => (m.visible = false));
      this.customModelHitMeshes.forEach((m) => (m.visible = false));

      if (this.weaponAsm) {
        this.weaponAsm.group.visible = false;
        this.weaponAsm.colliderMesh.visible = false;
      }
      if (this.shieldAsm) {
        this.shieldAsm.group.visible = false;
        this.shieldAsm.colliderMesh.visible = false;
      }

      const oldSize = this.renderer.getSize(new THREE.Vector2());
      this.renderer.setSize(136, 136, false);
      this.camera.aspect = 1;

      const shoot = (
        camPos: [number, number, number],
        lookAt: [number, number, number]
      ): string => {
        this.camera.position.set(camPos[0], camPos[1], camPos[2]);
        this.camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
        this.camera.updateProjectionMatrix();
        this.renderer.render(this.scene, this.camera);
        return this.renderer.domElement.toDataURL('image/jpeg', 0.86);
      };

      const thumbs: Record<string, string> = {};
      let heroPortrait: string | null = null;

      if (this.customCharacterRoot) {
        this.vanguard.root.visible = false;
        this.customCharacterRoot.visible = true;

        const savedRootPos = this.customCharacterRoot.position.clone();
        const savedRootQuat = this.customCharacterRoot.quaternion.clone();
        const savedAnimIdx = this.telemetry.activeCharacterAnimIndex;
        const savedActionTime = this.customCharAction?.time ?? 0;

        const measurePosedBounds = () => {
          this.customCharacterRoot!.updateMatrixWorld(true);
          const meshes = this.getCharacterFloorMeshes(this.customCharacterRoot!);
          let totalVerts = 0;
          for (let m = 0; m < meshes.length; m++) {
            if (meshes[m].visible) totalVerts += meshes[m].geometry.attributes.position.count;
          }
          const stride = Math.max(1, Math.floor(totalVerts / 900));
          let minY = Infinity;
          let maxY = -Infinity;
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          for (let m = 0; m < meshes.length; m++) {
            const mesh = meshes[m];
            if (!mesh.visible) continue;
            const posAttr = mesh.geometry.attributes.position;
            const count = posAttr.count;
            const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
            const skinned = mesh as THREE.SkinnedMesh;
            for (let i = 0; i < count; i += stride) {
              if (isSkinned) skinned.getVertexPosition(i, _vec3);
              else _vec3.fromBufferAttribute(posAttr, i);
              _vec3.applyMatrix4(mesh.matrixWorld);
              if (_vec3.y < minY) minY = _vec3.y;
              if (_vec3.y > maxY) maxY = _vec3.y;
              if (_vec3.x < minX) minX = _vec3.x;
              if (_vec3.x > maxX) maxX = _vec3.x;
              if (_vec3.z < minZ) minZ = _vec3.z;
              if (_vec3.z > maxZ) maxZ = _vec3.z;
            }
          }
          if (!Number.isFinite(minY)) {
            return { minY: 0, maxY: 1.8, cx: 0, cy: 0.9, cz: 0, span: 1.8 };
          }
          const span = Math.max(maxY - minY, maxX - minX, maxZ - minZ, 0.7);
          return {
            minY,
            maxY,
            cx: (minX + maxX) * 0.5,
            cy: (minY + maxY) * 0.5,
            cz: (minZ + maxZ) * 0.5,
            span,
          };
        };

        const shootCustomFramed = (angleBias: 'hero' | 'stride' | 'floor') => {
          const b = measurePosedBounds();
          const dist = Math.max(1.75, b.span * 1.32);
          if (angleBias === 'floor' || b.cy < 0.55) {
            return shoot(
              [b.cx + dist * 0.52, Math.max(0.95, b.cy + dist * 0.55), b.cz + dist * 0.82],
              [b.cx, Math.max(0.22, b.cy), b.cz]
            );
          }
          if (angleBias === 'stride') {
            return shoot(
              [b.cx + dist * 0.58, b.cy + 0.16, b.cz + dist * 0.84],
              [b.cx, b.cy, b.cz]
            );
          }
          return shoot(
            [b.cx + dist * 0.34, b.cy + 0.18, b.cz + dist * 0.96],
            [b.cx, b.cy, b.cz]
          );
        };

        if (this.customCharMixer && this.customCharClips.length > 0) {
          let hitClipKey: string | null = null;
          let deathClipKey: string | null = null;
          let idleClipKey: string | null = null;

          const clipLimit = Math.min(this.customCharClips.length, 16);
          for (let i = 0; i < clipLimit; i++) {
            const clip = this.customCharClips[i];
            const name = clip.name || `Clip ${i + 1}`;
            const dur = Math.max(clip.duration, 0.01);

            // Pick each clip's most expressive action frame timestamp
            let ratio = 0.25;
            let angle: 'hero' | 'stride' | 'floor' = 'hero';
            if (/death|die|dead|fall|knock|ragdoll/i.test(name)) {
              ratio = 0.8;
              angle = 'floor';
            } else if (/jump|leap|hop/i.test(name)) {
              ratio = 0.42;
              angle = 'stride';
            } else if (/walk|run|sprint|jog/i.test(name)) {
              ratio = 0.28;
              angle = 'stride';
            } else if (/attack|melee|slash|punch|kick|special|ability|cast|hit|victory|cheer/i.test(name)) {
              ratio = 0.46;
              angle = 'stride';
            } else if (/idle|stand|breath/i.test(name)) {
              ratio = 0.15;
              angle = 'hero';
            }

            this.customCharacterRoot.position.set(0, 0, 0);
            this.customCharacterRoot.quaternion.identity();
            this.customCharMixer.stopAllAction();
            const act = this.customCharMixer.clipAction(clip);
            act.reset().play();
            act.time = dur * ratio;
            this.customCharMixer.update(0);

            const isAirborne = /jump|leap|fly|hover|air/i.test(name);
            this.snapCharacterTargetToFloor(
              this.customCharacterRoot,
              this.customCharacterRoot,
              isAirborne
            );

            const img = shootCustomFramed(angle);
            const key = `clip-${i}`;
            thumbs[key] = img;
            thumbs[`eq-clip-${i}`] = img;
            thumbs[`spr-clip-${i}`] = img;

            if (!idleClipKey && /idle/i.test(name)) idleClipKey = key;
            if (!hitClipKey && /hit|damage|impact|hurt|stagger/i.test(name)) hitClipKey = key;
            if (!deathClipKey && /death|die|fall|knock/i.test(name)) deathClipKey = key;
          }

          heroPortrait = thumbs[idleClipKey ?? 'clip-0'] ?? null;
          thumbs['hit'] = thumbs[hitClipKey ?? 'clip-0'] ?? heroPortrait ?? '';
          thumbs['ragdoll'] = thumbs[deathClipKey ?? 'clip-0'] ?? heroPortrait ?? '';

          // If GLB had no dedicated death clip, capture a fallen pose for the ragdoll button
          if (!deathClipKey) {
            this.customCharacterRoot.position.set(0, 0.24, 0);
            this.customCharacterRoot.rotation.set(-1.35, 0.3, 0.25);
            this.snapCharacterTargetToFloor(this.customCharacterRoot, this.customCharacterRoot, false);
            thumbs['ragdoll'] = shootCustomFramed('floor');
          }

          // Restore previously active animation clip & playback time
          this.customCharacterRoot.position.copy(savedRootPos);
          this.customCharacterRoot.quaternion.copy(savedRootQuat);
          this.customCharMixer.stopAllAction();
          const restoreClip = this.customCharClips[savedAnimIdx] ?? this.customCharClips[0];
          const restoreAct = this.customCharMixer.clipAction(restoreClip);
          restoreAct.reset().play();
          restoreAct.time = savedActionTime;
          this.customCharMixer.update(0);
          this.customCharAction = restoreAct;
          this.customCharacterRoot.updateMatrixWorld(true);
        } else {
          // Static / un-animated custom GLB: capture hero, angled action, and fallen ragdoll frames
          this.customCharacterRoot.position.set(0, 0, 0);
          this.customCharacterRoot.quaternion.identity();
          this.snapCharacterTargetToFloor(this.customCharacterRoot, this.customCharacterRoot, false);
          heroPortrait = shootCustomFramed('hero');
          thumbs['idle'] = heroPortrait;

          this.customCharacterRoot.rotation.set(-0.28, 0.45, 0.14);
          this.snapCharacterTargetToFloor(this.customCharacterRoot, this.customCharacterRoot, false);
          thumbs['hit'] = shootCustomFramed('stride');

          this.customCharacterRoot.position.set(0, 0.24, 0);
          this.customCharacterRoot.rotation.set(-1.38, 0.32, 0.26);
          this.snapCharacterTargetToFloor(this.customCharacterRoot, this.customCharacterRoot, false);
          thumbs['ragdoll'] = shootCustomFramed('floor');

          this.customCharacterRoot.position.copy(savedRootPos);
          this.customCharacterRoot.quaternion.copy(savedRootQuat);
          this.customCharacterRoot.updateMatrixWorld(true);
        }

        // Also map spring-bone mode cards for custom characters
        thumbs['spr-run'] =
          thumbs[
            Object.keys(thumbs).find((k) => {
              const m = k.match(/^clip-(\d+)$/);
              return m && /run|sprint/i.test(this.telemetry.characterAnimNames[Number(m[1])] ?? '');
            }) ?? 'clip-0'
          ] ??
          heroPortrait ??
          '';
        thumbs['spr-jump'] =
          thumbs[
            Object.keys(thumbs).find((k) => {
              const m = k.match(/^clip-(\d+)$/);
              return m && /jump|leap/i.test(this.telemetry.characterAnimNames[Number(m[1])] ?? '');
            }) ?? 'clip-0'
          ] ??
          heroPortrait ??
          '';
        thumbs['spr-turn'] = heroPortrait ?? '';
        thumbs['spr-wind'] = heroPortrait ?? '';
      } else {
        // Built-in AssetBench-Robot: render distinct peak action poses for every card!
        this.vanguard.root.visible = true;
        const b = this.vanguard.bones;

        const snapAndShootRobot = (
          camPos: [number, number, number],
          lookAt: [number, number, number],
          allowAirborne = false
        ) => {
          this.snapCharacterTargetToFloor(b.pelvis, this.vanguard.root, allowAirborne);
          return shoot(camPos, lookAt);
        };

        // 1. Idle (hero 3/4 portrait)
        this.resetCharacterPose();
        b.head.rotation.y = 0.08;
        b.l_upper_arm.rotation.set(0.04, 0, -0.14);
        b.r_upper_arm.rotation.set(0.04, 0, 0.14);
        heroPortrait = snapAndShootRobot([0.72, 1.12, 2.35], [0, 0.92, 0]);
        thumbs['idle'] = heroPortrait;

        // 2. Walk (clear mid-stride 3/4 side silhouette)
        this.resetCharacterPose();
        b.pelvis.rotation.y = 0.12;
        b.chest.rotation.y = -0.16;
        b.l_thigh.rotation.x = 0.54;
        b.l_shin.rotation.x = 0.25;
        b.r_thigh.rotation.x = -0.48;
        b.r_shin.rotation.x = 0.62;
        b.l_upper_arm.rotation.x = -0.52;
        b.l_forearm.rotation.x = -0.35;
        b.r_upper_arm.rotation.x = 0.5;
        b.r_forearm.rotation.x = -0.45;
        thumbs['walk'] = snapAndShootRobot([1.35, 1.05, 1.95], [0, 0.9, 0]);

        // 3. Run (forward-leaning sprint with dramatic leg/arm scissor)
        this.resetCharacterPose();
        b.pelvis.rotation.y = 0.18;
        b.spine.rotation.x = 0.26;
        b.chest.rotation.y = -0.26;
        b.head.rotation.x = -0.16;
        b.l_thigh.rotation.x = 0.88;
        b.l_shin.rotation.x = 0.45;
        b.r_thigh.rotation.x = -0.78;
        b.r_shin.rotation.x = 1.05;
        b.l_upper_arm.rotation.x = -0.92;
        b.l_forearm.rotation.x = -1.05;
        b.r_upper_arm.rotation.x = 0.82;
        b.r_forearm.rotation.x = -0.95;
        thumbs['run'] = snapAndShootRobot([1.45, 1.04, 1.85], [0, 0.88, 0]);
        thumbs['spr-run'] = thumbs['run'];

        // 4. Jump (airborne tucked peak with raised arms!)
        this.resetCharacterPose();
        b.pelvis.position.y = 1.38;
        b.spine.rotation.x = -0.08;
        b.l_thigh.rotation.x = -0.55;
        b.l_shin.rotation.x = 0.98;
        b.r_thigh.rotation.x = -0.35;
        b.r_shin.rotation.x = 0.82;
        b.l_upper_arm.rotation.set(-2.05, 0, -0.42);
        b.l_forearm.rotation.x = -0.35;
        b.r_upper_arm.rotation.set(-2.15, 0, 0.42);
        b.r_forearm.rotation.x = -0.35;
        thumbs['jump'] = snapAndShootRobot([1.18, 1.24, 2.38], [0, 1.08, 0], true);
        thumbs['spr-jump'] = thumbs['jump'];

        // 5. Melee Attack (dynamic twisting strike)
        this.resetCharacterPose();
        b.pelvis.rotation.y = 0.25;
        b.spine.rotation.x = 0.14;
        b.spine.rotation.y = 0.48;
        b.chest.rotation.y = 0.42;
        b.r_upper_arm.rotation.set(-1.55, 0.25, 0.68);
        b.r_forearm.rotation.set(-0.5, 0, 0);
        b.l_upper_arm.rotation.set(-0.62, 0.35, -0.38);
        b.l_forearm.rotation.set(-0.95, 0.3, 0);
        b.l_thigh.rotation.set(0.32, 0, -0.14);
        b.l_shin.rotation.x = 0.25;
        b.r_thigh.rotation.set(-0.34, 0, 0.14);
        b.r_shin.rotation.x = 0.32;
        thumbs['melee'] = snapAndShootRobot([1.15, 1.14, 2.15], [0, 0.94, 0]);

        // 6. Victory (both arms raised high in a cheer!)
        this.resetCharacterPose();
        b.pelvis.position.y = 1.02;
        b.head.rotation.x = -0.18;
        b.l_upper_arm.rotation.set(-2.55, 0, -0.42);
        b.r_upper_arm.rotation.set(-2.55, 0, 0.42);
        b.l_thigh.rotation.z = -0.08;
        b.r_thigh.rotation.z = 0.08;
        thumbs['victory'] = snapAndShootRobot([0.7, 1.18, 2.45], [0, 1.02, 0]);

        // 7. Hit Reaction (knocked back recoil)
        this.resetCharacterPose();
        b.spine.rotation.set(-0.36, 0.24, 0.08);
        b.chest.rotation.set(-0.24, 0.22, 0.06);
        b.head.rotation.set(-0.32, -0.18, 0.12);
        b.l_upper_arm.rotation.set(-0.72, 0, -0.82);
        b.l_forearm.rotation.x = -0.55;
        b.r_upper_arm.rotation.set(-0.55, 0, 0.88);
        b.r_forearm.rotation.x = -0.45;
        b.l_thigh.rotation.x = 0.25;
        b.r_thigh.rotation.x = -0.32;
        b.r_shin.rotation.x = 0.55;
        thumbs['hit'] = snapAndShootRobot([1.18, 1.12, 2.18], [0, 0.92, 0]);

        // 8. Death / Ragdoll (sprawled fallen pose on the studio floor!)
        this.resetCharacterPose();
        b.pelvis.position.set(0, 0.24, 0);
        b.pelvis.rotation.set(-1.38, 0.32, 0.24);
        b.spine.rotation.set(0.18, 0.14, -0.12);
        b.chest.rotation.set(0.14, -0.18, 0.15);
        b.head.rotation.set(0.28, 0.42, -0.25);
        b.l_upper_arm.rotation.set(-0.45, 0.2, -1.15);
        b.l_forearm.rotation.set(-0.55, 0, 0);
        b.r_upper_arm.rotation.set(0.35, -0.3, 1.05);
        b.r_forearm.rotation.set(-0.65, 0, 0);
        b.l_thigh.rotation.set(0.28, 0.18, -0.22);
        b.l_shin.rotation.set(0.62, 0, 0);
        b.r_thigh.rotation.set(-0.18, -0.22, 0.28);
        b.r_shin.rotation.set(0.38, 0, 0);
        thumbs['ragdoll'] = snapAndShootRobot([0.95, 1.28, 1.85], [0, 0.22, 0.15]);

        // 9. Animation Optimiser extra poses (Hero Turn & Wind Gust)
        this.resetCharacterPose();
        b.pelvis.rotation.y = 1.35;
        b.chest.rotation.y = 0.38;
        b.head.rotation.y = 0.28;
        b.l_upper_arm.rotation.set(-0.35, 0, -0.45);
        b.r_upper_arm.rotation.set(0.35, 0, 0.45);
        thumbs['spr-turn'] = snapAndShootRobot([0.95, 1.14, 2.25], [0, 0.94, 0]);

        this.resetCharacterPose();
        b.spine.rotation.x = 0.14;
        b.chest.rotation.x = 0.12;
        b.l_upper_arm.rotation.set(0.32, 0, -0.24);
        b.r_upper_arm.rotation.set(0.32, 0, 0.24);
        thumbs['spr-wind'] = snapAndShootRobot([1.22, 1.12, 2.1], [0, 0.94, 0]);

        // 10. Equipment Animator combat frames (with weapon + shield visible!)
        if (this.weaponAsm) this.weaponAsm.group.visible = true;
        if (this.shieldAsm) this.shieldAsm.group.visible = true;

        // eq-idle
        this.resetCharacterPose();
        b.r_upper_arm.rotation.set(-0.35, 0, 0.18);
        b.r_forearm.rotation.set(-0.6, 0, 0);
        b.l_upper_arm.rotation.set(-0.4, 0.25, -0.2);
        b.l_forearm.rotation.set(-0.75, 0.35, 0);
        thumbs['eq-idle'] = snapAndShootRobot([0.95, 1.16, 2.45], [0, 0.96, 0.08]);

        // eq-overhead
        this.resetCharacterPose();
        b.spine.rotation.x = -0.14;
        b.chest.rotation.y = -0.35;
        b.r_upper_arm.rotation.set(-2.2, -0.1, 0.22);
        b.r_forearm.rotation.set(-0.35, 0, 0);
        b.l_upper_arm.rotation.set(-0.55, 0.3, -0.25);
        b.l_forearm.rotation.set(-0.9, 0.45, 0);
        thumbs['eq-overhead'] = snapAndShootRobot([1.25, 1.24, 2.45], [0, 1.05, 0.1]);

        // eq-cleave
        this.resetCharacterPose();
        b.spine.rotation.y = 0.52;
        b.chest.rotation.y = 0.36;
        b.r_upper_arm.rotation.set(-1.1, 0.78, 0.72);
        b.r_forearm.rotation.set(-0.4, 0, 0);
        b.l_upper_arm.rotation.set(-0.5, 0.4, -0.3);
        b.l_forearm.rotation.set(-0.95, 0.5, 0);
        thumbs['eq-cleave'] = snapAndShootRobot([1.25, 1.16, 2.45], [0, 0.96, 0.15]);

        // eq-shield-bash
        this.resetCharacterPose();
        b.spine.rotation.y = -0.28;
        b.l_upper_arm.rotation.set(-1.42, 0.45, -0.15);
        b.l_forearm.rotation.set(-0.85, 0.75, 0);
        b.r_upper_arm.rotation.set(-0.4, -0.3, 0.35);
        b.r_forearm.rotation.set(-0.9, 0, 0);
        thumbs['eq-shield-bash'] = snapAndShootRobot([1.25, 1.14, 2.38], [0, 0.95, 0.18]);

        // eq-guard
        this.resetCharacterPose();
        b.spine.rotation.y = 0.25;
        b.l_upper_arm.rotation.set(-0.85, 0.52, -0.12);
        b.l_forearm.rotation.set(-1.1, 0.85, 0);
        b.r_upper_arm.rotation.set(-0.75, -0.22, 0.32);
        b.r_forearm.rotation.set(-0.95, 0, 0);
        thumbs['eq-guard'] = snapAndShootRobot([1.05, 1.14, 2.42], [0, 0.95, 0.12]);

        // Restore neutral robot pose cleanly
        this.resetCharacterPose();
        this.snapCharacterTargetToFloor(b.pelvis, this.vanguard.root, false);
        this.syncVanguardSkeletonVisuals();
      }

      // Restore viewport, camera, equipment, shadow & visibility immediately
      this.renderer.setSize(oldSize.x, oldSize.y, false);
      this.camera.aspect = prevAspect;
      this.camera.position.copy(prevCamPos);
      this.camera.lookAt(prevTarget);
      this.camera.updateProjectionMatrix();

      this.contactShadow.position.copy(prevShadowPos);
      this.contactShadow.scale.copy(prevShadowScale);
      this.floorGrid.visible = prevGrid;
      this.vanguard.root.visible = prevVanguard;
      if (this.customCharacterRoot) this.customCharacterRoot.visible = prevCustom;
      this.trainingDummy.root.visible = prevDummy;
      this.propStageGroup.visible = prevProp;
      this.arrangerStageGroup.visible = prevArranger;
      this.springGroup.visible = prevSpring;
      this.vanguardSkeletonGroup.visible = prevSkel;
      this.ragdollDebugGroup.visible = prevRag;
      if (this.customSkeletonHelper) this.customSkeletonHelper.visible = prevCustomSkel;
      if (this.weaponAsm) {
        this.weaponAsm.group.visible = prevWeaponVis;
        this.weaponAsm.colliderMesh.visible = prevWeaponColVis;
      }
      if (this.shieldAsm) {
        this.shieldAsm.group.visible = prevShieldVis;
        this.shieldAsm.colliderMesh.visible = prevShieldColVis;
      }
      this.updateBoneSelectionVisuals();

      this.telemetry.characterThumbnail = heroPortrait;
      this.telemetry.animThumbnails = thumbs;
      this.publishTelemetry();
    } catch {
      // Non-fatal fallback if canvas readback is blocked
    }
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostChange?.(true);
  };

  private handleContextRestored = () => {
    this.onContextLostChange?.(false);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private get strapMode() {
    return this.config.activeTool === 'animation-optimiser' && this.config.secondaryMode === 'straps';
  }

  /** Loads Secondary Motion and returns its panel. */
  public async openSecondaryMotion(): Promise<HTMLElement> {
    this.strapsLoading ??= import('./SecondaryMotionStage').then(({ SecondaryMotionStage: Stage }) => {
      const stage = new Stage({
        scene: this.scene,
        setCursor: (cursor: string) => {
          this.renderer.domElement.style.cursor = cursor;
        },
        playClip: (index: number) => this.playCharacterAnimClip(index),
        replay: () => this.playCharacterAnimClip(this.telemetry.activeCharacterAnimIndex),
        forgetClips: (clips: THREE.AnimationClip[]) => clips.forEach((c) => this.customCharMixer?.uncacheClip(c)),
        onModelChanged: () => {
          this.cachedFloorMeshesRoot = null;
        },
      });
      this.straps = stage;
      this.handCharacterToStraps();
      stage.setActive(this.strapMode);
      return stage;
    });
    this.strapsLoading.catch(() => {
      this.strapsLoading = null;
    });
    return (await this.strapsLoading).root;
  }

  private handCharacterToStraps() {
    if (!this.straps) return;
    if (!this.customCharacterModel) {
      this.straps.setCharacter(null);
      return;
    }
    const rest = new Map(
      this.customAllBones.map((bone) => [
        bone,
        {
          position: (this.customAllBonesRestLocalPos.get(bone) ?? bone.position).clone(),
          quaternion: (this.customAllBonesRestLocalQuat.get(bone) ?? bone.quaternion).clone(),
          scale: bone.scale.clone(),
        },
      ])
    );
    this.straps.setCharacter({
      model: this.customCharacterModel,
      clips: this.customCharClips,
      rest,
      name: (this.customCharacterName ?? 'character').replace(/\.[^.]+$/, ''),
    });
    this.straps.showClip(this.telemetry.activeCharacterAnimIndex);
  }

  /** The Bake button of step 6, for whichever kind of motion is open. */
  public bakeSecondary() {
    if (this.strapMode) void this.straps?.bake();
    else this.bakeSpringBones();
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private handlePointerUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 6) return;
    if (this.clean && this.config.activeTool !== 'asset-arranger') return; // nothing hidden can be clicked

    const rect = this.renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );

    if (this.strapMode) {
      this.raycaster.setFromCamera(mouse, this.camera);
      this.raycaster.layers.set(0);
      this.straps?.click(this.raycaster);
      return;
    }

    if (this.config.activeTool === 'character-factory') {
      this.raycaster.setFromCamera(mouse, this.camera);
      this.raycaster.layers.set(1);
      const targets = this.customCharacterRoot
        ? Array.from(this.customHitboxMeshes.values())
        : Array.from(this.vanguard.hitboxMeshes.values());
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        this.onBoneSelected(hits[0].object.userData.boneId as string);
      } else {
        this.onBoneSelected(null);
      }
      return;
    }

    // In Asset Arranger: clicking any rigid-body prop delivers a tactile physics impulse push!
    if (this.config.activeTool === 'asset-arranger') {
      this.raycaster.setFromCamera(mouse, this.camera);
      this.raycaster.layers.set(0);
      const meshes = this.arrangerWorld.bodies.map((b) => b.mesh);
      const hits = this.raycaster.intersectObjects(meshes, true);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const found = this.arrangerWorld.bodies.find((b) => {
          let cur: THREE.Object3D | null = hitObj;
          while (cur) {
            if (cur === b.mesh) return true;
            cur = cur.parent;
          }
          return false;
        });
        if (found) {
          found.body.wakeUp();
          const dir = this.raycaster.ray.direction;
          found.body.velocity.x += dir.x * 5.2;
          found.body.velocity.y += Math.max(2.2, dir.y * 4.0 + 2.5);
          found.body.velocity.z += dir.z * 5.2;
          found.body.angularVelocity.x += (Math.random() - 0.5) * 4.5;
          found.body.angularVelocity.z += (Math.random() - 0.5) * 4.5;
        }
      }
    }
  };

  /** Overlays come back while a strap is being picked: the clicks need something to aim at. */
  private get clean() {
    return this.config.cleanView && !(this.strapMode && this.straps?.picker.mode);
  }

  private draw() {
    const hidden: THREE.Object3D[] = [];
    if (this.clean) {
      const overlays: (THREE.Object3D | null | undefined)[] = [
        this.straps?.overlay.group,
        this.vanguardSkeletonGroup,
        this.customSkeletonHelper,
        this.ragdollDebugGroup,
        this.contactDebugGroup,
        this.impactMarkerGroup,
        this.springDebugLines,
        this.springBodySpheresGroup,
        this.weaponAsm?.colliderMesh,
        this.shieldAsm?.colliderMesh,
        ...this.vanguard.colliderMeshes.values(),
        ...this.vanguard.hitboxMeshes.values(),
        ...this.customColliderMeshes.values(),
        ...this.customHitboxMeshes.values(),
        ...this.customModelColMeshes,
        ...this.customModelHitMeshes,
        ...this.arrangerWorld.bodies.map((b) => b.colliderWireframe),
      ];
      for (const o of overlays) if (o?.visible) hidden.push(o);
    }
    for (const o of hidden) o.visible = false;
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = true;
  }

  public updateConfig(next: WorkbenchConfig) {
    const prevTool = this.config.activeTool;
    const prevPreset = this.config.arrangerPreset;
    const prevRagdoll = this.config.ragdollActive;
    const prevShape = this.config.colliderShape;
    const prevSnap = this.config.snapToFloor;
    const prevBoneShapesKey = Object.entries(this.config.boneOverrides)
      .map(([k, v]) => `${k}:${v.shape ?? ''}`)
      .sort()
      .join('|');
    const nextBoneShapesKey = Object.entries(next.boneOverrides)
      .map(([k, v]) => `${k}:${v.shape ?? ''}`)
      .sort()
      .join('|');
    this.config = { ...next };
    this.straps?.setActive(this.strapMode);
    this.springGroup.visible = next.activeTool === 'animation-optimiser' && !this.strapMode;

    this.floorGrid.visible = next.showGrid;
    this.syncEquipmentMeshes();
    this.applyWireframeMode();

    // Update cannon-es rigid body world parameters immediately
    this.arrangerWorld.updatePhysicsParams(
      next.arrangerGravity,
      next.arrangerRestitution,
      next.arrangerFriction,
      next.arrangerSolverIters,
      next.arrangerMassScale
    );

    if (prevShape !== next.colliderShape || prevBoneShapesKey !== nextBoneShapesKey) {
      this.refitMeshToRig();
    }

    if (prevTool !== next.activeTool) {
      this.frameCameraForTool(next.activeTool);
      this.rebuildActiveToolStage(true);
    } else {
      this.rebuildActiveToolStage(false);
    }

    if (next.activeTool === 'asset-arranger' && prevPreset !== next.arrangerPreset) {
      this.setupArrangerStack(next.arrangerPreset);
    }

    // Preserve live death-clip auto-ragdoll while user adjusts Gravity/Damping/View sliders
    if (this.autoDeathRagdollActive && !next.ragdollActive) {
      this.config.ragdollActive = true;
    }

    if (!prevRagdoll && this.config.ragdollActive) {
      this.triggerRagdoll();
    } else if (prevRagdoll && !this.config.ragdollActive) {
      this.autoDeathRagdollActive = false;
      this.ragdollElapsed = 0;
      this.ragdollWorld.reset();
      this.resetCharacterPose();
    }

    if (prevSnap !== next.snapToFloor) {
      if (next.activeTool === 'character-factory') {
        this.updateCharacterFactory(0);
      } else if (next.activeTool === 'equipment-animator') {
        this.updateEquipmentAnimator(0, false);
      }
    }

    this.updateBoneSelectionVisuals();
  }

  public setCameraPreset(preset: CameraPreset) {
    const targetY = this.config.activeTool === 'asset-arranger' ? 0.8 : 0.95;
    if (preset === 'hero') {
      this.camGoalPos = new THREE.Vector3(2.85, 2.05, 3.45);
      this.camGoalTarget = new THREE.Vector3(0, targetY, 0);
    } else if (preset === 'front') {
      this.camGoalPos = new THREE.Vector3(0, 1.35, 3.85);
      this.camGoalTarget = new THREE.Vector3(0, targetY, 0);
    } else if (preset === 'side') {
      this.camGoalPos = new THREE.Vector3(3.85, 1.35, 0.2);
      this.camGoalTarget = new THREE.Vector3(0, targetY, 0);
    } else if (preset === 'back') {
      this.camGoalPos = new THREE.Vector3(-0.3, 1.45, -3.7);
      this.camGoalTarget = new THREE.Vector3(0, targetY, 0);
    } else {
      this.camGoalPos = new THREE.Vector3(0.01, 5.4, 0.65);
      this.camGoalTarget = new THREE.Vector3(0, 0.4, 0);
    }
  }

  private frameCameraForTool(tool: ToolId) {
    switch (tool) {
      case 'character-factory':
        this.camGoalPos = new THREE.Vector3(2.35, 1.75, 3.15);
        this.camGoalTarget = new THREE.Vector3(0, 0.95, 0);
        break;
      case 'equipment-animator':
        this.camGoalPos = new THREE.Vector3(2.9, 1.85, 2.45);
        this.camGoalTarget = new THREE.Vector3(0, 1.0, 0.52);
        break;
      case 'asset-arranger':
        this.camGoalPos = new THREE.Vector3(3.5, 2.75, 4.15);
        this.camGoalTarget = new THREE.Vector3(0, 0.95, 0);
        break;
      case 'glb-optimiser':
      case 'retopology':
      case 'glb-inspector':
        this.camGoalPos = new THREE.Vector3(2.1, 1.45, 2.6);
        this.camGoalTarget = new THREE.Vector3(0, 0.72, 0);
        break;
      case 'animation-optimiser':
        this.camGoalPos = new THREE.Vector3(-2.45, 1.7, -2.55);
        this.camGoalTarget = new THREE.Vector3(0, 0.98, 0);
        break;
    }
  }

  private resolveWeaponSocket(): THREE.Object3D {
    const target = this.config.weaponAttachBone || 'r_hand';
    const customFlag = this.customCharacterRoot ? 'custom' : 'vanguard';
    const attachKey = `${customFlag}:${target}`;

    if (this.customCharacterRoot) {
      if (target === 'r_hand' && this.customRightHandSocket) return this.customRightHandSocket;
      if (target === 'l_hand' && this.customLeftHandSocket) return this.customLeftHandSocket;

      if (this.lastAttachBoneKey !== attachKey || !this.customDynamicWeaponSocket) {
        if (this.customDynamicWeaponSocket?.parent) {
          this.customDynamicWeaponSocket.parent.remove(this.customDynamicWeaponSocket);
        }
        const sock = new THREE.Object3D();
        sock.name = 'CustomDynamicWeaponSocket';
        const invScale = 1 / Math.max(this.customNormScale, 0.0001);

        let hostBone: THREE.Object3D | undefined;
        if (target === 'back') hostBone = this.customCharBones.chest ?? this.customCharBones.spine;
        else if (this.customCharBones[target]) hostBone = this.customCharBones[target];
        else hostBone = this.customAllBones.find((b) => b.name === target);

        if (hostBone) {
          sock.scale.setScalar(invScale);
          if (target === 'back') {
            sock.rotation.set(0, Math.PI, 0.35);
          }
          hostBone.add(sock);
        } else {
          sock.position.set(0, 1.25, target === 'back' ? -0.18 : 0.14);
          this.customCharacterRoot.add(sock);
        }
        this.customDynamicWeaponSocket = sock;
        this.lastAttachBoneKey = attachKey;
      }
      return this.customDynamicWeaponSocket;
    }

    // Built-in AssetBench-Robot sockets
    if (target === 'r_hand') return this.vanguard.rightHandSocket;
    if (target === 'l_hand') return this.vanguard.leftHandSocket;

    if (this.lastAttachBoneKey !== attachKey) {
      this.vanguardDynamicWeaponSocket.parent?.remove(this.vanguardDynamicWeaponSocket);
      this.vanguardDynamicWeaponSocket.position.set(0, 0, 0);
      this.vanguardDynamicWeaponSocket.rotation.set(0, 0, 0);
      if (target === 'back') {
        this.vanguardDynamicWeaponSocket.position.set(0, 0.08, -0.16);
        this.vanguardDynamicWeaponSocket.rotation.set(0, Math.PI, 0.42);
        this.vanguard.bones.chest.add(this.vanguardDynamicWeaponSocket);
      } else if (this.vanguard.bones[target]) {
        this.vanguard.bones[target].add(this.vanguardDynamicWeaponSocket);
      } else {
        this.vanguard.rightHandSocket.add(this.vanguardDynamicWeaponSocket);
      }
      this.lastAttachBoneKey = attachKey;
    }
    return this.vanguardDynamicWeaponSocket;
  }

  private getActiveLeftSocket(): THREE.Object3D {
    return this.customLeftHandSocket ?? this.vanguard.leftHandSocket;
  }

  private syncEquipmentMeshes() {
    const weaponSocket = this.resolveWeaponSocket();
    const leftSocket = this.getActiveLeftSocket();

    if (this.lastWeaponKey !== this.config.weaponType) {
      if (this.weaponAsm && this.weaponAsm.group.parent) {
        this.weaponAsm.group.parent.remove(this.weaponAsm.group);
      }
      this.weaponAsm = createWeaponAsset(this.config.weaponType, this.palette);
      this.weaponAsm.group.userData.isEquipment = true;
      weaponSocket.add(this.weaponAsm.group);
      this.lastWeaponKey = this.config.weaponType;
    } else if (this.weaponAsm && this.weaponAsm.group.parent !== weaponSocket) {
      this.weaponAsm.group.parent?.remove(this.weaponAsm.group);
      weaponSocket.add(this.weaponAsm.group);
    }

    if (this.weaponAsm) {
      this.weaponAsm.group.userData.isEquipment = true;
      this.weaponAsm.group.position.set(
        this.config.weaponOffsetX,
        this.config.weaponOffsetY,
        this.config.weaponOffsetZ
      );
      this.weaponAsm.group.scale.setScalar(this.config.equipmentScale);
      this.weaponAsm.colliderMesh.visible = this.config.showColliders && this.config.showEquipmentColliders;
    }

    if (this.lastShieldKey !== this.config.shieldType) {
      if (this.shieldAsm && this.shieldAsm.group.parent) {
        this.shieldAsm.group.parent.remove(this.shieldAsm.group);
      }
      this.shieldAsm = createShieldAsset(this.config.shieldType, this.palette);
      this.shieldAsm.group.userData.isEquipment = true;
      this.shieldAsm.group.position.set(-0.08, 0.06, 0.08);
      this.shieldAsm.group.rotation.set(0, -0.35, 0);
      leftSocket.add(this.shieldAsm.group);
      this.lastShieldKey = this.config.shieldType;
    } else if (this.shieldAsm && this.shieldAsm.group.parent !== leftSocket) {
      this.shieldAsm.group.parent?.remove(this.shieldAsm.group);
      leftSocket.add(this.shieldAsm.group);
    }

    if (this.shieldAsm) {
      this.shieldAsm.group.userData.isEquipment = true;
      this.shieldAsm.group.scale.setScalar(this.config.equipmentScale);
      this.shieldAsm.colliderMesh.visible = this.config.showColliders && this.config.showEquipmentColliders;
    }
  }

  private applyWireframeMode() {
    const wf = this.config.showWireframe;
    this.palette.brushedSteel.wireframe = wf;
    this.palette.darkSteel.wireframe = wf;
    this.palette.burnishedBronze.wireframe = wf;
    this.palette.oiledLeather.wireframe = wf;
    this.palette.crimsonCloth.wireframe = wf;
    this.palette.weatheredOak.wireframe = wf;
    this.palette.carvedStone.wireframe = wf;
    const applyOnTree = (root: THREE.Object3D | null) => {
      if (!root) return;
      root.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material && !c.userData.isHelper) {
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          mats.forEach((m) => {
            if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wf;
          });
        }
      });
    };
    applyOnTree(this.customGlbSource);
    applyOnTree(this.customCharacterRoot);
    applyOnTree(this.activePropMesh);
  }

  private updateBoneSelectionVisuals() {
    const showCol = this.config.activeTool === 'character-factory' && this.config.showColliders && this.config.showBoneColliders;
    const showHit = this.config.activeTool === 'character-factory' && this.config.showColliders && this.config.showHitboxes;
    const inf = this.config.colliderInflation;
    const sel = this.config.selectedBoneId;
    const xray = this.config.xrayColliders;
    const usingCustom = Boolean(this.customCharacterRoot);

    const pushWorld = 0.004 + (inf - 1.0) * 0.055;

    const applyTransform = (obj: THREE.Object3D, id: string) => {
      const basePos = obj.userData.baseLocalPos as THREE.Vector3 | undefined;
      const bScale = obj.userData.boneWorldScale as THREE.Vector3 | undefined;
      const isBox = Boolean(obj.userData.isBox);
      const isDup = Boolean(obj.userData.isModelDuplicate);
      const ov = this.config.boneOverrides[id];

      if (basePos) {
        const sx = Math.max(bScale?.x ?? 1, 0.0001);
        const sy = Math.max(bScale?.y ?? 1, 0.0001);
        const sz = Math.max(bScale?.z ?? 1, 0.0001);
        obj.position.set(
          basePos.x + (ov?.offsetX ?? 0) / sx,
          basePos.y + (ov?.offsetY ?? 0) / sy,
          basePos.z + (ov?.offsetZ ?? 0) / sz
        );
      }

      const ox = ov?.scaleX ?? 1;
      const oy = ov?.scaleY ?? 1;
      const oz = ov?.scaleZ ?? 1;
      if (isDup) {
        obj.scale.set(ox, oy, oz);
        if (obj instanceof THREE.Mesh) {
          const avgS = Math.max(
            ((bScale?.x ?? 1) + (bScale?.y ?? 1) + (bScale?.z ?? 1)) / 3,
            0.0001
          );
          this.applyNormalInflation(obj.geometry, pushWorld / avgS);
        }
      } else if (isBox) {
        obj.scale.set(inf * ox, inf * oy, inf * oz);
      } else {
        obj.scale.set(inf * ox, oy, inf * oz);
      }
    };

    const styleCollider = (obj: THREE.Object3D, id: string, visible: boolean) => {
      obj.visible = visible;
      applyTransform(obj, id);
      if (obj instanceof THREE.LineSegments || obj instanceof THREE.Mesh) {
        const mat = obj.material as THREE.MeshBasicMaterial | THREE.LineBasicMaterial;
        mat.depthTest = !xray;
        mat.color.setHex(id === sel ? 0xf59e0b : 0x22c55e);
      }
    };

    const styleHitbox = (mesh: THREE.Mesh, id: string, visible: boolean) => {
      mesh.visible = visible;
      applyTransform(mesh, id);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.depthTest = !xray;
      mat.opacity = id === sel ? 0.48 : mesh.userData.isModelDuplicate ? 0.16 : 0.2;
    };

    const hasFullCustomModelClone =
      usingCustom && this.config.colliderShape === 'mesh' && this.customModelColMeshes.length > 0;

    // Keep mapped colliders attached to the character's bones BOTH in animation AND during ragdoll!
    this.vanguard.colliderMeshes.forEach((obj, id) => {
      styleCollider(obj, id, !usingCustom && showCol);
    });
    this.vanguard.hitboxMeshes.forEach((mesh, id) => {
      styleHitbox(mesh, id, !usingCustom && showHit && !this.config.ragdollActive);
    });

    this.customColliderMeshes.forEach((obj, id) => {
      const ovShape = this.config.boneOverrides[id]?.shape;
      const hideForFullModel = hasFullCustomModelClone && (!ovShape || ovShape === 'mesh');
      styleCollider(obj, id, usingCustom && showCol && !hideForFullModel);
    });
    this.customHitboxMeshes.forEach((mesh, id) => {
      const ovShape = this.config.boneOverrides[id]?.shape;
      const hideForFullModel = hasFullCustomModelClone && (!ovShape || ovShape === 'mesh');
      styleHitbox(mesh, id, usingCustom && showHit && !this.config.ragdollActive && !hideForFullModel);
    });

    // Live-skinned exact duplicate model colliders for imported GLBs when Model Clone is active
    for (const m of this.customModelColMeshes) {
      m.visible = hasFullCustomModelClone && showCol;
      if (m.visible) {
        const avgS = Math.max(Number(m.userData.avgWorldScale) || 1, 0.0001);
        this.applyNormalInflation(m.geometry, pushWorld / avgS);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.depthTest = !xray;
      }
    }
    for (const m of this.customModelHitMeshes) {
      m.visible = hasFullCustomModelClone && showHit && !this.config.ragdollActive;
      if (m.visible) {
        const avgS = Math.max(Number(m.userData.avgWorldScale) || 1, 0.0001);
        this.applyNormalInflation(m.geometry, pushWorld / avgS);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.depthTest = !xray;
      }
    }

    this.ragdollDebugGroup.visible = false;

    this.telemetry.selectedBone =
      VANGUARD_BONE_COLLIDERS.find((b) => b.id === sel) ?? null;
  }

  private disposeGroupChildren(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    }
  }

  private getOrBuildPropAsset(assetId: PropAssetId): { group: THREE.Group; label: string } {
    if (assetId === 'custom_glb' && this.customGlbSource) {
      const cloned = SkeletonUtils.clone(this.customGlbSource) as THREE.Group;
      return {
        group: cloned,
        label: this.customGlbName || 'Uploaded GLB',
      };
    }
    const effectiveId: PropAssetId = assetId === 'custom_glb' ? 'ornate_helm' : assetId;
    const labels: Record<PropAssetId, string> = {
      ornate_helm: 'Ornate Winged Helm',
      treasure_chest: 'Iron-Bound Treasure Chest',
      battle_axe: 'Bearded Battle Axe',
      gothic_pillar: 'Fluted Gothic Pillar',
      custom_glb: 'Custom GLB',
    };
    return {
      group: createDetailedPropAsset(effectiveId, this.palette),
      label: labels[effectiveId],
    };
  }

  private rebuildActiveToolStage(force: boolean) {
    const tool = this.config.activeTool;

    const usesCharacter =
      tool === 'character-factory' ||
      tool === 'equipment-animator' ||
      tool === 'animation-optimiser';
    const hasCustomChar = Boolean(this.customCharacterRoot);
    this.vanguard.root.visible = usesCharacter && !hasCustomChar;
    if (this.customCharacterRoot) {
      this.customCharacterRoot.visible = usesCharacter;
    }
    this.vanguardSkeletonGroup.visible = usesCharacter && !hasCustomChar && this.config.showSkeleton;
    if (this.customSkeletonHelper) {
      this.customSkeletonHelper.visible = usesCharacter && hasCustomChar && this.config.showSkeleton;
    }
    this.syncEquipmentMeshes();
    if (this.weaponAsm) this.weaponAsm.group.visible = tool === 'equipment-animator';
    if (this.shieldAsm) this.shieldAsm.group.visible = tool === 'equipment-animator';
    if (!usesCharacter) {
      this.contactShadow.position.set(0, 0.001, 0);
      this.contactShadow.scale.setScalar(1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.65;
    }

    this.trainingDummy.root.visible = tool === 'equipment-animator';
    this.sweepRibbonMesh.visible = tool === 'equipment-animator' && this.config.showSweepTrail;
    if (tool !== 'equipment-animator') this.impactMarkerGroup.visible = false;

    this.springGroup.visible = tool === 'animation-optimiser' && !this.strapMode;
    this.ragdollDebugGroup.visible = false;

    const usesPropStage =
      tool === 'glb-optimiser' || tool === 'glb-inspector' || tool === 'retopology';
    this.propStageGroup.visible = usesPropStage;
    this.arrangerStageGroup.visible = tool === 'asset-arranger';
    this.contactDebugGroup.visible = tool === 'asset-arranger' && this.config.showContactNormals;

    if (usesCharacter && !this.config.ragdollActive) {
      this.resetCharacterPose();
    }

    this.updateBoneSelectionVisuals();

    if (usesPropStage) {
      const key = JSON.stringify({
        tool,
        optAsset: this.config.optimiserAsset,
        optMode: this.config.simplificationMode,
        optHull: this.config.hullVertexBudget,
        optBoxes: this.config.compoundBoxCount,
        optExplode: this.config.explodePreviewOffset,
        insAsset: this.config.inspectorAsset,
        insDens: this.config.densityPreset,
        insCom: this.config.showComGizmo,
        insOpen: this.config.showOpenEdges,
        insBounds: this.config.showBoundsBox,
        retAsset: this.config.retopoAsset,
        retTris: this.config.retopoTargetTris,
        retOff: this.config.retopoSkinOffset,
        retConv: this.config.retopoEnforceConvex,
        retSplit: this.config.retopoSplitOffset,
        retFmt: this.config.engineExportFormat,
        xray: this.config.xrayColliders,
        customName: this.customGlbName,
      });

      if (force || key !== this.lastBuildKey) {
        this.lastBuildKey = key;
        this.rebuildPropAndOverlays();
      }
    }

    this.publishTelemetry();
  }

  private rebuildPropAndOverlays() {
    const tool = this.config.activeTool;

    if (this.activePropMesh) {
      this.propStageGroup.remove(this.activePropMesh);
      this.activePropMesh = null;
    }
    this.disposeGroupChildren(this.colliderPreviewGroup);
    this.disposeGroupChildren(this.inspectorOverlayGroup);
    this.disposeGroupChildren(this.retopoPreviewGroup);

    const targetAssetId: PropAssetId =
      tool === 'glb-optimiser'
        ? this.config.optimiserAsset
        : tool === 'glb-inspector'
          ? this.config.inspectorAsset
          : this.config.retopoAsset;

    const { group: propMesh, label } = this.getOrBuildPropAsset(targetAssetId);
    this.activePropMesh = propMesh;
    this.propStageGroup.add(propMesh);

    const extracted = extractMeshData(propMesh);
    const diagResult = runPhysicsDiagnostics(
      propMesh,
      label,
      this.config.densityPreset,
      this.propToFile(propMesh)
    );
    this.telemetry.diagnostics = diagResult.report;

    if (tool === 'glb-optimiser') {
      const offset = this.config.explodePreviewOffset;
      propMesh.position.x = -offset * 0.5;
      this.colliderPreviewGroup.position.x = offset * 0.5;

      const matFill = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.26,
        roughness: 0.4,
        metalness: 0.1,
        depthWrite: false,
        depthTest: !this.config.xrayColliders,
      });
      const matEdge = new THREE.LineBasicMaterial({
        color: 0x4ade80,
        depthTest: !this.config.xrayColliders,
      });

      let colliderTris = 0;
      let primCount = 1;
      let colliderVol = 0;
      const box = new THREE.Box3().setFromObject(propMesh);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      center.x -= propMesh.position.x;

      if (this.config.simplificationMode === 'convex-hull') {
        const hull = computeConvexHullGeometry(extracted.positions, this.config.hullVertexBudget);
        const m = new THREE.Mesh(hull.geometry, matFill);
        m.name = 'UCX_ConvexHull';
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(hull.geometry, 12), matEdge);
        this.colliderPreviewGroup.add(m, edges);
        colliderTris = hull.triangleCount;
        colliderVol = hull.volume;
      } else if (this.config.simplificationMode === 'compound-boxes') {
        const res = computeCompoundBoxes(extracted.positions, this.config.compoundBoxCount);
        res.boxes.forEach((b, idx) => {
          const bGeo = new THREE.BoxGeometry(b.size.x, b.size.y, b.size.z);
          const m = new THREE.Mesh(bGeo, matFill);
          m.position.copy(b.center);
          m.name = `UCX_Box_${idx}`;
          const edges = new THREE.LineSegments(new THREE.EdgesGeometry(bGeo), matEdge);
          edges.position.copy(b.center);
          this.colliderPreviewGroup.add(m, edges);
        });
        colliderTris = res.boxes.length * 12;
        primCount = res.boxes.length;
        colliderVol = res.totalVolume;
      } else if (this.config.simplificationMode === 'capsule') {
        const axis = size.x > size.y && size.x >= size.z ? 'x' : size.z > size.y ? 'z' : 'y';
        const radius = Math.max(...(['x', 'y', 'z'] as const).filter((k) => k !== axis).map((k) => size[k])) * 0.5;
        const cylLen = Math.max(0.001, size[axis] - radius * 2);
        const cGeo = new THREE.CapsuleGeometry(radius, cylLen, 6, 14);
        if (axis === 'x') cGeo.rotateZ(Math.PI / 2);
        if (axis === 'z') cGeo.rotateX(Math.PI / 2);
        const m = new THREE.Mesh(cGeo, matFill);
        m.position.copy(center);
        m.name = 'UCX_Capsule';
        const edges = new THREE.LineSegments(new THREE.WireframeGeometry(cGeo), matEdge);
        edges.position.copy(center);
        this.colliderPreviewGroup.add(m, edges);
        colliderTris = cGeo.index ? cGeo.index.count / 3 : 120;
        colliderVol = Math.PI * radius * radius * cylLen + (4 / 3) * Math.PI * radius ** 3;
      } else {
        const aGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
        const m = new THREE.Mesh(aGeo, matFill);
        m.position.copy(center);
        m.name = 'UCX_AABB';
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(aGeo), matEdge);
        edges.position.copy(center);
        this.colliderPreviewGroup.add(m, edges);
        colliderTris = 12;
        colliderVol = size.x * size.y * size.z;
      }

      const srcTris = Math.max(1, extracted.triangleCount);
      this.telemetry.optimiser = {
        sourceTriangles: extracted.triangleCount,
        colliderTriangles: Math.round(colliderTris),
        primitiveCount: primCount,
        reductionPct: Math.max(0, Math.round(((srcTris - colliderTris) / srcTris) * 1000) / 10),
        volumeRatioPct: Math.round(
          ((colliderVol * this.propToFile(propMesh).getMaxScaleOnAxis() ** 3) /
            Math.max(diagResult.report.volumeM3, 1e-9)) *
            100
        ),
      };
    } else if (tool === 'glb-inspector') {
      propMesh.position.x = 0;
      if (this.config.showComGizmo) {
        const comMarker = new THREE.Group();
        comMarker.position
          .fromArray(diagResult.report.centerOfMass)
          .applyMatrix4(this.propToFile(propMesh).invert());

        const core = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 16, 12),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false })
        );
        core.renderOrder = 20;
        comMarker.add(core);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.12, 0.009, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false })
        );
        ring.renderOrder = 20;
        comMarker.add(ring);

        const axes = new THREE.AxesHelper(0.38);
        (axes.material as THREE.Material).depthTest = false;
        axes.renderOrder = 20;
        comMarker.add(axes);

        this.inspectorOverlayGroup.add(comMarker);
      }

      if (this.config.showOpenEdges && diagResult.openEdgeSegments.length > 0) {
        const openGeo = new THREE.BufferGeometry();
        openGeo.setAttribute('position', new THREE.BufferAttribute(diagResult.openEdgeSegments, 3));
        const openLines = new THREE.LineSegments(
          openGeo,
          new THREE.LineBasicMaterial({ color: 0xf43f5e, depthTest: false })
        );
        openLines.renderOrder = 15;
        this.inspectorOverlayGroup.add(openLines);
      }

      if (this.config.showBoundsBox) {
        const b = new THREE.Box3().setFromObject(propMesh);
        this.inspectorOverlayGroup.add(new THREE.Box3Helper(b, new THREE.Color(0x38bdf8)));
      }
    } else if (tool === 'retopology') {
      const split = this.config.retopoSplitOffset;
      propMesh.position.x = -split * 0.5;
      this.retopoPreviewGroup.position.x = split * 0.5;

      const result = generateRetopoCollisionMesh(
        extracted.positions,
        this.config.retopoTargetTris,
        this.config.retopoSkinOffset,
        this.config.retopoEnforceConvex
      );

      const prefix = EXPORT_PREFIX_MAP[this.config.engineExportFormat];
      const facetMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        flatShading: true,
        transparent: true,
        opacity: split > 0.05 ? 0.88 : 0.34,
        roughness: 0.45,
        metalness: 0.15,
        depthWrite: split > 0.05,
        depthTest: !this.config.xrayColliders,
      });
      const mesh = new THREE.Mesh(result.geometry, facetMat);
      mesh.name =
        this.config.engineExportFormat === 'godot-colonly'
          ? `${label.replace(/\s+/g, '_')}-colonly`
          : `${prefix}${label.replace(/\s+/g, '_')}`;

      const wire = new THREE.LineSegments(
        new THREE.WireframeGeometry(result.geometry),
        new THREE.LineBasicMaterial({
          color: 0xfbbf24,
          depthTest: !this.config.xrayColliders,
        })
      );
      this.retopoPreviewGroup.add(mesh, wire);

      const srcTris = Math.max(1, extracted.triangleCount);
      this.telemetry.retopo = {
        sourceTriangles: extracted.triangleCount,
        generatedTriangles: result.triangleCount,
        generatedVertices: result.vertexCount,
        exportPrefix: prefix,
        reductionPct: Math.max(0, Math.round(((srcTris - result.triangleCount) / srcTris) * 1000) / 10),
      };
    }
  }

  // -------------------------------------------------------------------------
  // PUBLIC WORKBENCH COMMANDS
  // -------------------------------------------------------------------------
  /**
   * Captures the character's exact live animated bone orientations & pelvis center into the
   * cannon-es ragdoll bodies WITHOUT overwriting bind-pose calibration (`customCharRestWorldQuat`).
   * Guarantees zero pop and 100% alignment between visual limb meshes and collision sphere chains.
   */
  private captureLivePoseForRagdoll() {
    const poseMap = new Map<string, { deltaQuat: THREE.Quaternion; worldPos?: THREE.Vector3 }>();

    if (this.customCharacterRoot) {
      this.customCharacterRoot.updateMatrixWorld(true);
      const hasSkeleton =
        Boolean(this.customCharBones.pelvis) && Object.keys(this.customCharBones).length >= 3;

      if (hasSkeleton) {
        Object.entries(this.customCharBones).forEach(([slot, bone]) => {
          const restWorld = this.customCharRestWorldQuat.get(slot);
          if (!restWorld) return;
          const curWorld = new THREE.Quaternion();
          bone.getWorldQuaternion(curWorld);
          const deltaQuat = curWorld.multiply(restWorld.clone().invert()).normalize();

          let worldPos: THREE.Vector3 | undefined;
          if (slot === 'pelvis') {
            const pelvisVol = this.customFittedVolumes.get('pelvis');
            worldPos = pelvisVol
              ? pelvisVol.localCenter.clone().applyMatrix4(bone.matrixWorld)
              : bone.getWorldPosition(new THREE.Vector3());
          }
          poseMap.set(slot, { deltaQuat, worldPos });
        });
        this.ragdollWorld.syncBodiesFromPose(poseMap);
        return;
      }
      this.ragdollWorld.reset();
      return;
    }

    this.vanguard.root.updateMatrixWorld(true);
    const b = this.vanguard.bones;
    const slots = [
      'pelvis',
      'chest',
      'head',
      'l_upper_arm',
      'l_forearm',
      'r_upper_arm',
      'r_forearm',
      'l_thigh',
      'l_shin',
      'r_thigh',
      'r_shin',
    ];
    for (const slot of slots) {
      const bone = b[slot];
      if (!bone) continue;
      const curWorld = new THREE.Quaternion();
      bone.getWorldQuaternion(curWorld);
      let worldPos: THREE.Vector3 | undefined;
      if (slot === 'pelvis') {
        const pelvisVol = this.builtInFittedVolumes.get('pelvis');
        worldPos = pelvisVol
          ? pelvisVol.localCenter.clone().applyMatrix4(bone.matrixWorld)
          : bone.getWorldPosition(new THREE.Vector3());
      }
      poseMap.set(slot, { deltaQuat: curWorld, worldPos });
    }
    this.ragdollWorld.syncBodiesFromPose(poseMap);
  }

  public triggerRagdoll() {
    this.pendingDeathRagdollHandoff = false;
    this.autoDeathRagdollActive = false;
    this.ragdollFloorSnapWeight = 0;
    this.ragdollElapsed = 0;
    this.captureLivePoseForRagdoll();
    this.ragdollWorld.triggerLimpCollapse();
    this.updateBoneSelectionVisuals();
  }

  public applyRagdollImpulse() {
    this.pendingDeathRagdollHandoff = false;
    this.ragdollFloorSnapWeight = 0;
    this.ragdollElapsed = 0;
    if (!this.config.ragdollActive) {
      this.captureLivePoseForRagdoll();
    }
    this.ragdollWorld.applyStrikeImpulse(1.25);
  }

  public resetRagdoll() {
    this.pendingDeathRagdollHandoff = false;
    this.autoDeathRagdollActive = false;
    this.ragdollFloorSnapWeight = 0;
    this.ragdollElapsed = 0;
    this.ragdollWorld.reset();
    this.resetCharacterPose();
    this.updateBoneSelectionVisuals();
  }

  public setupArrangerStack(preset: ArrangerPreset) {
    this.clearArrangerStage();
    const spawn = (
      kind: ArrangerPropKind,
      x: number,
      y: number,
      z: number,
      euler?: THREE.Euler
    ) => {
      const { mesh, halfExtents, mass } = createArrangerPropMesh(kind, this.palette);
      this.arrangerStageGroup.add(mesh);
      this.arrangerWorld.addProp(
        kind,
        mesh,
        new THREE.Vector3(x, y, z),
        halfExtents,
        mass,
        this.config.arrangerMassScale,
        undefined,
        undefined,
        euler
      );
    };

    if (preset === 'pyramid') {
      // 3-2-1 rock-solid crate pyramid topped with a barrel
      spawn('crate', -0.64, 0.305, 0);
      spawn('crate', 0.0, 0.305, 0);
      spawn('crate', 0.64, 0.305, 0);
      spawn('crate', -0.32, 0.915, 0);
      spawn('crate', 0.32, 0.915, 0);
      spawn('barrel', 0.0, 1.56, 0);
    } else if (preset === 'tower') {
      spawn('stone', 0, 0.215, 0);
      spawn('crate', 0, 0.73, 0);
      spawn('barrel', 0, 1.38, 0);
      spawn('crate', 0, 2.03, 0);
      spawn('anvil', 0, 2.58, 0);
    } else if (preset === 'wall') {
      for (let row = 0; row < 3; row++) {
        const count = 4;
        const stagger = row % 2 === 1 ? 0.16 : 0;
        for (let col = 0; col < count; col++) {
          spawn(
            row === 0 ? 'stone' : 'crate',
            (col - 1.5) * 0.68 + stagger,
            row === 0 ? 0.215 : 0.43 + (row - 1) * 0.61 + 0.305,
            0
          );
        }
      }
    } else if (preset === 'dominoes') {
      for (let i = 0; i < 6; i++) {
        spawn('stone', (i - 2.5) * 0.56, 0.38, 0, new THREE.Euler(0, Math.PI / 2, Math.PI / 2));
      }
      // Drop a rolling steel ball to tip the first domino!
      const { mesh, halfExtents, mass } = createArrangerPropMesh('sphere', this.palette);
      this.arrangerStageGroup.add(mesh);
      this.arrangerWorld.addProp(
        'sphere',
        mesh,
        new THREE.Vector3(-2.35, 0.55, 0),
        halfExtents,
        mass,
        this.config.arrangerMassScale,
        new THREE.Vector3(5.6, 0.2, 0)
      );
    } else {
      // Cluster drop from height
      const kinds: ArrangerPropKind[] = ['crate', 'barrel', 'stone', 'crate', 'anvil', 'barrel', 'shield'];
      kinds.forEach((k, idx) => {
        const a = (idx / kinds.length) * Math.PI * 2;
        const r = idx === 0 ? 0 : 0.65;
        spawn(
          k,
          Math.cos(a) * r,
          1.15 + idx * 0.48,
          Math.sin(a) * r,
          new THREE.Euler(idx * 0.25, idx * 0.45, idx * 0.18)
        );
      });
    }
    this.publishTelemetry();
  }

  public spawnArrangerProp(kind: ArrangerPropKind) {
    const { mesh, halfExtents, mass } = createArrangerPropMesh(kind, this.palette);
    this.arrangerStageGroup.add(mesh);

    // Drop cleanly above existing stack center with slight natural offset & tumble
    const x = (Math.random() - 0.5) * 0.65;
    const z = (Math.random() - 0.5) * 0.65;
    const y = Math.max(1.4, this.config.arrangerDropHeight);

    this.arrangerWorld.wakeAll();
    this.arrangerWorld.addProp(
      kind,
      mesh,
      new THREE.Vector3(x, y, z),
      halfExtents,
      mass,
      this.config.arrangerMassScale,
      new THREE.Vector3((Math.random() - 0.5) * 0.35, -0.5, (Math.random() - 0.5) * 0.35),
      new THREE.Vector3((Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.8),
      new THREE.Euler((Math.random() - 0.5) * 0.35, Math.random() * Math.PI, (Math.random() - 0.5) * 0.35)
    );
    this.publishTelemetry();
  }

  public fireTestSphere() {
    const { mesh, halfExtents, mass } = createArrangerPropMesh('sphere', this.palette);
    this.arrangerStageGroup.add(mesh);

    // Launch from front-right toward center stack!
    const launchPos = new THREE.Vector3(0.15, 1.15, 3.3);
    const vel = new THREE.Vector3(-0.35, 1.6, -10.5);

    this.arrangerWorld.wakeAll();
    this.arrangerWorld.addProp(
      'sphere',
      mesh,
      launchPos,
      halfExtents,
      mass,
      this.config.arrangerMassScale,
      vel,
      new THREE.Vector3(-8.5, 0, 0)
    );
    this.publishTelemetry();
  }

  public shakeArrangerTable() {
    this.arrangerWorld.shakeTable();
  }

  public clearArrangerStage() {
    this.arrangerWorld.clear(this.arrangerStageGroup);
    this.contactArrowsPool.forEach((a) => (a.visible = false));
    this.publishTelemetry();
  }

  public stepPhysicsOnce() {
    const stepDt = 1 / 60;
    if (this.config.activeTool === 'asset-arranger') {
      this.arrangerWorld.step(stepDt, this.config.showColliders, this.config.xrayColliders);
      this.syncArrangerContacts();
    } else if (this.config.activeTool === 'character-factory' && this.config.ragdollActive) {
      this.updateCharacterFactory(stepDt);
    } else if (this.config.activeTool === 'equipment-animator') {
      this.updateEquipmentAnimator(stepDt, true);
    } else if (this.config.activeTool === 'animation-optimiser') {
      this.stepSecondary(stepDt);
    }
    this.publishTelemetry();
  }

  /**
   * Runs the spring simulation over one loop of the motion at 30 fps and records where every cape, plume and tassel
   * segment goes, then drops the keys a straight line already covers. Export GLB writes the result as a clip.
   */
  public bakeSpringBones(): SpringBake {
    const mixer = this.customCharMixer;
    const action = this.customCharAction;
    const clip = action?.getClip();
    const mode = this.config.secondaryAnim;
    const loops = { run: (2 * Math.PI) / 6.8, turn: (2 * Math.PI) / 2.2, jump: 1 / 1.55, wind: (2 * Math.PI) / 1.7 };
    const duration =
      this.customCharacterRoot && clip && (mode === 'run' || !(mode in loops))
        ? Math.min(Math.max(clip.duration, 0.2), 20)
        : (loops[mode as keyof typeof loops] ?? 2);
    const frames = Math.max(2, Math.round(duration * 30));
    const dt = duration / frames;

    const savedTime = this.animTime;
    const savedAction = action?.time ?? 0;
    this.animTime = 0;
    if (action) action.time = 0;
    if (mixer) mixer.update(0);
    // Settle first, in whole loops, so the recording starts in the state it ends in
    for (let i = 0; i < Math.ceil(1.5 / duration) * frames; i++) this.updateAnimationOptimiser(dt);

    const toFile = this.characterToFile();
    const fromFile = toFile.clone().invert();
    const chains = { Cape: this.vanguard.capeSegments, Plume: this.vanguard.plumeSegments, Tassel: this.vanguard.tasselSegments };
    const moving: { source: THREE.Object3D; node: THREE.Object3D; pos: number[]; quat: number[]; local: boolean }[] = [];
    for (const [chain, segments] of Object.entries(chains)) {
      segments.forEach((source, i) => {
        const node = source.clone(true);
        node.name = `Spring_${chain}_${i}`;
        moving.push({ source, node, pos: [], quat: [], local: false });
      });
    }
    if (this.customCharacterRoot) {
      const node = new THREE.Group();
      node.name = 'CharacterMotion';
      moving.push({ source: this.customCharacterRoot, node, pos: [], quat: [], local: false });
    } else {
      for (const bone of Object.values(this.vanguard.bones)) {
        moving.push({ source: bone, node: bone, pos: [], quat: [], local: true });
      }
    }

    const times: number[] = [];
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    for (let f = 0; f <= frames; f++) {
      if (f > 0) this.updateAnimationOptimiser(dt);
      times.push(f * dt);
      for (const track of moving) {
        if (track.local) {
          p.copy(track.source.position);
          q.copy(track.source.quaternion);
        } else {
          track.source.updateWorldMatrix(true, false);
          m.multiplyMatrices(toFile, track.source.matrixWorld);
          if (track.source === this.customCharacterRoot) m.multiply(fromFile);
          m.decompose(p, q, sc);
          if (f === 0) {
            track.node.position.copy(p);
            track.node.quaternion.copy(q);
            track.node.scale.copy(sc);
          }
        }
        const n = track.quat.length;
        // Keep neighbouring quaternions on the same side, or a player spins the long way round
        if (n && q.x * track.quat[n - 4] + q.y * track.quat[n - 3] + q.z * track.quat[n - 2] + q.w * track.quat[n - 1] < 0) {
          q.set(-q.x, -q.y, -q.z, -q.w);
        }
        track.pos.push(p.x, p.y, p.z);
        track.quat.push(q.x, q.y, q.z, q.w);
      }
    }
    this.animTime = savedTime;
    if (action) action.time = savedAction;

    let raw = 0;
    let kept = 0;
    const tracks: THREE.KeyframeTrack[] = [];
    const step = 0.0005 * toFile.getMaxScaleOnAxis();
    for (const { node, pos, quat } of moving) {
      const both: [THREE.KeyframeTrack, number][] = [
        [new THREE.VectorKeyframeTrack(`${node.name}.position`, times, pos), step],
        [new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, quat), 0.001],
      ];
      for (const [track, tolerance] of both) {
        const reduced = reduceTrack(track, tolerance);
        raw += track.times.length;
        kept += reduced.times.length;
        tracks.push(reduced);
      }
    }
    if (this.customCharacterRoot && clip) tracks.push(...clip.tracks.map((t) => t.clone()));

    this.lastBakedFrames = frames + 1;
    this.lastPrunedKeys = kept;
    this.lastCompressionPct = Math.round((1 - kept / raw) * 1000) / 10;
    Object.assign(this.telemetry.springBake, {
      bakedFrames: this.lastBakedFrames,
      prunedKeyframes: kept,
      compressionPct: this.lastCompressionPct,
    });
    this.publishTelemetry();
    return {
      clip: new THREE.AnimationClip(`${this.customCharacterRoot && clip ? clip.name : mode}_springs`, -1, tracks),
      nodes: moving.filter((t) => !t.local).map((t) => t.node),
    };
  }

  public spawnCustomGlbProp() {
    if (!this.customGlbSource) {
      this.spawnArrangerProp('crate');
      return;
    }
    const clone = SkeletonUtils.clone(this.customGlbSource) as THREE.Group;
    const rawBox = new THREE.Box3().setFromObject(clone);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.01);
    const targetScale = 0.85 / maxDim;
    clone.scale.multiplyScalar(targetScale);

    const scaledBox = new THREE.Box3().setFromObject(clone);
    const center = scaledBox.getCenter(new THREE.Vector3());
    const size = scaledBox.getSize(new THREE.Vector3());

    // Center geometry around local origin so cannon-es body center aligns with visual mesh
    const centeredWrapper = new THREE.Group();
    clone.position.sub(center);
    centeredWrapper.add(clone);
    this.arrangerStageGroup.add(centeredWrapper);

    const halfExtents = new THREE.Vector3(
      Math.max(0.14, size.x * 0.5),
      Math.max(0.14, size.y * 0.5),
      Math.max(0.14, size.z * 0.5)
    );
    const x = (Math.random() - 0.5) * 0.65;
    const z = (Math.random() - 0.5) * 0.65;
    const y = Math.max(1.5, this.config.arrangerDropHeight);

    this.arrangerWorld.wakeAll();
    this.arrangerWorld.addProp(
      'crate',
      centeredWrapper,
      new THREE.Vector3(x, y, z),
      halfExtents,
      16,
      this.config.arrangerMassScale,
      new THREE.Vector3((Math.random() - 0.5) * 0.35, -0.5, (Math.random() - 0.5) * 0.35),
      new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 1.6),
      new THREE.Euler((Math.random() - 0.5) * 0.3, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3)
    );
    this.publishTelemetry();
  }

  public clearCustomCharacter() {
    this.straps?.setCharacter(null);
    if (this.customCharMixer) {
      this.customCharMixer.stopAllAction();
      this.customCharMixer = null;
    }
    this.customCharAction = null;
    this.customCharClips = [];
    this.customCharBones = {};
    this.customAllBones = [];
    this.customNormScale = 1;
    this.cachedFloorMeshesRoot = null;
    this.cachedFloorMeshes = [];
    this.customCharRestLocalQuat.clear();
    this.customCharRestLocalPos.clear();
    this.customCharRestWorldQuat.clear();
    this.customAllBonesRestLocalQuat.clear();
    this.customAllBonesRestLocalPos.clear();
    this.customFittedVolumes.clear();
    this.customBoneWorldBounds.clear();

    // Detach shared equipment before removing custom sockets
    if (this.weaponAsm && this.weaponAsm.group.parent) {
      this.weaponAsm.group.parent.remove(this.weaponAsm.group);
    }
    if (this.shieldAsm && this.shieldAsm.group.parent) {
      this.shieldAsm.group.parent.remove(this.shieldAsm.group);
    }
    this.customRightHandSocket = null;
    this.customLeftHandSocket = null;
    this.customDynamicWeaponSocket = null;
    this.lastAttachBoneKey = '';
    this.customCapeAnchor = null;
    this.customPlumeAnchor = null;
    this.customTasselAnchor = null;

    this.disposeCustomColliderMeshes();

    if (this.customSkeletonHelper) {
      this.scene.remove(this.customSkeletonHelper);
      this.customSkeletonHelper.geometry.dispose();
      (this.customSkeletonHelper.material as THREE.Material).dispose();
      this.customSkeletonHelper = null;
    }
    if (this.customColliderHelperGroup) {
      this.disposeGroupChildren(this.customColliderHelperGroup);
      this.customColliderHelperGroup = null;
    }
    if (this.customCharacterRoot) {
      this.scene.remove(this.customCharacterRoot);
      this.disposeGroupChildren(this.customCharacterRoot);
      this.customCharacterRoot = null;
      this.customCharacterModel = null;
    }

    this.customCharacterName = null;
    this.telemetry.customCharacterName = null;
    this.telemetry.characterBoneCount = 12;
    this.telemetry.characterAnimNames = [];
    this.telemetry.activeCharacterAnimIndex = 0;

    this.ragdollWorld.resetToDefaultHumanoid();
    this.rebuildRagdollDebugVisuals();
    this.runBuiltInRigFit();
    this.syncEquipmentMeshes();
    this.rebuildActiveToolStage(true);
    this.captureCharacterThumbnail();
  }

  private disposeCustomColliderMeshes() {
    this.disposeColliderMaps(this.customColliderMeshes, this.customHitboxMeshes);
    this.disposeCustomModelCloneColliders();
  }

  public playCharacterAnimClip(index: number) {
    if (!this.customCharMixer || this.customCharClips.length === 0) return;
    const clamped = Math.max(0, Math.min(index, this.customCharClips.length - 1));
    const clip = this.straps?.clipFor(this.customCharClips[clamped]) ?? this.customCharClips[clamped];
    const isDeathClip = /death|die|dead|fall|knock|ragdoll/i.test(clip.name);
    const nextAction = this.customCharMixer.clipAction(clip);
    if (this.customCharAction && this.customCharAction !== nextAction) {
      this.customCharAction.fadeOut(0.18);
    }
    nextAction.reset();
    if (isDeathClip && this.config.activeTool === 'character-factory') {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
      this.pendingDeathRagdollHandoff = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
      this.pendingDeathRagdollHandoff = false;
    }
    nextAction.fadeIn(0.18).play();
    this.customCharAction = nextAction;
    this.telemetry.activeCharacterAnimIndex = clamped;
    this.straps?.showClip(clamped);
    this.publishTelemetry();
  }

  /**
   * Lets the user remap any physics slot (e.g. head, chest, r_forearm) to any bone
   * in their imported GLB, then immediately re-runs skin-weight mesh-to-rig fitting!
   */
  public remapCharacterBone(slotId: string, boneName: string) {
    if (!this.customCharacterRoot) return;
    const bone = this.customAllBones.find((b) => b.name === boneName);
    if (!bone) {
      delete this.customCharBones[slotId];
    } else {
      this.customCharBones[slotId] = bone;
      this.customCharRestLocalQuat.set(slotId, bone.quaternion.clone());
      this.customCharRestLocalPos.set(slotId, bone.position.clone());
      const wq = new THREE.Quaternion();
      bone.getWorldQuaternion(wq);
      this.customCharRestWorldQuat.set(slotId, wq);
    }
    this.refitMeshToRig();
  }

  /**
   * Re-runs exact SkinnedMesh.applyBoneTransform & spatial mesh-to-rig fitting, rebuilds
   * bone-parented Box or Capsule colliders, snaps spring anchors to mesh surfaces, and updates
   * the cannon-es ragdoll proportions to hug the character mesh tightly.
   */
  public refitMeshToRig() {
    if (!this.customCharacterRoot) {
      this.runBuiltInRigFit();
      this.publishTelemetry();
      return;
    }

    this.disposeCustomColliderMeshes();

    // Save current animated pose, then temporarily restore the clean bind pose so mesh-to-rig fitting,
    // customCharRestWorldQuat, and cannon-es ragdoll spheres are ALL calibrated in the EXACT same pose!
    const savedRootPos = this.customCharacterRoot.position.clone();
    const savedRootQuat = this.customCharacterRoot.quaternion.clone();
    const savedBones = new Map<THREE.Bone, { pos: THREE.Vector3; quat: THREE.Quaternion }>();
    for (const bone of this.customAllBones) {
      savedBones.set(bone, { pos: bone.position.clone(), quat: bone.quaternion.clone() });
      const rq = this.customAllBonesRestLocalQuat.get(bone);
      const rp = this.customAllBonesRestLocalPos.get(bone);
      if (rq) bone.quaternion.copy(rq);
      if (rp) bone.position.copy(rp);
    }
    this.customCharacterRoot.position.set(0, 0, 0);
    this.customCharacterRoot.quaternion.identity();
    this.customCharacterRoot.updateMatrixWorld(true);
    this.customCharacterRoot.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        (obj as THREE.SkinnedMesh).skeleton?.update();
      }
    });

    const fitResult = fitCharacterMeshToRig(
      this.customCharacterRoot,
      this.customCharBones,
      this.customAllBones,
      true
    );

    // Adopt any spatially discovered bones and record exact bind-pose world quaternions for ALL slots
    Object.entries(fitResult.discoveredBones).forEach(([slot, bone]) => {
      if (!this.customCharBones[slot]) {
        this.customCharBones[slot] = bone;
        this.customCharRestLocalQuat.set(slot, bone.quaternion.clone());
        this.customCharRestLocalPos.set(slot, bone.position.clone());
      }
    });
    Object.entries(this.customCharBones).forEach(([slot, bone]) => {
      const wq = new THREE.Quaternion();
      bone.getWorldQuaternion(wq);
      this.customCharRestWorldQuat.set(slot, wq);
    });

    this.customFittedVolumes = fitResult.volumes;
    this.customBoneWorldBounds = fitResult.boneWorldBounds;
    this.activeElementAnchors = fitResult.elementAnchors;
    this.telemetry.rigFit = fitResult.summary;

    const ragdollMap = new Map<
      string,
      { worldCenter: THREE.Vector3; worldHalfExtents: THREE.Vector3; jointWorldPos?: THREE.Vector3 }
    >();

    VANGUARD_BONE_COLLIDERS.forEach((spec) => {
      const vol = fitResult.volumes.get(spec.id);
      if (!vol) return;

      const ov = this.config.boneOverrides[spec.id];
      const worldCenter = vol.worldCenter.clone();
      const worldHalfExtents = vol.worldHalfExtents.clone();
      if (ov) {
        worldCenter.x += ov.offsetX;
        worldCenter.y += ov.offsetY;
        worldCenter.z += ov.offsetZ;
        worldHalfExtents.x *= ov.scaleX;
        worldHalfExtents.y *= ov.scaleY;
        worldHalfExtents.z *= ov.scaleZ;
      }
      const jointWorldPos = vol.bone ? vol.bone.getWorldPosition(new THREE.Vector3()) : undefined;
      ragdollMap.set(spec.id, { worldCenter, worldHalfExtents, jointWorldPos });

      const effShape: ColliderShape = ov?.shape ?? this.config.colliderShape;
      const { colObj, hitMesh } = this.buildFittedColliderPair(
        vol,
        spec,
        effShape,
        vol.bone,
        this.customCharacterRoot
      );

      // Parent directly to the THREE.Bone in bone-local coordinates so colliders follow every animation & ragdoll frame 1:1!
      if (vol.bone) {
        if (colObj.userData.isModelDuplicate) {
          colObj.position.set(0, 0, 0);
          hitMesh.position.set(0, 0, 0);
        } else {
          colObj.position.copy(vol.localCenter);
          hitMesh.position.copy(vol.localCenter);
          if (effShape === 'capsule' || effShape === 'cylinder') {
            colObj.quaternion.copy(vol.localAxisQuat);
            hitMesh.quaternion.copy(vol.localAxisQuat);
          }
        }
        vol.bone.add(colObj, hitMesh);
      } else if (this.customColliderHelperGroup) {
        colObj.position.copy(vol.worldCenter);
        hitMesh.position.copy(vol.worldCenter);
        if (effShape === 'capsule' || effShape === 'cylinder') {
          colObj.quaternion.copy(vol.localAxisQuat);
          hitMesh.quaternion.copy(vol.localAxisQuat);
        }
        this.customColliderHelperGroup.add(colObj, hitMesh);
      }

      this.customColliderMeshes.set(spec.id, colObj);
      this.customHitboxMeshes.set(spec.id, hitMesh);
    });

    // Build full live-skinned duplicate collision model when global shape is 'mesh'
    this.rebuildCustomModelCloneColliders();

    // Snap Spring-Bone anchors (Cape, Plume, Tassel) directly onto the character's fitted mesh surfaces!
    const snapAnchorToWorld = (anchor: THREE.Object3D | null, worldPos: THREE.Vector3) => {
      if (!anchor || !anchor.parent) return;
      anchor.parent.updateMatrixWorld(true);
      const localPos = anchor.parent.worldToLocal(worldPos.clone());
      anchor.position.copy(localPos);
    };
    snapAnchorToWorld(this.customCapeAnchor, fitResult.elementAnchors.capeWorldPos);
    snapAnchorToWorld(this.customPlumeAnchor, fitResult.elementAnchors.plumeWorldPos);
    snapAnchorToWorld(this.customTasselAnchor, fitResult.elementAnchors.tasselWorldPos);

    // Keep pelvis rest world position aligned with the fitted pelvis volume
    const pelvisVol = fitResult.volumes.get('pelvis');
    if (pelvisVol) {
      this.customCharPelvisRestWorldPos.copy(pelvisVol.worldCenter);
    }

    // Rebuild cannon-es ragdoll rigid bodies & joint pivots to match the character's exact bind-pose mesh proportions!
    this.ragdollWorld.rebuildFromFittedRig(ragdollMap);
    this.rebuildRagdollDebugVisuals();

    // Restore live animation / ragdoll pose after clean bind-pose fitting
    this.customCharacterRoot.position.copy(savedRootPos);
    this.customCharacterRoot.quaternion.copy(savedRootQuat);
    savedBones.forEach((tr, bone) => {
      bone.position.copy(tr.pos);
      bone.quaternion.copy(tr.quat);
    });
    this.customCharacterRoot.updateMatrixWorld(true);
    this.updateBoneSelectionVisuals();
    this.publishTelemetry();
  }

  /**
   * 1-Click Auto-Map Boxes & Elements to Character:
   * Fits all 12 bone collision boxes/capsules, ragdoll physics bodies, spring-bone surface
   * anchors, and equipment socket offset directly onto the active character's live 3D geometry.
   */
  public autoMapAllElements(): AutoMapResult {
    // Only reset pose for the built-in procedural robot (all 12 bones are controlled directly).
    // For imported rigged GLBs, fit directly in the CURRENT synchronized live pose so all skeleton
    // bones (Neck, Clavicles, Spine1..N, Twist bones) match the exact live skinned vertices!
    if (!this.config.ragdollActive && !this.customCharacterRoot) {
      this.resetCharacterPose();
    }
    this.refitMeshToRig();

    // Also snap built-in robot spring anchors if built-in character is active
    if (!this.customCharacterRoot && this.activeElementAnchors) {
      const snapBuiltIn = (anchor: THREE.Object3D, worldPos: THREE.Vector3) => {
        if (!anchor.parent) return;
        anchor.parent.updateMatrixWorld(true);
        anchor.position.copy(anchor.parent.worldToLocal(worldPos.clone()));
      };
      snapBuiltIn(this.vanguard.capeAnchor, this.activeElementAnchors.capeWorldPos);
      snapBuiltIn(this.vanguard.plumeAnchor, this.activeElementAnchors.plumeWorldPos);
      snapBuiltIn(this.vanguard.tasselAnchor, this.activeElementAnchors.tasselWorldPos);
    }

    const weaponOffset = this.autoFitEquipmentToBone();
    const sum = this.telemetry.rigFit;
    return {
      mappedSlots: sum?.mappedSlots ?? 12,
      totalSlots: sum?.totalSlots ?? 12,
      coveragePct: sum?.meshCoveragePct ?? 100,
      weaponOffset,
    };
  }

  /**
   * Computes a flush surface attachment offset (in meters) using the fitted mesh bounds
   * of the currently selected Equipment Target Bone so props sit cleanly against the mesh!
   */
  public autoFitEquipmentToBone(): { x: number; y: number; z: number } {
    const target = this.config.weaponAttachBone || 'r_hand';
    const vols = this.customCharacterRoot ? this.customFittedVolumes : this.builtInFittedVolumes;
    const rawBoundsMap = this.customCharacterRoot ? this.customBoneWorldBounds : this.builtInBoneWorldBounds;

    const vol = vols.get(target === 'back' ? 'chest' : target);
    const rawBounds = rawBoundsMap.get(target);
    const half = vol?.worldHalfExtents ?? rawBounds?.halfExtents;

    if (half) {
      if (target === 'back') return { x: 0, y: 0.04, z: Number((half.z + 0.035).toFixed(3)) };
      if (target === 'chest') return { x: 0, y: 0.02, z: Number((half.z + 0.035).toFixed(3)) };
      if (target === 'head') return { x: 0, y: Number((half.y + 0.04).toFixed(3)), z: 0 };
      if (target === 'pelvis') return { x: Number((half.x + 0.04).toFixed(3)), y: 0, z: 0 };
      return { x: 0, y: 0.015, z: Number(Math.min(0.1, half.z + 0.015).toFixed(3)) };
    }

    if (target === 'back') return { x: 0, y: 0.04, z: 0.06 };
    if (target === 'head') return { x: 0, y: 0.22, z: 0 };
    if (target === 'chest') return { x: 0, y: 0.05, z: 0.16 };
    if (target === 'pelvis') return { x: 0.2, y: 0, z: 0.04 };
    return { x: 0, y: 0, z: 0.04 };
  }

  public clearCustomGlb() {
    this.customGlbSource = null;
    this.customGlbName = null;
    this.telemetry.customGlbName = null;
    this.rebuildActiveToolStage(true);
  }

  private mountCustomCharacter(
    model: THREE.Object3D,
    animations: THREE.AnimationClip[],
    fileName: string
  ) {
    this.clearCustomCharacter();

    // Normalize character to ~1.82m standing height grounded at y = 0
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const heightRef = rawSize.y > 0.05 ? rawSize.y : Math.max(rawSize.x, rawSize.z, 0.001);
    const normScale = 1.82 / heightRef;
    this.customNormScale = normScale;
    model.updateMatrix();
    this.customCharOwnMatrix.copy(model.matrix);
    model.scale.multiplyScalar(normScale);
    model.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.y -= scaledBox.min.y;
    model.position.z -= center.z;

    const allBones: THREE.Bone[] = [];
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
      if ((obj as THREE.Bone).isBone) {
        allBones.push(obj as THREE.Bone);
      }
    });
    this.customAllBones = allBones;

    const root = new THREE.Group();
    root.name = `CustomCharacter_${fileName}`;
    root.add(model);
    this.scene.add(root);
    root.updateMatrixWorld(true);

    // Map common humanoid skeleton naming conventions (Mixamo, Rigify, Unity, Unreal, VRM, AssetBench-Robot)
    // with explicit exclusion guards so helper/end/roll/clavicle/opposite-side bones are never mis-assigned!
    const findBone = (patterns: RegExp[], exclude?: RegExp): THREE.Bone | null => {
      for (const rx of patterns) {
        const hit = allBones.find((b) => {
          const n = b.name.toLowerCase();
          if (exclude && exclude.test(n)) return false;
          return rx.test(n);
        });
        if (hit) return hit;
      }
      return null;
    };

    const mapped: Record<string, THREE.Object3D> = {};
    const assignIf = (slot: string, bone: THREE.Bone | null) => {
      if (bone) mapped[slot] = bone;
    };

    const leafExclude = /(?:end|nub|tip|twist|roll|ik|pole|target|helper|ctrl|control|finger|thumb|toe|eye|jaw)/;
    const armUpperExclude = /(?:fore|lower|elbow|wrist|hand|finger|thumb|clavicle|collar|twist|roll|end|nub|ik)/;
    const armLowerExclude = /(?:upper|shoulder|clavicle|wrist|hand|finger|thumb|twist|roll|end|nub|ik)/;

    assignIf('pelvis', findBone([/(^|[:._-])hips?($|[^a-z])/, /pelvis/, /hips/], leafExclude));
    assignIf('spine', findBone([/(^|[:._-])spine($|[^0-9a-z])/, /spine_?0?1($|[^0-9])/], leafExclude));
    assignIf('chest', findBone([/upper_?chest/, /chest/, /spine_?0?2($|[^0-9])/, /spine2/, /torso/], leafExclude));
    assignIf(
      'head',
      findBone([/(^|[:._-])head($|[^a-z])/, /mixamorig\d*:?head($|[^a-z])/, /head/], /(?:top|end|nub|jaw|eye|ear|hair|hat|helmet|visor|ik)/)
    );

    // Left arm & hand (strictly exclude right-side names!)
    assignIf(
      'l_upper_arm',
      findBone(
        [
          /left_?upper_?arm/,
          /upper_?arm[._-]?l($|[^a-z])/,
          /(^|[:._-])l[._-]upper_?arm/,
          /left_?arm($|[^a-z])/,
          /mixamorig\d*:?leftarm($|[^a-z])/,
          /(^|[:._-])arm[._-]?l($|[^a-z])/,
          /(^|[:._-])l[._-]arm($|[^a-z])/,
        ],
        new RegExp(`right|${armUpperExclude.source}`)
      )
    );
    assignIf(
      'l_forearm',
      findBone(
        [
          /left_?fore_?arm/,
          /left_?lower_?arm/,
          /fore_?arm[._-]?l($|[^a-z])/,
          /lower_?arm[._-]?l($|[^a-z])/,
          /(^|[:._-])l[._-](?:fore|lower)_?arm/,
          /elbow[._-]?l($|[^a-z])/,
        ],
        new RegExp(`right|${armLowerExclude.source}`)
      )
    );
    assignIf(
      'l_hand',
      findBone([/left_?hand/, /hand[._-]?l($|[^a-z])/, /(^|[:._-])l[._-]hand/, /wrist[._-]?l($|[^a-z])/], /right|finger|thumb|end|nub|ik/)
    );

    // Right arm & hand (strictly exclude left-side names!)
    assignIf(
      'r_upper_arm',
      findBone(
        [
          /right_?upper_?arm/,
          /upper_?arm[._-]?r($|[^a-z])/,
          /(^|[:._-])r[._-]upper_?arm/,
          /right_?arm($|[^a-z])/,
          /mixamorig\d*:?rightarm($|[^a-z])/,
          /(^|[:._-])arm[._-]?r($|[^a-z])/,
          /(^|[:._-])r[._-]arm($|[^a-z])/,
        ],
        new RegExp(`left|${armUpperExclude.source}`)
      )
    );
    assignIf(
      'r_forearm',
      findBone(
        [
          /right_?fore_?arm/,
          /right_?lower_?arm/,
          /fore_?arm[._-]?r($|[^a-z])/,
          /lower_?arm[._-]?r($|[^a-z])/,
          /(^|[:._-])r[._-](?:fore|lower)_?arm/,
          /elbow[._-]?r($|[^a-z])/,
        ],
        new RegExp(`left|${armLowerExclude.source}`)
      )
    );
    assignIf(
      'r_hand',
      findBone([/right_?hand/, /hand[._-]?r($|[^a-z])/, /(^|[:._-])r[._-]hand/, /wrist[._-]?r($|[^a-z])/], /left|finger|thumb|end|nub|ik/)
    );

    // Legs (strictly separate left vs right and upper vs lower!)
    assignIf(
      'l_thigh',
      findBone(
        [/left_?up_?leg/, /left_?thigh/, /thigh[._-]?l($|[^a-z])/, /up_?leg[._-]?l($|[^a-z])/, /(^|[:._-])l[._-](?:thigh|up_?leg)/],
        new RegExp(`right|${leafExclude.source}`)
      )
    );
    assignIf(
      'l_shin',
      findBone(
        [/left_?shin/, /left_?calf/, /left_?lower_?leg/, /left_?leg($|[^a-z])/, /(?:shin|calf|lower_?leg|leg)[._-]?l($|[^a-z])/, /(^|[:._-])l[._-](?:shin|calf|lower_?leg)/],
        new RegExp(`right|up_?leg|thigh|foot|ankle|${leafExclude.source}`)
      )
    );
    assignIf(
      'r_thigh',
      findBone(
        [/right_?up_?leg/, /right_?thigh/, /thigh[._-]?r($|[^a-z])/, /up_?leg[._-]?r($|[^a-z])/, /(^|[:._-])r[._-](?:thigh|up_?leg)/],
        new RegExp(`left|${leafExclude.source}`)
      )
    );
    assignIf(
      'r_shin',
      findBone(
        [/right_?shin/, /right_?calf/, /right_?lower_?leg/, /right_?leg($|[^a-z])/, /(?:shin|calf|lower_?leg|leg)[._-]?r($|[^a-z])/, /(^|[:._-])r[._-](?:shin|calf|lower_?leg)/],
        new RegExp(`left|up_?leg|thigh|foot|ankle|${leafExclude.source}`)
      )
    );

    // Record clean bind-pose local transforms for EVERY bone (mapped + intermediate spine/clavicle/hand/foot bones)
    this.customAllBonesRestLocalQuat.clear();
    this.customAllBonesRestLocalPos.clear();
    for (const bone of allBones) {
      this.customAllBonesRestLocalQuat.set(bone, bone.quaternion.clone());
      this.customAllBonesRestLocalPos.set(bone, bone.position.clone());
    }

    // Record rest local & world transforms for clean ragdoll/standup transitions
    Object.entries(mapped).forEach(([slot, bone]) => {
      this.customCharRestLocalQuat.set(slot, bone.quaternion.clone());
      this.customCharRestLocalPos.set(slot, bone.position.clone());
      const wq = new THREE.Quaternion();
      bone.getWorldQuaternion(wq);
      this.customCharRestWorldQuat.set(slot, wq);
    });

    if (mapped.pelvis) {
      mapped.pelvis.getWorldPosition(this.customCharPelvisRestWorldPos);
    } else {
      this.customCharPelvisRestWorldPos.set(0, 0.96, 0);
    }

    // Create Equipment Hand Sockets (attached to real hand bones or fallback humanoid offsets)
    const rSocket = new THREE.Object3D();
    rSocket.name = 'CustomRightHandSocket';
    if (mapped.r_hand) {
      const invScale = 1 / Math.max(normScale, 0.0001);
      rSocket.scale.setScalar(invScale);
      mapped.r_hand.add(rSocket);
    } else {
      rSocket.position.set(0.42, 0.96, 0.14);
      root.add(rSocket);
    }
    this.customRightHandSocket = rSocket;

    const lSocket = new THREE.Object3D();
    lSocket.name = 'CustomLeftHandSocket';
    if (mapped.l_hand) {
      const invScale = 1 / Math.max(normScale, 0.0001);
      lSocket.scale.setScalar(invScale);
      mapped.l_hand.add(lSocket);
    } else {
      lSocket.position.set(-0.42, 1.02, 0.14);
      root.add(lSocket);
    }
    this.customLeftHandSocket = lSocket;

    // Create Spring-Bone Anchors (Cape, Plume, Tassel) on real chest/head/pelvis or fallback
    const makeAnchor = (bone: THREE.Object3D | undefined, localOff: [number, number, number], fallbackPos: [number, number, number]) => {
      const a = new THREE.Object3D();
      a.userData = { isHelper: true };
      if (bone) {
        const inv = 1 / Math.max(normScale, 0.0001);
        a.position.set(localOff[0] * inv, localOff[1] * inv, localOff[2] * inv);
        bone.add(a);
      } else {
        a.position.set(...fallbackPos);
        root.add(a);
      }
      return a;
    };
    this.customCapeAnchor = makeAnchor(mapped.chest, [0, 0.12, -0.16], [0, 1.4, -0.18]);
    this.customPlumeAnchor = makeAnchor(mapped.head, [0, 0.18, -0.06], [0, 1.82, -0.06]);
    this.customTasselAnchor = makeAnchor(mapped.pelvis, [0.16, -0.02, 0.06], [0.18, 0.94, 0.06]);

    // Fallback group for any unmapped bone collider helpers
    const helperGroup = new THREE.Group();
    helperGroup.name = 'CustomBoneColliders';
    root.add(helperGroup);
    this.customColliderHelperGroup = helperGroup;

    // Live THREE.SkeletonHelper so user can inspect the real GLB rig inside the mesh
    if (allBones.length > 0) {
      const skelHelper = new THREE.SkeletonHelper(model);
      skelHelper.userData = { isHelper: true };
      (skelHelper.material as THREE.LineBasicMaterial).depthTest = false;
      skelHelper.renderOrder = 22;
      skelHelper.visible = this.config.showSkeleton;
      this.scene.add(skelHelper);
      this.customSkeletonHelper = skelHelper;
    }

    // Wire up embedded GLB animations via THREE.AnimationMixer
    this.customCharClips = animations;
    const animNames = animations.map((clip, i) => clip.name || `Clip ${i + 1}`);
    let startIdx = 0;
    const idleIdx = animNames.findIndex((n) => /idle/i.test(n));
    if (idleIdx >= 0) startIdx = idleIdx;

    if (animations.length > 0) {
      this.customCharMixer = new THREE.AnimationMixer(model);
      const action = this.customCharMixer.clipAction(animations[startIdx]);
      action.play();
      this.customCharAction = action;
      // Evaluate initial skinned frame immediately so floor-snapping measures real posed feet!
      this.customCharMixer.update(0);
    }

    this.cachedFloorMeshesRoot = null;
    this.customCharacterRoot = root;
    this.customCharacterModel = model;
    this.customCharacterName = fileName;
    this.customCharBones = mapped;
    this.lastAttachBoneKey = '';

    // Snap actual skinned/static mesh bottom flush to y = 0 BEFORE fitting colliders
    this.snapCharacterTargetToFloor(model, root, false);

    this.telemetry.customCharacterName = fileName;
    this.telemetry.characterBoneCount = allBones.length;
    this.telemetry.characterAnimNames = animNames;
    this.telemetry.activeCharacterAnimIndex = startIdx;

    // Run real skin-weight mesh-to-rig fitting immediately on mount!
    this.refitMeshToRig();
    this.syncEquipmentMeshes();
    this.applyWireframeMode();
    this.handCharacterToStraps();
    this.rebuildActiveToolStage(true);
    this.captureCharacterThumbnail();
  }

  public async loadGlbFile(file: File, targetRole: ImportTargetRole = 'prop'): Promise<void> {
    const buffer = await file.arrayBuffer();
    // Draco and KTX2 decoders are the site's own copies, fetched only when a file needs them
    const loader = (this.gltfLoader ??= new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'))
      .setKTX2Loader(new KTX2Loader().setTranscoderPath('/basis/').detectSupport(this.renderer)));
    return new Promise((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => {
          // Always prepare a normalized prop clone so Optimiser/Inspector/Retopology/Arranger can also use it
          const propClone = SkeletonUtils.clone(gltf.scene);
          const propBox = new THREE.Box3().setFromObject(propClone);
          const propSize = propBox.getSize(new THREE.Vector3());
          const propMaxDim = Math.max(propSize.x, propSize.y, propSize.z, 0.001);
          propClone.updateMatrix();
          this.customPropOwnMatrix.copy(propClone.matrix);
          this.customGlbClips = gltf.animations ?? [];
          propClone.scale.multiplyScalar(1.45 / propMaxDim);

          const scaledPropBox = new THREE.Box3().setFromObject(propClone);
          const propCenter = scaledPropBox.getCenter(new THREE.Vector3());
          propClone.position.x -= propCenter.x;
          propClone.position.y -= scaledPropBox.min.y;
          propClone.position.z -= propCenter.z;
          propClone.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.castShadow = true;
              c.receiveShadow = true;
            }
          });

          const propWrapper = new THREE.Group();
          propWrapper.name = file.name.replace(/\.(glb|gltf)$/i, '');
          propWrapper.add(propClone);

          this.customGlbSource = propWrapper;
          this.customGlbName = file.name;
          this.telemetry.customGlbName = file.name;

          if (targetRole === 'character') {
            this.mountCustomCharacter(gltf.scene, gltf.animations ?? [], file.name);
          } else if (targetRole === 'arranger') {
            this.spawnCustomGlbProp();
            this.rebuildActiveToolStage(true);
          } else {
            this.rebuildActiveToolStage(true);
          }

          resolve();
        },
        (err) => reject(err)
      );
    });
  }

  /** Stage space -> the imported file's own space, for the prop shown in the Optimiser, Inspector and Retopology steps. */
  private propToFile(prop: THREE.Object3D): THREE.Matrix4 {
    const model = prop.children[0];
    if (!this.customGlbSource || prop.name !== this.customGlbSource.name || !model) return new THREE.Matrix4();
    model.updateMatrix();
    return this.customPropOwnMatrix.clone().multiply(model.matrix.clone().invert());
  }

  /** Stage space -> the imported character's own space. */
  private characterToFile(): THREE.Matrix4 {
    if (!this.customCharacterModel) return new THREE.Matrix4();
    this.customCharacterModel.updateMatrix();
    return this.customCharOwnMatrix.clone().multiply(this.customCharacterModel.matrix.clone().invert());
  }

  /** The character as it was imported (own size, bind pose), plus engine-named colliders on its bones. */
  private addCharacterToExport(scene: THREE.Object3D, tool: ToolId) {
    const custom = this.customCharacterModel;
    const source = custom ?? this.vanguard.root;
    const stage = this.customCharacterRoot ?? this.vanguard.root;
    stage.updateMatrixWorld(true);
    const { clone, map } = cloneWithMap(source);
    const withEquipment = tool === 'equipment-animator';
    const equipment = withEquipment ? [this.weaponAsm, this.shieldAsm] : [];

    // Colliders are placed before the workbench's helpers are taken out
    const toFile = this.characterToFile().multiply(stage.matrixWorld.clone().invert());
    const format = this.config.engineExportFormat;
    const base = renderMeshName(source, (this.customCharacterName ?? 'AssetBench_Robot').replace(/\.[^.]+$/, ''));
    const colliders: { parent: THREE.Object3D; mesh: THREE.Mesh }[] = [];
    const place = (at: THREE.Object3D, geometry: THREE.BufferGeometry, part: string) => {
      const mesh = makeCollider(geometry, colliderName(format, base, part, colliders.length));
      const parent = at.parent && map.get(at.parent);
      at.updateMatrix();
      (parent ? at.matrix : toFile.clone().multiply(at.matrixWorld)).decompose(mesh.position, mesh.quaternion, mesh.scale);
      colliders.push({ parent: parent ?? scene, mesh });
    };
    if (tool === 'character-factory') {
      (custom ? this.customHitboxMeshes : this.vanguard.hitboxMeshes).forEach((hit, slot) =>
        place(hit, colliderGeometry(hit.geometry, Boolean(hit.userData.isModelDuplicate)), slot)
      );
    }
    for (const asm of equipment) {
      if (!asm) continue;
      if (!map.has(asm.group)) {
        // Held on a socket outside the model (no hand bone was found)
        const copy = cloneWithMap(asm.group);
        toFile.clone().multiply(asm.group.matrixWorld).decompose(copy.clone.position, copy.clone.quaternion, copy.clone.scale);
        copy.map.forEach((to, from) => map.set(from, to));
        scene.add(copy.clone);
      }
      place(asm.colliderMesh, colliderGeometry(asm.colliderMesh.geometry, false), asm.colliderMesh.name.replace(/^COL_/, ''));
    }

    if (!withEquipment) {
      for (const asm of [this.weaponAsm, this.shieldAsm]) if (asm) map.get(asm.group)?.removeFromParent();
    }
    stripHelpers(clone);
    scene.children.forEach((c) => stripHelpers(c));
    colliders.forEach(({ parent, mesh }) => parent.add(mesh));

    if (custom) {
      for (const bone of this.customAllBones) {
        const to = map.get(bone);
        const q = this.customAllBonesRestLocalQuat.get(bone);
        const p = this.customAllBonesRestLocalPos.get(bone);
        if (to && q) to.quaternion.copy(q);
        if (to && p) to.position.copy(p);
      }
      this.customCharOwnMatrix.decompose(clone.position, clone.quaternion, clone.scale);
    }
    scene.add(clone);
    return clone;
  }

  /** Builds the file for the current step. */
  public async buildExportGlb(): Promise<{ fileName: string; bytes: ArrayBuffer }> {
    const scene = new THREE.Scene();
    const tool = this.config.activeTool;
    const format = this.config.engineExportFormat;
    let animations: THREE.AnimationClip[] = [];
    let sourceName = this.customGlbName ?? 'assetbench-robot';

    if (tool === 'glb-optimiser' || tool === 'glb-inspector' || tool === 'retopology') {
      const prop = this.activePropMesh!;
      const isCustom = Boolean(this.customGlbSource) && prop.name === this.customGlbSource!.name;
      const toFile = this.propToFile(prop);
      const { clone } = cloneWithMap(prop);
      clone.position.set(0, 0, 0);
      const model = isCustom ? clone.children[0] : clone;
      if (isCustom) {
        this.customPropOwnMatrix.decompose(model.position, model.quaternion, model.scale);
        animations = this.customGlbClips;
      }
      stripHelpers(model);
      const label = isCustom ? prop.name : this.telemetry.diagnostics?.assetName ?? 'Prop';
      if (!isCustom) sourceName = label;
      const base = renderMeshName(model, label);
      scene.add(model);
      const shapes = (tool === 'retopology' ? this.retopoPreviewGroup : this.colliderPreviewGroup).children.filter(
        (c): c is THREE.Mesh => c instanceof THREE.Mesh
      );
      const convex = tool !== 'retopology' || this.config.retopoEnforceConvex;
      if (tool !== 'glb-inspector') {
        shapes.forEach((shape, i) => {
          shape.updateMatrix();
          const geometry = colliderGeometry(shape.geometry, false).applyMatrix4(toFile.clone().multiply(shape.matrix));
          scene.add(makeCollider(geometry, colliderName(format, base, `Part${i + 1}`, i, convex), convex));
        });
      }
    } else if (tool === 'asset-arranger') {
      sourceName = 'arranged-props';
      this.arrangerWorld.bodies.forEach((body, i) => {
        const { clone } = cloneWithMap(body.mesh);
        stripHelpers(clone);
        const base = renderMeshName(clone, `${body.kind}_${i + 1}`);
        const h = body.halfExtents;
        const shape =
          body.kind === 'barrel'
            ? new THREE.CylinderGeometry(h.x * 0.96, h.x * 0.96, h.y * 2, 12)
            : body.kind === 'sphere'
              ? new THREE.SphereGeometry(h.x, 12, 8)
              : new THREE.BoxGeometry(h.x * 2, h.y * 2, h.z * 2);
        clone.add(makeCollider(colliderGeometry(shape, false), colliderName(format, base, `Body${i + 1}`, i)));
        scene.add(clone);
      });
    } else {
      sourceName = this.customCharacterName ?? 'assetbench-robot';
      const straps = this.strapMode && this.customCharacterModel ? this.straps : null;
      const strapClips = await straps?.exportClips();
      const model = this.addCharacterToExport(scene, tool);
      animations = strapClips ?? (this.customCharacterModel ? this.customCharClips : []);
      if (tool === 'animation-optimiser' && !this.strapMode) {
        const bake = this.bakeSpringBones();
        for (const node of bake.nodes) {
          scene.add(node);
          if (node.name === 'CharacterMotion') node.add(model);
        }
        animations = [bake.clip, ...animations];
      }
    }

    const bytes = await writeGlb(scene, animations, format);
    const stem = sourceName.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').toLowerCase() || 'model';
    return { fileName: `${stem}-${ENGINE_FILE_TAG[format]}-physics.glb`, bytes };
  }

  public async exportActiveGlb(): Promise<{ fileName: string; bytes: ArrayBuffer }> {
    const file = await this.buildExportGlb();
    const url = URL.createObjectURL(new Blob([file.bytes], { type: 'model/gltf-binary' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return file;
  }

  /** Every bone's fitted collider, in the file's own units, relative to its bone. */
  private describeBoneColliders() {
    const hits = this.customCharacterModel ? this.customHitboxMeshes : this.vanguard.hitboxMeshes;
    return VANGUARD_BONE_COLLIDERS.filter((spec) => hits.has(spec.id)).map((spec) => {
      const hit = hits.get(spec.id)!;
      hit.geometry.computeBoundingBox();
      const box = hit.geometry.boundingBox!;
      const centre = box.getCenter(new THREE.Vector3()).multiply(hit.scale).applyQuaternion(hit.quaternion).add(hit.position);
      const shape = this.config.boneOverrides[spec.id]?.shape ?? this.config.colliderShape;
      return {
        id: spec.id,
        bone: this.customCharBones[spec.id]?.name ?? hit.parent?.name ?? null,
        shape: shape === 'mesh' ? 'hull' : shape,
        center: centre.toArray(),
        rotation: hit.quaternion.toArray(),
        size: box.getSize(new THREE.Vector3()).multiply(hit.scale).toArray(),
        zone: spec.zone,
        damageMultiplier: spec.damageMultiplier,
        massKg: spec.massKg,
        swingLimitDeg: spec.swingLimitDeg,
        twistLimitDeg: spec.twistLimitDeg,
      };
    });
  }

  public exportPhysicsJson() {
    const payload = {
      generator: 'AssetBench Simple Physics (cannon-es)',
      exportedAt: new Date().toISOString(),
      activeTool: this.config.activeTool,
      characterRagdoll: {
        gravity: this.config.ragdollGravity,
        damping: this.config.ragdollDamping,
        colliderInflation: this.config.colliderInflation,
        space: 'bone-local',
        bones: this.describeBoneColliders(),
      },
      equipmentCollision: {
        weapon: this.config.weaponType,
        shield: this.config.shieldType,
        behaviour: this.config.equipmentBehaviour,
        offset: [this.config.weaponOffsetX, this.config.weaponOffsetY, this.config.weaponOffsetZ],
        lastMetrics: this.telemetry.weaponCollision,
      },
      arrangerRigidBody: {
        gravity: this.config.arrangerGravity,
        restitution: this.config.arrangerRestitution,
        friction: this.config.arrangerFriction,
        solverIterations: this.config.arrangerSolverIters,
        metrics: this.telemetry.arranger,
      },
      colliderSimplification: {
        mode: this.config.simplificationMode,
        metrics: this.telemetry.optimiser,
      },
      diagnostics: this.telemetry.diagnostics,
      springBones: {
        stiffness: this.config.springStiffness,
        damping: this.config.springDamping,
        wind: this.config.springWind,
        bodyCollision: this.config.springBodyCollision,
        bake: this.telemetry.springBake,
      },
      retopology: {
        format: this.config.engineExportFormat,
        targetTriangles: this.config.retopoTargetTris,
        skinOffsetM: this.config.retopoSkinOffset,
        enforceConvex: this.config.retopoEnforceConvex,
        metrics: this.telemetry.retopo,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assetbench-${this.config.activeTool}-manifest.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // -------------------------------------------------------------------------
  // PER-FRAME KINEMATICS & REAL CANNON-ES PHYSICS UPDATES
  // -------------------------------------------------------------------------
  private resetCharacterPose() {
    const b = this.vanguard.bones;
    b.pelvis.position.set(0, 0.96, 0);
    Object.values(b).forEach((bone) => bone.rotation.set(0, 0, 0));
    b.l_upper_arm.rotation.z = -0.14;
    b.r_upper_arm.rotation.z = 0.14;
    b.l_forearm.rotation.x = -0.18;
    b.r_forearm.rotation.x = -0.18;

    if (this.customCharacterRoot) {
      this.customCharacterRoot.position.set(0, 0, 0);
      this.customCharacterRoot.quaternion.identity();
      for (const bone of this.customAllBones) {
        const rq = this.customAllBonesRestLocalQuat.get(bone);
        const rp = this.customAllBonesRestLocalPos.get(bone);
        if (rq) bone.quaternion.copy(rq);
        if (rp) bone.position.copy(rp);
      }
      Object.entries(this.customCharBones).forEach(([slot, bone]) => {
        const rq = this.customCharRestLocalQuat.get(slot);
        const rp = this.customCharRestLocalPos.get(slot);
        if (rq) bone.quaternion.copy(rq);
        if (rp) bone.position.copy(rp);
      });
    }
  }

  private syncCustomColliderPositions() {
    if (!this.customCharacterRoot) return;
    this.customCharacterRoot.updateMatrixWorld(true);
    VANGUARD_BONE_COLLIDERS.forEach((spec) => {
      const bone = this.customCharBones[spec.id];
      if (!bone) return;
      const col = this.customColliderMeshes.get(spec.id);
      const hit = this.customHitboxMeshes.get(spec.id);
      if (col && hit) {
        bone.getWorldPosition(_vec1);
        this.customCharacterRoot!.worldToLocal(_vec1);
        col.position.copy(_vec1);
        hit.position.copy(_vec1);
      }
    });
  }

  private alignSegmentMesh(mesh: THREE.Object3D, pA: THREE.Vector3, pB: THREE.Vector3) {
    mesh.position.copy(pA).lerp(pB, 0.5);
    _vec1.subVectors(pB, pA);
    if (_vec1.lengthSq() > 1e-6) {
      _vec1.normalize();
      _quat1.setFromUnitVectors(_down, _vec1);
      mesh.quaternion.copy(_quat1);
    }
  }

  /**
   * Collects and caches real character meshes (excluding collider helpers & attached equipment)
   * so exact mesh-surface floor snapping runs in <0.15ms per frame with zero allocations.
   */
  private getCharacterFloorMeshes(meshRoot: THREE.Object3D): THREE.Mesh[] {
    if (this.cachedFloorMeshesRoot === meshRoot && this.cachedFloorMeshes.length > 0) {
      return this.cachedFloorMeshes;
    }
    const list: THREE.Mesh[] = [];
    const visit = (node: THREE.Object3D) => {
      if (node.userData?.isHelper || node.userData?.isEquipment) return;
      if (node instanceof THREE.Mesh && node.geometry?.attributes?.position) {
        list.push(node);
      }
      for (let i = 0; i < node.children.length; i++) {
        visit(node.children[i]);
      }
    };
    visit(meshRoot);
    this.cachedFloorMeshesRoot = meshRoot;
    this.cachedFloorMeshes = list;
    return list;
  }

  /**
   * Measures the exact lowest world Y and horizontal center of the character's actual rendered
   * mesh surface (using SkinnedMesh.getVertexPosition for rigged GLBs and real vertex extrema
   * for rigid/robot parts) — never inflated collider bounding-box corners.
   */
  private computeLowestCharacterMeshInfo(meshRoot: THREE.Object3D): {
    minY: number;
    centerX: number;
    centerZ: number;
  } {
    const meshes = this.getCharacterFloorMeshes(meshRoot);
    let totalVerts = 0;
    for (let m = 0; m < meshes.length; m++) {
      if (!meshes[m].visible) continue;
      totalVerts += meshes[m].geometry.attributes.position.count;
    }
    const stride = Math.max(1, Math.floor(totalVerts / 1400));

    let minY = Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let m = 0; m < meshes.length; m++) {
      const mesh = meshes[m];
      if (!mesh.visible) continue;
      const posAttr = mesh.geometry.attributes.position;
      const count = posAttr.count;
      if (count === 0) continue;

      const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
      const skinned = mesh as THREE.SkinnedMesh;
      if (isSkinned && skinned.skeleton) {
        // Ensure skinned mesh boneMatrices match the exact current-frame rig transforms (zero 1-frame lag!)
        skinned.skeleton.update();
      }
      const mat = mesh.matrixWorld;

      for (let i = 0; i < count; i += stride) {
        if (isSkinned) {
          skinned.getVertexPosition(i, _vec3);
        } else {
          _vec3.fromBufferAttribute(posAttr, i);
        }
        _vec3.applyMatrix4(mat);
        if (_vec3.y < minY) minY = _vec3.y;
        if (_vec3.x < minX) minX = _vec3.x;
        if (_vec3.x > maxX) maxX = _vec3.x;
        if (_vec3.z < minZ) minZ = _vec3.z;
        if (_vec3.z > maxZ) maxZ = _vec3.z;
      }

      // Always include final vertex so small primitives are never missed
      const last = count - 1;
      if (last % stride !== 0) {
        if (isSkinned) {
          skinned.getVertexPosition(last, _vec3);
        } else {
          _vec3.fromBufferAttribute(posAttr, last);
        }
        _vec3.applyMatrix4(mat);
        if (_vec3.y < minY) minY = _vec3.y;
        if (_vec3.x < minX) minX = _vec3.x;
        if (_vec3.x > maxX) maxX = _vec3.x;
        if (_vec3.z < minZ) minZ = _vec3.z;
        if (_vec3.z > maxZ) maxZ = _vec3.z;
      }
    }

    if (!Number.isFinite(minY)) {
      return { minY: 0, centerX: 0, centerZ: 0 };
    }
    return {
      minY,
      centerX: (minX + maxX) * 0.5,
      centerZ: (minZ + maxZ) * 0.5,
    };
  }

  private updateContactShadowForCharacter(centerX: number, centerZ: number, clearanceY: number) {
    this.contactShadow.position.set(centerX, 0.001, centerZ);
    const scale = 1.0 + THREE.MathUtils.clamp(clearanceY * 0.45, 0, 0.55);
    this.contactShadow.scale.setScalar(scale);
    const mat = this.contactShadow.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.72 * THREE.MathUtils.clamp(1 - clearanceY * 0.55, 0.22, 1);
  }

  private snapCharacterTargetToFloor(
    targetObj: THREE.Object3D,
    meshRoot: THREE.Object3D,
    allowAirborne: boolean
  ) {
    meshRoot.updateMatrixWorld(true);
    const info = this.computeLowestCharacterMeshInfo(meshRoot);
    if (!this.config.snapToFloor) {
      this.updateContactShadowForCharacter(info.centerX, info.centerZ, Math.max(0, info.minY));
      return;
    }

    if (!allowAirborne) {
      if (Math.abs(info.minY) > 0.0002) {
        targetObj.position.y -= info.minY;
        meshRoot.updateMatrixWorld(true);
      }
      this.updateContactShadowForCharacter(info.centerX, info.centerZ, 0);
    } else {
      if (info.minY < 0) {
        targetObj.position.y -= info.minY;
        meshRoot.updateMatrixWorld(true);
        this.updateContactShadowForCharacter(info.centerX, info.centerZ, 0);
      } else {
        this.updateContactShadowForCharacter(info.centerX, info.centerZ, info.minY);
      }
    }
  }

  private groundRagdollTargetY(
    targetObj: THREE.Object3D,
    meshRoot: THREE.Object3D,
    dt: number
  ) {
    meshRoot.updateMatrixWorld(true);
    const info = this.computeLowestCharacterMeshInfo(meshRoot);
    const stepDt = Math.max(dt, 0.016);
    const pelvisY = this.ragdollWorld.parts.get('pelvis')?.body.position.y ?? 0.5;
    // Engage flush floor snap once character has actually landed/descended (never glue heels during initial fall!)
    const landed = (this.ragdollElapsed > 0.25 && this.ragdollWorld.hasFloorContact()) || pelvisY < 0.52;

    if (landed && info.minY <= 0.16) {
      this.ragdollFloorSnapWeight = Math.min(1, this.ragdollFloorSnapWeight + stepDt * 10);
    } else if (!landed || info.minY > 0.28) {
      this.ragdollFloorSnapWeight = Math.max(0, this.ragdollFloorSnapWeight - stepDt * 8);
    }

    if (info.minY < 0) {
      // Never allow any vertex of the character mesh to clip below y = 0
      targetObj.position.y -= info.minY;
      meshRoot.updateMatrixWorld(true);
      this.updateContactShadowForCharacter(info.centerX, info.centerZ, 0);
    } else if (this.config.snapToFloor && info.minY > 0.0003 && this.ragdollFloorSnapWeight > 0.001) {
      // Pull actual mesh surface cleanly flush onto y = 0 as ragdoll settles on the floor
      targetObj.position.y -= info.minY * this.ragdollFloorSnapWeight;
      meshRoot.updateMatrixWorld(true);
      this.updateContactShadowForCharacter(
        info.centerX,
        info.centerZ,
        info.minY * (1 - this.ragdollFloorSnapWeight)
      );
    } else {
      this.updateContactShadowForCharacter(info.centerX, info.centerZ, Math.max(0, info.minY));
    }
  }

  private isActiveCustomClipAirborne(): boolean {
    const idx = this.telemetry.activeCharacterAnimIndex;
    const name = this.telemetry.characterAnimNames[idx] ?? '';
    return /jump|leap|fly|hover|air/i.test(name);
  }

  private updateCharacterFactory(dt: number) {
    if (this.config.ragdollActive) {
      if (dt > 0) {
        this.ragdollElapsed += dt;
        this.ragdollWorld.step(dt, this.config.ragdollGravity, this.config.ragdollDamping);
      }

      if (this.customCharacterRoot) {
        const pelvisPart = this.ragdollWorld.parts.get('pelvis')!;
        const hasSkeleton =
          Boolean(this.customCharBones.pelvis) && Object.keys(this.customCharBones).length >= 3;

        if (hasSkeleton) {
          // 1. Keep unmapped intermediate bones (Spine, Neck, Clavicles, Hands, Feet) smoothly relaxed to bind pose
          //    and reset pelvis local translation (customCharacterRoot handles world translation) so rig & mesh stay 1:1!
          this.customCharacterRoot.quaternion.identity();
          const mappedBoneSet = new Set(Object.values(this.customCharBones));
          const relaxAlpha = Math.min(1, Math.max(dt, 0.016) * 9);
          for (const bone of this.customAllBones) {
            if (!mappedBoneSet.has(bone)) {
              const rq = this.customAllBonesRestLocalQuat.get(bone);
              const rp = this.customAllBonesRestLocalPos.get(bone);
              if (rq) bone.quaternion.slerp(rq, relaxAlpha);
              if (rp) bone.position.lerp(rp, relaxAlpha);
            }
          }
          const pelvisBoneRef = this.customCharBones.pelvis;
          const pelvisRestPos = this.customCharRestLocalPos.get('pelvis');
          if (pelvisBoneRef && pelvisRestPos) {
            pelvisBoneRef.position.copy(pelvisRestPos);
          }

          this.customCharacterRoot.updateMatrixWorld(true);

          const syncCustomBone = (slot: string) => {
            const bone = this.customCharBones[slot];
            const part = this.ragdollWorld.parts.get(slot);
            const restWorld = this.customCharRestWorldQuat.get(slot);
            if (!bone || !part || !restWorld || !bone.parent) return;
            bone.parent.updateMatrixWorld(true);
            bone.parent.getWorldQuaternion(_quat1).invert();
            _quat2.set(
              part.body.quaternion.x,
              part.body.quaternion.y,
              part.body.quaternion.z,
              part.body.quaternion.w
            );
            bone.quaternion.copy(_quat1).multiply(_quat2).multiply(restWorld);
          };

          syncCustomBone('pelvis');
          syncCustomBone('chest');
          syncCustomBone('head');
          syncCustomBone('l_upper_arm');
          syncCustomBone('l_forearm');
          syncCustomBone('r_upper_arm');
          syncCustomBone('r_forearm');
          syncCustomBone('l_thigh');
          syncCustomBone('l_shin');
          syncCustomBone('r_thigh');
          syncCustomBone('r_shin');

          // 2. Translate root so the rotated pelvis mesh center sits EXACTLY on pelvisPart.body.position!
          this.customCharacterRoot.updateMatrixWorld(true);
          const pelvisBone = this.customCharBones.pelvis;
          const pelvisVol = this.customFittedVolumes.get('pelvis');
          if (pelvisBone && pelvisVol) {
            _vec1.copy(pelvisVol.localCenter).applyMatrix4(pelvisBone.matrixWorld);
          } else if (pelvisBone) {
            pelvisBone.getWorldPosition(_vec1);
          } else {
            _vec1.copy(this.customCharPelvisRestWorldPos).add(this.customCharacterRoot.position);
          }

          this.customCharacterRoot.position.x += pelvisPart.body.position.x - _vec1.x;
          this.customCharacterRoot.position.y += pelvisPart.body.position.y - _vec1.y;
          this.customCharacterRoot.position.z += pelvisPart.body.position.z - _vec1.z;

          // 3. Exact mesh-surface floor snap so the real skinned mesh hits & rests flush on y = 0 in lockstep with rig!
          this.groundRagdollTargetY(this.customCharacterRoot, this.customCharacterRoot, dt);
          this.customCharacterRoot.traverse((obj) => {
            if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
              (obj as THREE.SkinnedMesh).skeleton?.update();
            }
          });
        } else {
          // Unrigged / static character GLB: pivot cleanly around actual center of mass (pelvisPart.restPos)
          _quat2.set(
            pelvisPart.body.quaternion.x,
            pelvisPart.body.quaternion.y,
            pelvisPart.body.quaternion.z,
            pelvisPart.body.quaternion.w
          );
          _vec1.copy(pelvisPart.restPos).applyQuaternion(_quat2);
          this.customCharacterRoot.quaternion.copy(_quat2);
          this.customCharacterRoot.position.set(
            pelvisPart.body.position.x - _vec1.x,
            pelvisPart.body.position.y - _vec1.y,
            pelvisPart.body.position.z - _vec1.z
          );
          this.groundRagdollTargetY(this.customCharacterRoot, this.customCharacterRoot, dt);
        }
      } else {
        // Built-in AssetBench-Robot 6-DOF ragdoll sync (mesh hits floor cleanly, zero floating!)
        const b = this.vanguard.bones;
        const pelvisPart = this.ragdollWorld.parts.get('pelvis')!;
        b.pelvis.quaternion.set(
          pelvisPart.body.quaternion.x,
          pelvisPart.body.quaternion.y,
          pelvisPart.body.quaternion.z,
          pelvisPart.body.quaternion.w
        );

        const syncBoneQuat = (boneId: string, bodyId: string) => {
          const bone = b[boneId];
          const part = this.ragdollWorld.parts.get(bodyId);
          if (!bone || !part || !bone.parent) return;
          bone.parent.updateMatrixWorld(true);
          bone.parent.getWorldQuaternion(_quat1).invert();
          _quat2.set(
            part.body.quaternion.x,
            part.body.quaternion.y,
            part.body.quaternion.z,
            part.body.quaternion.w
          );
          bone.quaternion.copy(_quat1).multiply(_quat2);
        };

        const chestPart = this.ragdollWorld.parts.get('chest');
        if (chestPart) {
          b.pelvis.updateMatrixWorld(true);
          b.pelvis.getWorldQuaternion(_quat1).invert();
          _quat2.set(
            chestPart.body.quaternion.x,
            chestPart.body.quaternion.y,
            chestPart.body.quaternion.z,
            chestPart.body.quaternion.w
          );
          _quat1.multiply(_quat2);
          b.spine.quaternion.identity().slerp(_quat1, 0.45);
        } else {
          b.spine.quaternion.identity();
        }
        syncBoneQuat('chest', 'chest');
        syncBoneQuat('head', 'head');
        syncBoneQuat('l_upper_arm', 'l_upper_arm');
        syncBoneQuat('l_forearm', 'l_forearm');
        syncBoneQuat('r_upper_arm', 'r_upper_arm');
        syncBoneQuat('r_forearm', 'r_forearm');
        syncBoneQuat('l_thigh', 'l_thigh');
        syncBoneQuat('l_shin', 'l_shin');
        syncBoneQuat('r_thigh', 'r_thigh');
        syncBoneQuat('r_shin', 'r_shin');

        // Align pelvis mesh center directly onto cannon-es pelvis body position
        this.vanguard.root.updateMatrixWorld(true);
        const pelvisVol = this.builtInFittedVolumes.get('pelvis');
        if (pelvisVol) {
          _vec1.copy(pelvisVol.localCenter).applyMatrix4(b.pelvis.matrixWorld);
        } else {
          b.pelvis.getWorldPosition(_vec1);
        }
        b.pelvis.position.x += pelvisPart.body.position.x - _vec1.x;
        b.pelvis.position.y += pelvisPart.body.position.y - _vec1.y;
        b.pelvis.position.z += pelvisPart.body.position.z - _vec1.z;

        // Enforce exact mesh-surface floor contact across the real robot mesh so boots/armor rest flush on y = 0!
        this.groundRagdollTargetY(b.pelvis, this.vanguard.root, dt);
        this.syncVanguardSkeletonVisuals();
      }

      // Keep detached debug boxes hidden so the character NEVER gains detached floating boxes on hit
      this.ragdollDebugGroup.visible = false;
    } else if (this.customCharacterRoot) {
      this.customCharacterRoot.position.set(0, 0, 0);
      this.customCharacterRoot.quaternion.identity();
      if (this.customCharMixer) {
        this.customCharMixer.update(dt);
      }
      // Snap actual skinned/static character feet flush onto y = 0!
      this.snapCharacterTargetToFloor(
        this.customCharacterRoot,
        this.customCharacterRoot,
        this.isActiveCustomClipAirborne()
      );
      // On ANY death animation clip, seamlessly hand full limb control over to gravity ragdoll!
      if (this.pendingDeathRagdollHandoff && this.customCharAction) {
        const clip = this.customCharAction.getClip();
        const handoffTime = Math.min(
          Math.max(0.22, clip.duration * 0.52),
          Math.max(0.22, clip.duration - 0.12)
        );
        if (this.customCharAction.time >= handoffTime) {
          this.pendingDeathRagdollHandoff = false;
          this.autoDeathRagdollActive = true;
          this.config.ragdollActive = true;
          this.ragdollFloorSnapWeight = 0;
          this.ragdollElapsed = 0;
          this.captureLivePoseForRagdoll();
          this.ragdollWorld.triggerLimpCollapse();
          this.updateBoneSelectionVisuals();
        }
      }
    } else {
      const t = this.animTime;
      const b = this.vanguard.bones;
      this.resetCharacterPose();
      let isAirborneJump = false;

      if (this.config.characterAnim === 'walk') {
        const freq = 4.2;
        b.pelvis.position.set(0, 0.95 + Math.abs(Math.sin(t * freq)) * 0.04, 0);
        b.pelvis.rotation.y = Math.sin(t * freq) * 0.1;
        b.chest.rotation.y = -Math.sin(t * freq) * 0.14;
        b.l_thigh.rotation.x = Math.sin(t * freq) * 0.45;
        b.l_shin.rotation.x = Math.max(0, -Math.cos(t * freq)) * 0.52;
        b.r_thigh.rotation.x = -Math.sin(t * freq) * 0.45;
        b.r_shin.rotation.x = Math.max(0, Math.cos(t * freq)) * 0.52;
        b.l_upper_arm.rotation.x = -Math.sin(t * freq) * 0.42;
        b.r_upper_arm.rotation.x = Math.sin(t * freq) * 0.42;
      } else if (this.config.characterAnim === 'run') {
        const freq = 7.4;
        b.pelvis.position.set(0, 0.93 + Math.abs(Math.sin(t * freq)) * 0.085, 0);
        b.pelvis.rotation.y = Math.sin(t * freq) * 0.16;
        b.spine.rotation.x = 0.2;
        b.chest.rotation.y = -Math.sin(t * freq) * 0.24;
        b.l_thigh.rotation.x = Math.sin(t * freq) * 0.78;
        b.l_shin.rotation.x = Math.max(0, -Math.cos(t * freq)) * 0.95;
        b.r_thigh.rotation.x = -Math.sin(t * freq) * 0.78;
        b.r_shin.rotation.x = Math.max(0, Math.cos(t * freq)) * 0.95;
        b.l_upper_arm.rotation.x = -Math.sin(t * freq) * 0.72;
        b.l_forearm.rotation.x = -0.85;
        b.r_upper_arm.rotation.x = Math.sin(t * freq) * 0.72;
        b.r_forearm.rotation.x = -0.85;
      } else if (this.config.characterAnim === 'jump') {
        const cycle = (t * 1.45) % 1;
        const jumpY = cycle < 0.65 ? Math.sin((cycle / 0.65) * Math.PI) * 0.58 : 0;
        const crouch = cycle >= 0.65 ? Math.sin(((cycle - 0.65) / 0.35) * Math.PI) * 0.18 : 0;
        isAirborneJump = jumpY > 0.015;
        b.pelvis.position.y = 0.96 + jumpY - crouch;
        b.l_thigh.rotation.x = -crouch * 1.9 - (jumpY > 0.1 ? 0.35 : 0);
        b.r_thigh.rotation.x = -crouch * 1.9 - (jumpY > 0.1 ? 0.35 : 0);
        b.l_shin.rotation.x = crouch * 3.4 + (jumpY > 0.1 ? 0.65 : 0);
        b.r_shin.rotation.x = crouch * 3.4 + (jumpY > 0.1 ? 0.65 : 0);
        b.l_upper_arm.rotation.set(-0.6 - jumpY * 1.4, 0, -0.35);
        b.r_upper_arm.rotation.set(-0.6 - jumpY * 1.4, 0, 0.35);
      } else if (this.config.characterAnim === 'melee') {
        const swing = Math.sin(t * 3.4);
        b.spine.rotation.y = swing * 0.45;
        b.chest.rotation.y = swing * 0.35;
        b.r_upper_arm.rotation.set(-1.15 + swing * 1.15, 0.2, 0.55);
        b.r_forearm.rotation.set(-0.55, 0, 0);
        b.l_upper_arm.rotation.set(-0.55, 0.3, -0.25);
        b.l_forearm.rotation.set(-0.8, 0.3, 0);
      } else if (this.config.characterAnim === 'victory') {
        const cheer = Math.sin(t * 4.5);
        b.pelvis.position.y = 0.96 + Math.abs(cheer) * 0.05;
        b.head.rotation.x = -0.12;
        b.l_upper_arm.rotation.set(-2.45 + cheer * 0.18, 0, -0.35);
        b.r_upper_arm.rotation.set(-2.45 - cheer * 0.18, 0, 0.35);
      } else {
        b.pelvis.position.set(0, 0.96 + Math.sin(t * 2.1) * 0.008, 0);
        b.chest.rotation.x = Math.sin(t * 2.1) * 0.028;
        b.head.rotation.y = Math.sin(t * 0.9) * 0.12;
        b.l_upper_arm.rotation.set(0, 0, -0.14 - Math.sin(t * 2.1) * 0.025);
        b.r_upper_arm.rotation.set(0, 0, 0.14 + Math.sin(t * 2.1) * 0.025);
      }
      // Keep boots snapped dead-flush to y = 0 unless intentionally airborne in jump arc!
      this.snapCharacterTargetToFloor(b.pelvis, this.vanguard.root, isAirborneJump);
      this.syncVanguardSkeletonVisuals();
    }
  }

  private updateEquipmentAnimator(dt: number, forceAdvance = false) {
    if (this.config.simPlaying || forceAdvance) {
      this.animTime += dt;
    }
    const t = this.animTime;
    let shieldBlocking = this.config.combatAnim === 'shield-bash' || this.config.combatAnim === 'guard';

    if (this.customCharacterRoot) {
      this.customCharacterRoot.position.y = 0;
      if (this.customCharMixer) {
        this.customCharMixer.update(dt);
      } else {
        // Swing fallback for static imported GLB so weapon collision can still be tested
        const swing = Math.sin(t * 2.4);
        this.customCharacterRoot.rotation.y = swing * 0.35;
        if (this.customRightHandSocket) {
          this.customRightHandSocket.rotation.x = -0.9 + swing * 1.15;
        }
      }
      this.snapCharacterTargetToFloor(
        this.customCharacterRoot,
        this.customCharacterRoot,
        this.isActiveCustomClipAirborne()
      );
    } else {
      const b = this.vanguard.bones;
      this.resetCharacterPose();

      if (this.config.combatAnim === 'idle') {
        b.pelvis.position.y = 0.96 + Math.sin(t * 2.1) * 0.01;
        b.r_upper_arm.rotation.set(-0.35, 0, 0.18);
        b.r_forearm.rotation.set(-0.6, 0, 0);
        b.l_upper_arm.rotation.set(-0.4, 0.25, -0.2);
        b.l_forearm.rotation.set(-0.75, 0.35, 0);
      } else if (this.config.combatAnim === 'overhead') {
        const phase = (t * 2.3) % (Math.PI * 2);
        const chop = Math.sin(phase);
        b.pelvis.position.y = 0.95 - Math.max(0, chop) * 0.05;
        b.spine.rotation.x = chop * 0.18;
        b.chest.rotation.y = -0.3 + chop * 0.45;
        b.r_upper_arm.rotation.set(-1.35 + chop * 1.45, -0.12, 0.2);
        b.r_forearm.rotation.set(-0.65 + Math.max(0, chop) * 0.5, 0, 0);
        b.l_upper_arm.rotation.set(-0.55, 0.3, -0.25);
        b.l_forearm.rotation.set(-0.9, 0.45, 0);
      } else if (this.config.combatAnim === 'cleave') {
        const swing = Math.sin(t * 2.6);
        b.spine.rotation.y = swing * 0.55;
        b.chest.rotation.y = swing * 0.35;
        b.r_upper_arm.rotation.set(-1.1, swing * 0.95, 0.72);
        b.r_forearm.rotation.set(-0.4, 0, 0);
        b.l_upper_arm.rotation.set(-0.5, 0.4, -0.3);
        b.l_forearm.rotation.set(-0.95, 0.5, 0);
      } else if (this.config.combatAnim === 'shield-bash') {
        const surge = Math.sin(t * 3.0);
        shieldBlocking = true;
        b.pelvis.position.z = Math.max(0, surge) * 0.38;
        b.spine.rotation.y = 0.32 - surge * 0.45;
        b.l_upper_arm.rotation.set(-1.15 - surge * 0.35, 0.45, -0.15);
        b.l_forearm.rotation.set(-0.85, 0.75, 0);
        b.r_upper_arm.rotation.set(-0.4, -0.3, 0.35);
        b.r_forearm.rotation.set(-0.9, 0, 0);
      } else {
        shieldBlocking = true;
        const breathe = Math.sin(t * 2.2);
        b.spine.rotation.y = 0.25;
        b.l_upper_arm.rotation.set(-0.85 + breathe * 0.05, 0.52, -0.12);
        b.l_forearm.rotation.set(-1.1, 0.85, 0);
        b.r_upper_arm.rotation.set(-0.75, -0.22, 0.32);
        b.r_forearm.rotation.set(-0.95 + breathe * 0.04, 0, 0);
      }
      this.snapCharacterTargetToFloor(b.pelvis, this.vanguard.root, false);
    }

    // Apply Movement Behaviour (Static / Sway / Bounce) on equipment
    if (this.weaponAsm) {
      const amp = this.config.equipmentStrength * 0.25;
      if (this.config.equipmentBehaviour === 'sway') {
        this.weaponAsm.group.rotation.set(0, Math.sin(t * 5.2) * amp, Math.cos(t * 3.8) * amp * 0.6);
      } else if (this.config.equipmentBehaviour === 'bounce') {
        this.weaponAsm.group.rotation.set(Math.abs(Math.sin(t * 6.4)) * amp, 0, 0);
      } else {
        this.weaponAsm.group.rotation.set(0, 0, 0);
      }
    }

    if (this.customCharacterRoot) {
      this.customCharacterRoot.updateMatrixWorld(true);
    } else {
      this.vanguard.root.updateMatrixWorld(true);
    }
    this.trainingDummy.root.updateMatrixWorld(true);

    if (this.weaponAsm && this.shieldAsm) {
      const wStart = _vec1.copy(this.weaponAsm.capsuleLocalStart).applyMatrix4(this.weaponAsm.group.matrixWorld);
      const wEnd = _vec2.copy(this.weaponAsm.capsuleLocalEnd).applyMatrix4(this.weaponAsm.group.matrixWorld);

      const tipSpeed = dt > 1e-4 ? wEnd.distanceTo(this.prevWeaponTip) / dt : 0;
      this.prevWeaponTip.copy(wEnd);

      this.sweepHistory.unshift({ base: wStart.clone(), tip: wEnd.clone() });
      if (this.sweepHistory.length > 16) this.sweepHistory.pop();

      const posAttr = this.sweepRibbonMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 16; i++) {
        const sample = this.sweepHistory[Math.min(i, this.sweepHistory.length - 1)];
        posAttr.setXYZ(i * 2, sample.base.x, sample.base.y, sample.base.z);
        posAttr.setXYZ(i * 2 + 1, sample.tip.x, sample.tip.y, sample.tip.z);
      }
      posAttr.needsUpdate = true;

      const dummyBase = _vec3.set(0, 0.72, 0).applyMatrix4(this.trainingDummy.pivot.matrixWorld);
      const dummyTop = _vec4.set(0, 1.65, 0).applyMatrix4(this.trainingDummy.pivot.matrixWorld);

      const hitRes: CapsuleHitResult = {
        hit: false,
        point: new THREE.Vector3(),
        normal: new THREE.Vector3(),
        penetration: 0,
      };

      let collided = testCapsuleVsCapsule(
        wStart,
        wEnd,
        this.weaponAsm.capsuleRadius * this.config.equipmentScale,
        dummyBase,
        dummyTop,
        0.24,
        hitRes
      );

      if (!collided && this.config.combatAnim === 'shield-bash') {
        const sStart = _vec1.copy(this.shieldAsm.capsuleLocalStart).applyMatrix4(this.shieldAsm.group.matrixWorld);
        const sEnd = _vec2.copy(this.shieldAsm.capsuleLocalEnd).applyMatrix4(this.shieldAsm.group.matrixWorld);
        collided = testCapsuleVsCapsule(
          sStart,
          sEnd,
          this.shieldAsm.capsuleRadius * this.config.equipmentScale,
          dummyBase,
          dummyTop,
          0.25,
          hitRes
        );
      }

      if (collided) {
        this.impactMarkerGroup.visible = true;
        this.impactMarkerGroup.position.copy(hitRes.point);
        this.impactNormalArrow.setDirection(hitRes.normal.clone().normalize());

        const impulse = Math.min(54, Math.max(4.5, tipSpeed * 3.4));
        if (!this.wasCollidingLastFrame) {
          this.weaponHitCount++;
          this.weaponPeakImpulse = Math.max(this.weaponPeakImpulse, impulse);
          this.dummyRecoilVel += Math.min(8.5, impulse * 0.28);
        }

        (this.weaponAsm.colliderMesh.material as THREE.MeshBasicMaterial).color.setHex(0xf43f5e);
        this.telemetry.weaponCollision = {
          isColliding: true,
          shieldBlocking,
          activeZone: hitRes.point.y > 1.46 ? 'Head (2.0×)' : 'Torso (1.0×)',
          tipSpeedMs: Math.round(tipSpeed * 10) / 10,
          peakImpulseNs: Math.round(this.weaponPeakImpulse * 10) / 10,
          penetrationMm: Math.round(hitRes.penetration * 1000),
          hitCount: this.weaponHitCount,
        };
      } else {
        this.impactMarkerGroup.visible = false;
        (this.weaponAsm.colliderMesh.material as THREE.MeshBasicMaterial).color.setHex(0xf59e0b);
        this.telemetry.weaponCollision = {
          isColliding: false,
          shieldBlocking,
          activeZone: shieldBlocking ? 'Guard Arc' : 'Clear',
          tipSpeedMs: Math.round(tipSpeed * 10) / 10,
          peakImpulseNs: Math.round(this.weaponPeakImpulse * 10) / 10,
          penetrationMm: 0,
          hitCount: this.weaponHitCount,
        };
      }
      this.wasCollidingLastFrame = collided;
    }

    const acc = -48 * this.dummyRecoilAngle - 6.5 * this.dummyRecoilVel;
    this.dummyRecoilVel += acc * dt;
    this.dummyRecoilAngle += this.dummyRecoilVel * dt;
    this.trainingDummy.pivot.setRotationFromAxisAngle(this.dummyRecoilAxis, -this.dummyRecoilAngle);
  }

  private stepSecondary(dt: number) {
    this.updateAnimationOptimiser(dt);
    if (!this.strapMode || !this.straps) return;
    this.straps.step(dt);
    this.telemetry.springBake = this.straps.telemetry;
  }

  private updateAnimationOptimiser(dt: number) {
    this.animTime += dt;
    const t = this.animTime;
    const windForce = new THREE.Vector3(0, 0, -this.config.springWind * 6.5);

    let bodySpheres: { center: THREE.Vector3; radius: number }[];
    let capeAnchor: THREE.Object3D;
    let plumeAnchor: THREE.Object3D;
    let tasselAnchor: THREE.Object3D;

    if (this.customCharacterRoot) {
      if (this.customCharMixer) {
        this.customCharMixer.update(dt);
      }
      let isCustomJump = this.isActiveCustomClipAirborne();
      if (this.config.secondaryAnim === 'run') {
        windForce.z -= 7.5;
        if (!this.customCharMixer) {
          this.customCharacterRoot.position.y = Math.abs(Math.sin(t * 6.8)) * 0.08;
        }
      } else if (this.config.secondaryAnim === 'turn') {
        this.customCharacterRoot.position.y = 0;
        this.customCharacterRoot.rotation.y = Math.sin(t * 2.2) * 1.45;
      } else if (this.config.secondaryAnim === 'jump') {
        const cycle = (t * 1.55) % 1;
        const jumpY = cycle < 0.65 ? Math.sin((cycle / 0.65) * Math.PI) * 0.68 : 0;
        isCustomJump = jumpY > 0.015;
        this.customCharacterRoot.position.y = jumpY;
        this.customCharacterRoot.rotation.y = 0;
      } else {
        const gust = Math.sin(t * 2.8) * 0.5 + 0.5;
        windForce.set(
          Math.sin(t * 1.7) * (this.config.springWind * 4.5 + 3.0),
          Math.sin(t * 3.4) * 1.5,
          -(this.config.springWind * 9.5 + gust * 11.0)
        );
        this.customCharacterRoot.position.y = 0;
        this.customCharacterRoot.rotation.y = 0;
      }
      this.snapCharacterTargetToFloor(this.customCharacterRoot, this.customCharacterRoot, isCustomJump);

      const chestPos = this.customCharBones.chest
        ? this.customCharBones.chest.getWorldPosition(new THREE.Vector3())
        : new THREE.Vector3(0, 1.35 + this.customCharacterRoot.position.y, 0);
      const pelvisPos = this.customCharBones.pelvis
        ? this.customCharBones.pelvis.getWorldPosition(new THREE.Vector3())
        : new THREE.Vector3(0, 0.96 + this.customCharacterRoot.position.y, 0);
      const lThighPos = this.customCharBones.l_thigh
        ? this.customCharBones.l_thigh.getWorldPosition(new THREE.Vector3())
        : new THREE.Vector3(-0.14, 0.72 + this.customCharacterRoot.position.y, 0);
      const rThighPos = this.customCharBones.r_thigh
        ? this.customCharBones.r_thigh.getWorldPosition(new THREE.Vector3())
        : new THREE.Vector3(0.14, 0.72 + this.customCharacterRoot.position.y, 0);

      bodySpheres = [
        { center: chestPos, radius: 0.23 },
        { center: pelvisPos, radius: 0.2 },
        { center: lThighPos, radius: 0.13 },
        { center: rThighPos, radius: 0.13 },
      ];
      capeAnchor = this.customCapeAnchor ?? this.vanguard.capeAnchor;
      plumeAnchor = this.customPlumeAnchor ?? this.vanguard.plumeAnchor;
      tasselAnchor = this.customTasselAnchor ?? this.vanguard.tasselAnchor;
    } else {
      const b = this.vanguard.bones;
      this.resetCharacterPose();
      let isAirborneJump = false;

      if (this.config.secondaryAnim === 'run') {
        const freq = 6.8;
        b.pelvis.position.set(0, 0.94 + Math.abs(Math.sin(t * freq)) * 0.08, 0);
        b.pelvis.rotation.y = Math.sin(t * freq) * 0.16;
        b.spine.rotation.x = 0.18;
        b.chest.rotation.y = -Math.sin(t * freq) * 0.24;
        b.l_thigh.rotation.x = Math.sin(t * freq) * 0.72;
        b.l_shin.rotation.x = Math.max(0, -Math.cos(t * freq)) * 0.9;
        b.r_thigh.rotation.x = -Math.sin(t * freq) * 0.72;
        b.r_shin.rotation.x = Math.max(0, Math.cos(t * freq)) * 0.9;
        b.l_upper_arm.rotation.x = -Math.sin(t * freq) * 0.65;
        b.r_upper_arm.rotation.x = Math.sin(t * freq) * 0.65;
        windForce.z -= 7.5;
      } else if (this.config.secondaryAnim === 'turn') {
        b.pelvis.rotation.y = Math.sin(t * 2.2) * 1.45;
        b.chest.rotation.y = Math.sin(t * 2.2 - 0.3) * 0.35;
        b.head.rotation.y = Math.sin(t * 2.2) * 0.25;
      } else if (this.config.secondaryAnim === 'jump') {
        const cycle = (t * 1.55) % 1;
        const jumpY = cycle < 0.65 ? Math.sin((cycle / 0.65) * Math.PI) * 0.68 : 0;
        const crouch = cycle >= 0.65 ? Math.sin(((cycle - 0.65) / 0.35) * Math.PI) * 0.22 : 0;
        isAirborneJump = jumpY > 0.015;
        b.pelvis.position.y = 0.96 + jumpY - crouch;
        b.l_thigh.rotation.x = -crouch * 2.1;
        b.r_thigh.rotation.x = -crouch * 2.1;
        b.l_shin.rotation.x = crouch * 3.8;
        b.r_shin.rotation.x = crouch * 3.8;
      } else {
        const gust = Math.sin(t * 2.8) * 0.5 + 0.5;
        windForce.set(
          Math.sin(t * 1.7) * (this.config.springWind * 4.5 + 3.0),
          Math.sin(t * 3.4) * 1.5,
          -(this.config.springWind * 9.5 + gust * 11.0)
        );
        b.chest.rotation.x = 0.08 + gust * 0.06;
      }

      this.snapCharacterTargetToFloor(b.pelvis, this.vanguard.root, isAirborneJump);

      bodySpheres = [
        { center: new THREE.Vector3(0, 0.05, 0).applyMatrix4(b.chest.matrixWorld), radius: 0.23 },
        { center: new THREE.Vector3(0, 0, 0).applyMatrix4(b.pelvis.matrixWorld), radius: 0.2 },
        { center: new THREE.Vector3(0, -0.22, 0).applyMatrix4(b.l_thigh.matrixWorld), radius: 0.13 },
        { center: new THREE.Vector3(0, -0.22, 0).applyMatrix4(b.r_thigh.matrixWorld), radius: 0.13 },
      ];
      capeAnchor = this.vanguard.capeAnchor;
      plumeAnchor = this.vanguard.plumeAnchor;
      tasselAnchor = this.vanguard.tasselAnchor;
    }

    this.springBodySpheresGroup.visible = this.config.showSpringRig && this.config.springBodyCollision;
    bodySpheres.forEach((s, idx) => {
      const m = this.springBodySpheresGroup.children[idx];
      if (m) {
        m.position.copy(s.center);
        m.scale.setScalar(s.radius);
      }
    });

    const stepChain = (chain: SpringBoneChain, anchor: THREE.Object3D, meshes: THREE.Mesh[]) => {
      anchor.getWorldPosition(_vec1);
      anchor.getWorldQuaternion(_quat1);
      chain.step(
        dt,
        _vec1,
        _quat1,
        this.config.springStiffness,
        this.config.springDamping,
        windForce,
        bodySpheres,
        this.config.springBodyCollision
      );
      for (let i = 0; i < meshes.length; i++) {
        this.alignSegmentMesh(meshes[i], chain.nodes[i].pos, chain.nodes[i + 1].pos);
      }
    };

    stepChain(this.capeChain, capeAnchor, this.vanguard.capeSegments);
    stepChain(this.plumeChain, plumeAnchor, this.vanguard.plumeSegments);
    stepChain(this.tasselChain, tasselAnchor, this.vanguard.tasselSegments);

    this.springDebugLines.visible = this.config.showSpringRig;
    if (this.config.showSpringRig) {
      const attr = this.springDebugLines.geometry.attributes.position as THREE.BufferAttribute;
      let segIdx = 0;
      const writeChain = (c: SpringBoneChain) => {
        for (let i = 0; i < c.nodes.length - 1; i++) {
          const a = c.nodes[i].pos;
          const bp = c.nodes[i + 1].pos;
          attr.setXYZ(segIdx * 2, a.x, a.y, a.z);
          attr.setXYZ(segIdx * 2 + 1, bp.x, bp.y, bp.z);
          segIdx++;
        }
      };
      writeChain(this.capeChain);
      writeChain(this.plumeChain);
      writeChain(this.tasselChain);
      attr.needsUpdate = true;
    }

    this.telemetry.springBake = {
      chainBones: 10,
      activeCollisions:
        this.capeChain.lastCollisionCount +
        this.plumeChain.lastCollisionCount +
        this.tasselChain.lastCollisionCount,
      maxTipVelocityMs:
        Math.round(
          Math.max(
            this.capeChain.maxTipVelocity,
            this.plumeChain.maxTipVelocity,
            this.tasselChain.maxTipVelocity
          ) * 10
        ) / 10,
      bakedFrames: this.lastBakedFrames,
      prunedKeyframes: this.lastPrunedKeys,
      compressionPct: this.lastCompressionPct,
    };
  }

  private syncArrangerContacts() {
    const contacts = this.arrangerWorld.contacts;
    for (let i = 0; i < this.contactArrowsPool.length; i++) {
      const arrow = this.contactArrowsPool[i];
      if (this.config.showContactNormals && i < contacts.length) {
        const c = contacts[i];
        arrow.visible = true;
        arrow.position.copy(c.point);
        arrow.setDirection(c.normal);
      } else {
        arrow.visible = false;
      }
    }
    this.telemetry.arranger = this.arrangerWorld.getMetrics();
  }

  private publishTelemetry() {
    this.onTelemetry({
      ...this.telemetry,
      animThumbnails: { ...this.telemetry.animThumbnails },
      weaponCollision: { ...this.telemetry.weaponCollision },
      optimiser: { ...this.telemetry.optimiser },
      arranger: { ...this.telemetry.arranger },
      springBake: { ...this.telemetry.springBake },
      retopo: { ...this.telemetry.retopo },
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const rawDt = Math.min(this.clock.getDelta(), 0.05);
    const simDt = this.config.simPlaying ? rawDt * this.config.simSpeed : 0;

    if (this.camGoalPos && this.camGoalTarget) {
      const lambda = 7.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, lambda, rawDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, lambda, rawDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, lambda, rawDt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, lambda, rawDt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, lambda, rawDt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, lambda, rawDt);

      if (
        this.camera.position.distanceToSquared(this.camGoalPos) < 0.0004 &&
        this.controls.target.distanceToSquared(this.camGoalTarget) < 0.0004
      ) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
    }

    this.controls.update();

    const tool = this.config.activeTool;
    if (simDt > 0) {
      if (tool === 'character-factory') {
        this.animTime += simDt;
        this.updateCharacterFactory(simDt);
      } else if (tool === 'equipment-animator') {
        this.updateEquipmentAnimator(simDt);
      } else if (tool === 'animation-optimiser') {
        this.stepSecondary(simDt);
      } else if (tool === 'asset-arranger') {
        this.arrangerWorld.step(simDt, this.config.showColliders, this.config.xrayColliders);
        this.syncArrangerContacts();
      }
    } else if (tool === 'asset-arranger') {
      // Keep collider wireframe visibility synced even when paused
      this.arrangerWorld.bodies.forEach((b) => {
        b.colliderWireframe.visible = this.config.showColliders;
      });
    }

    this.telemetryTimer += rawDt;
    if (this.telemetryTimer >= 0.1) {
      this.telemetryTimer = 0;
      this.publishTelemetry();
    }

    if (this.strapMode) this.straps?.frame(this.camera);
    this.draw();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.dispose();
    this.straps?.dispose();
    this.palette.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
