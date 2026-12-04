import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type {
  CameraPresetId,
  GridStyle,
  LightingPresetId,
  ViewportSettings,
} from '../types.ts';

export const LIGHTING_PRESETS: { id: LightingPresetId; label: string }[] = [
  { id: 'neutral-studio', label: 'Neutral Studio' },
  { id: 'dark-studio', label: 'Dark Studio' },
  { id: 'softbox', label: 'Softbox' },
  { id: 'three-point', label: 'Three-Point' },
  { id: 'dramatic-cinematic', label: 'Dramatic Cinematic' },
  { id: 'cyberpunk', label: 'Cyberpunk' },
  { id: 'warm-luxury', label: 'Warm Luxury' },
  { id: 'outdoor-daylight', label: 'Outdoor Daylight' },
];

export const CAMERA_PRESETS: { id: CameraPresetId; label: string }[] = [
  { id: 'product-hero', label: 'Product Hero' },
  { id: 'three-quarter', label: 'Three-Quarter' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'close-up', label: 'Close-Up' },
];

export interface ViewportPickResult {
  mesh: THREE.Mesh;
  faceIndex: number | undefined;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

export interface EnvironmentLightingState {
  ambientIntensity: number;
  lightAzimuthDeg: number;
  lightElevationDeg: number;
  keyIntensity: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class ViewportEngine {
  readonly container: HTMLElement;
  readonly isSoftwareGl: boolean;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;

  private lightsGroup = new THREE.Group();
  private modelGroup = new THREE.Group();
  private currentModelRoot: THREE.Object3D | null = null;
  private faceHighlightGroup = new THREE.Group();
  private hoverHighlightGroup = new THREE.Group();
  private creaseOverlayGroup = new THREE.Group();
  private slicePlaneGroup = new THREE.Group();
  private gridGroup = new THREE.Group();
  private currentGridStyle: GridStyle = 'studio';
  private groundMesh: THREE.Mesh;
  private contactShadowMesh: THREE.Mesh;
  private envTexture: THREE.Texture;
  private envLighting: EnvironmentLightingState = {
    ambientIntensity: 1.0,
    lightAzimuthDeg: 45,
    lightElevationDeg: 48,
    keyIntensity: 1.0,
  };

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private isBrushDragging = false;
  private brushModeEnabled = false;
  private hoverTrackingEnabled = false;
  private lastHoverTime = 0;

  // Optical Fisheye Precision Loupe
  private fisheyeEnabled = false;
  private fisheyeCanvas: HTMLCanvasElement;
  private fisheyeCtx: CanvasRenderingContext2D | null;
  private fisheyePointer: { x: number; y: number; inside: boolean } = { x: 0, y: 0, inside: false };
  private fisheyeLabel = '';
  private fisheyeLabelResolver?: (hit: ViewportPickResult | null) => string;

  private cameraTransition: {
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  } | null = null;
  private lastTickTime = performance.now();

  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private autoRotateEnabled = false;
  private autoRotateSpeed = 1.0;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  private onSurfaceClickCallback?: (hit: ViewportPickResult | null) => void;
  private onSurfaceHoverCallback?: (hit: ViewportPickResult | null) => void;
  private onBrushPaintCallback?: (hit: ViewportPickResult) => void;
  private onContextLostCallback?: (lost: boolean) => void;

  private readonly _dir = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialSettings: ViewportSettings,
    callbacks: {
      onSurfaceClick?: (hit: ViewportPickResult | null) => void;
      onSurfaceHover?: (hit: ViewportPickResult | null) => void;
      onBrushPaint?: (hit: ViewportPickResult) => void;
      onContextLost?: (lost: boolean) => void;
    } = {}
  ) {
    this.container = container;
    this.onSurfaceClickCallback = callbacks.onSurfaceClick;
    this.onSurfaceHoverCallback = callbacks.onSurfaceHover;
    this.onBrushPaintCallback = callbacks.onBrushPaint;
    this.onContextLostCallback = callbacks.onContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialSettings.backgroundColor);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 120);
    this.camera.position.set(2.8, 2.0, 3.6);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.outline = 'none';
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLostCallback?.(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.onContextLostCallback?.(false);
      this.requestRender();
    });

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
    }

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 1.05, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 18;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.cameraTransition = null;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    this.gridGroup.position.y = 0.002;
    this.scene.add(this.gridGroup);
    this.buildGridStyle(initialSettings.gridStyle || (initialSettings.showGrid ? 'studio' : 'none'));

    const groundGeo = new THREE.CircleGeometry(9, 64);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x161614,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.003;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    const contactGeo = new THREE.PlaneGeometry(3.2, 3.2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.contactShadowMesh = new THREE.Mesh(contactGeo, contactMat);
    this.contactShadowMesh.rotation.x = -Math.PI / 2;
    this.contactShadowMesh.position.y = 0.004;
    this.scene.add(this.contactShadowMesh);

    this.scene.add(this.lightsGroup);
    this.modelGroup.add(this.faceHighlightGroup);
    this.modelGroup.add(this.hoverHighlightGroup);
    this.modelGroup.add(this.creaseOverlayGroup);
    this.scene.add(this.slicePlaneGroup);
    this.scene.add(this.modelGroup);

    // Optical Fisheye Precision Loupe canvas (overlays viewport cleanly with zero pointer capture)
    this.fisheyeCanvas = document.createElement('canvas');
    this.fisheyeCanvas.width = 164;
    this.fisheyeCanvas.height = 164;
    this.fisheyeCanvas.style.position = 'absolute';
    this.fisheyeCanvas.style.width = '164px';
    this.fisheyeCanvas.style.height = '164px';
    this.fisheyeCanvas.style.pointerEvents = 'none';
    this.fisheyeCanvas.style.zIndex = '22';
    this.fisheyeCanvas.style.display = 'none';
    this.fisheyeCanvas.style.borderRadius = '9999px';
    this.fisheyeCanvas.style.boxShadow = '0 14px 36px rgba(0,0,0,0.68), 0 0 0 1px rgba(230,162,58,0.55)';
    container.appendChild(this.fisheyeCanvas);
    this.fisheyeCtx = this.fisheyeCanvas.getContext('2d');

    this.applyViewportSettings(initialSettings, true);

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.requestRender();
  }

  getMaxAnisotropy(): number {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  getModelGroup(): THREE.Group {
    return this.modelGroup;
  }

  setModel(object: THREE.Object3D): void {
    if (this.currentModelRoot) {
      this.modelGroup.remove(this.currentModelRoot);
    }
    this.clearOverlayGroup(this.faceHighlightGroup);
    this.clearOverlayGroup(this.hoverHighlightGroup);
    this.currentModelRoot = object;
    this.modelGroup.rotation.set(0, 0, 0);
    this.modelGroup.add(object);
    this.fitContactShadowToModel();
    this.requestRender();
  }

  resetModelRotation(): void {
    this.modelGroup.rotation.set(0, 0, 0);
    this.requestRender();
  }

  private clearOverlayGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0] as THREE.Mesh;
      group.remove(child);
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material?.dispose();
    }
  }

  private disposeGridGroup(): void {
    while (this.gridGroup.children.length > 0) {
      const child = this.gridGroup.children[0] as THREE.LineSegments;
      this.gridGroup.remove(child);
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material?.dispose();
    }
  }

  private styleGridHelper(helper: THREE.Object3D, opacity: number): void {
    const obj = helper as THREE.LineSegments;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      m.transparent = true;
      m.opacity = opacity;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -1;
    });
  }

  private buildGridStyle(style: GridStyle): void {
    this.disposeGridGroup();
    this.currentGridStyle = style;
    if (style === 'none') {
      this.gridGroup.visible = false;
      return;
    }
    this.gridGroup.visible = true;

    if (style === 'studio') {
      const g = new THREE.GridHelper(14, 28, 0x4b4940, 0x262521);
      this.styleGridHelper(g, 0.48);
      this.gridGroup.add(g);
    } else if (style === 'fine') {
      const major = new THREE.GridHelper(14, 14, 0x625d4e, 0x34332c);
      this.styleGridHelper(major, 0.52);
      const minor = new THREE.GridHelper(14, 70, 0x302f29, 0x22211d);
      minor.position.y = -0.0005;
      this.styleGridHelper(minor, 0.36);
      this.gridGroup.add(major, minor);
    } else if (style === 'polar') {
      const polar = new THREE.PolarGridHelper(7, 16, 10, 64, 0x5c5749, 0x2c2b25);
      this.styleGridHelper(polar, 0.54);
      this.gridGroup.add(polar);
    } else if (style === 'blueprint') {
      const bp = new THREE.GridHelper(14, 28, 0x89b8d4, 0x304758);
      this.styleGridHelper(bp, 0.52);
      this.gridGroup.add(bp);
    }
  }

  setGridStyle(style: GridStyle): void {
    if (style !== this.currentGridStyle) {
      this.buildGridStyle(style);
    } else {
      this.gridGroup.visible = style !== 'none';
    }
    this.requestRender();
  }

  setSelectionInteraction(options: {
    hoverTracking: boolean;
    brushMode: boolean;
    fisheyeEnabled: boolean;
    fisheyeLabelResolver?: (hit: ViewportPickResult | null) => string;
  }): void {
    this.hoverTrackingEnabled = options.hoverTracking;
    this.brushModeEnabled = options.brushMode;
    this.fisheyeEnabled = options.fisheyeEnabled;
    this.fisheyeLabelResolver = options.fisheyeLabelResolver;

    this.controls.mouseButtons.LEFT = options.brushMode ? null : THREE.MOUSE.ROTATE;
    this.renderer.domElement.style.cursor = options.fisheyeEnabled
      ? 'crosshair'
      : options.brushMode
        ? 'crosshair'
        : options.hoverTracking
          ? 'pointer'
          : 'grab';

    if (!options.fisheyeEnabled) {
      this.fisheyeCanvas.style.display = 'none';
    }
    if (!options.hoverTracking) {
      this.clearOverlayGroup(this.hoverHighlightGroup);
    }
    this.requestRender();
  }

  /**
   * Builds lightweight glowing pastel-amber overlays for multi-selected faces across any mesh.
   */
  updateFaceSelectionOverlay(selectedFaces: Record<string, number[]>): void {
    this.clearOverlayGroup(this.faceHighlightGroup);
    if (!this.currentModelRoot) {
      this.requestRender();
      return;
    }

    this.modelGroup.updateMatrixWorld(true);
    const invModelGroup = this.modelGroup.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4();

    this.currentModelRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const indices = selectedFaces[mesh.uuid];
      if (!indices || indices.length === 0) return;

      const geo = this.buildTriangleSubsetGeometry(mesh.geometry, indices);
      if (!geo) return;

      relMat.multiplyMatrices(invModelGroup, mesh.matrixWorld);

      const fillMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE08A'),
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const fillMesh = new THREE.Mesh(geo, fillMat);
      fillMesh.applyMatrix4(relMat);
      fillMesh.renderOrder = 5;

      const wireMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#E6A23A'),
        wireframe: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const wireMesh = new THREE.Mesh(geo.clone(), wireMat);
      wireMesh.applyMatrix4(relMat);
      wireMesh.renderOrder = 6;

      this.faceHighlightGroup.add(fillMesh, wireMesh);
    });

    this.requestRender();
  }

  updateHoverFaceOverlay(mesh: THREE.Mesh | null, faceIndices: number[]): void {
    this.clearOverlayGroup(this.hoverHighlightGroup);
    if (!mesh || faceIndices.length === 0) {
      this.requestRender();
      return;
    }

    const geo = this.buildTriangleSubsetGeometry(mesh.geometry, faceIndices);
    if (!geo) return;

    this.modelGroup.updateMatrixWorld(true);
    const invModelGroup = this.modelGroup.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4().multiplyMatrices(invModelGroup, mesh.matrixWorld);

    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFF3C4'),
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const m = new THREE.Mesh(geo, mat);
    m.applyMatrix4(relMat);
    m.renderOrder = 4;
    this.hoverHighlightGroup.add(m);
    this.requestRender();
  }

  /**
   * Highlights an entire logical ModelZone segment (either a geometry group slice or full mesh)
   * in warm translucent gold + subtle wireframe during PBR material drag-and-drop.
   */
  highlightZoneOverlay(meshUuid: string | null, groupIndex = -1): void {
    this.clearOverlayGroup(this.hoverHighlightGroup);
    if (!meshUuid || !this.currentModelRoot) {
      this.requestRender();
      return;
    }

    let targetMesh: THREE.Mesh | null = null;
    this.currentModelRoot.traverse((obj) => {
      if (!targetMesh && (obj as THREE.Mesh).isMesh && obj.uuid === meshUuid) {
        targetMesh = obj as THREE.Mesh;
      }
    });
    if (!targetMesh) {
      this.requestRender();
      return;
    }

    const mesh = targetMesh as THREE.Mesh;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const totalVerts = geo.index ? geo.index.count : pos.count;
    const totalTris = Math.floor(totalVerts / 3);
    const faceIndices: number[] = [];

    if (groupIndex >= 0 && geo.groups && geo.groups[groupIndex]) {
      const grp = geo.groups[groupIndex];
      const startTri = Math.floor(grp.start / 3);
      const countTri = Math.floor(grp.count / 3);
      for (let i = 0; i < countTri; i++) {
        const fi = startTri + i;
        if (fi >= 0 && fi < totalTris) faceIndices.push(fi);
      }
    } else {
      for (let fi = 0; fi < totalTris; fi++) {
        faceIndices.push(fi);
      }
    }

    if (faceIndices.length === 0) {
      this.requestRender();
      return;
    }

    const subsetGeo = this.buildTriangleSubsetGeometry(geo, faceIndices);
    if (!subsetGeo) return;

    this.modelGroup.updateMatrixWorld(true);
    const invModelGroup = this.modelGroup.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4().multiplyMatrices(invModelGroup, mesh.matrixWorld);

    const fillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#F2B632'),
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const fillMesh = new THREE.Mesh(subsetGeo, fillMat);
    fillMesh.applyMatrix4(relMat);
    fillMesh.renderOrder = 5;

    const wireMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFE08A'),
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const wireMesh = new THREE.Mesh(subsetGeo.clone(), wireMat);
    wireMesh.applyMatrix4(relMat);
    wireMesh.renderOrder = 6;

    this.hoverHighlightGroup.add(fillMesh, wireMesh);
    this.requestRender();
  }

  /**
   * Renders a live translucent glowing amber 3D cutting plane + perimeter outline across the model's
   * bounding box so users can line up a razor-straight cut right along a collar or 90° transition.
   */
  setSlicePlanePreview(
    preview: { visible: boolean; axis: 'x' | 'y' | 'z'; normalizedPos: number } | null
  ): void {
    this.clearOverlayGroup(this.slicePlaneGroup);
    if (!preview || !preview.visible || !this.currentModelRoot) {
      this.requestRender();
      return;
    }

    this.modelGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.currentModelRoot);
    if (box.isEmpty()) {
      this.requestRender();
      return;
    }

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const pad = Math.max(0.28, Math.max(size.x, size.y, size.z) * 0.16);
    const t = Math.max(0.02, Math.min(0.98, preview.normalizedPos));

    let pw = size.x + pad * 2;
    let ph = size.z + pad * 2;
    const pos = center.clone();
    const rot = new THREE.Euler();

    if (preview.axis === 'y') {
      pw = size.x + pad * 2;
      ph = size.z + pad * 2;
      pos.y = THREE.MathUtils.lerp(box.min.y, box.max.y, t);
      rot.set(-Math.PI / 2, 0, 0);
    } else if (preview.axis === 'x') {
      pw = size.z + pad * 2;
      ph = size.y + pad * 2;
      pos.x = THREE.MathUtils.lerp(box.min.x, box.max.x, t);
      rot.set(0, Math.PI / 2, 0);
    } else {
      pw = size.x + pad * 2;
      ph = size.y + pad * 2;
      pos.z = THREE.MathUtils.lerp(box.min.z, box.max.z, t);
      rot.set(0, 0, 0);
    }

    const planeGeo = new THREE.PlaneGeometry(pw, ph);
    const planeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E6A23A'),
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const planeMesh = new THREE.Mesh(planeGeo, planeMat);
    planeMesh.position.copy(pos);
    planeMesh.rotation.copy(rot);
    planeMesh.renderOrder = 8;

    const edgesGeo = new THREE.EdgesGeometry(planeGeo);
    const edgesMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#F5C16C'),
      transparent: true,
      opacity: 0.92,
    });
    const borderLines = new THREE.LineSegments(edgesGeo, edgesMat);
    borderLines.position.copy(pos);
    borderLines.rotation.copy(rot);
    borderLines.renderOrder = 9;

    this.slicePlaneGroup.add(planeMesh, borderLines);
    this.requestRender();
  }

  /**
   * Renders detected 90-degree hard crease edges (amber) and inward concave part seams (cyan)
   * directly on the 3D mesh surface so the user can visually verify Mesh Geometry Analyzer boundaries.
   */
  setCreaseOverlay(
    sharpPositions: Float32Array | null,
    concavePositions: Float32Array | null = null
  ): void {
    this.clearOverlayGroup(this.creaseOverlayGroup);
    const hasSharp = Boolean(sharpPositions && sharpPositions.length >= 6);
    const hasConcave = Boolean(concavePositions && concavePositions.length >= 6);
    if (!hasSharp && !hasConcave) {
      this.requestRender();
      return;
    }

    this.modelGroup.updateMatrixWorld(true);
    const invModelGroup = this.modelGroup.matrixWorld.clone().invert();

    if (hasSharp && sharpPositions) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(sharpPositions.slice(), 3));
      geo.applyMatrix4(invModelGroup);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color('#F5C16C'),
        transparent: true,
        opacity: 0.92,
        depthTest: true,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.renderOrder = 6;
      this.creaseOverlayGroup.add(lines);
    }

    if (hasConcave && concavePositions) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(concavePositions.slice(), 3));
      geo.applyMatrix4(invModelGroup);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color('#4EA8DE'),
        transparent: true,
        opacity: 0.85,
        depthTest: true,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.renderOrder = 6;
      this.creaseOverlayGroup.add(lines);
    }

    this.requestRender();
  }

  private buildTriangleSubsetGeometry(
    source: THREE.BufferGeometry,
    faceIndices: number[]
  ): THREE.BufferGeometry | null {
    const pos = source.attributes.position;
    if (!pos) return null;
    const idx = source.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    const verts = new Float32Array(faceIndices.length * 9);
    let cursor = 0;

    for (let i = 0; i < faceIndices.length; i++) {
      const fi = faceIndices[i];
      if (fi < 0 || fi >= triCount) continue;
      const a = idx ? idx.getX(fi * 3) : fi * 3;
      const b = idx ? idx.getX(fi * 3 + 1) : fi * 3 + 1;
      const c = idx ? idx.getX(fi * 3 + 2) : fi * 3 + 2;

      verts[cursor++] = pos.getX(a);
      verts[cursor++] = pos.getY(a);
      verts[cursor++] = pos.getZ(a);
      verts[cursor++] = pos.getX(b);
      verts[cursor++] = pos.getY(b);
      verts[cursor++] = pos.getZ(b);
      verts[cursor++] = pos.getX(c);
      verts[cursor++] = pos.getY(c);
      verts[cursor++] = pos.getZ(c);
    }

    if (cursor === 0) return null;
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(verts.subarray(0, cursor), 3));
    return out;
  }

  private fitContactShadowToModel(): void {
    const box = new THREE.Box3().setFromObject(this.currentModelRoot || this.modelGroup);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const footprint = Math.max(size.x, size.z, 1.2) * 1.45;
    this.contactShadowMesh.scale.set(footprint / 3.2, footprint / 3.2, 1);
  }

  applyViewportSettings(settings: ViewportSettings, immediateCamera = false): void {
    this.scene.background = new THREE.Color(settings.backgroundColor);
    const desiredStyle: GridStyle =
      settings.gridStyle || (settings.showGrid ? 'studio' : 'none');
    if (desiredStyle !== this.currentGridStyle) {
      this.buildGridStyle(desiredStyle);
    } else {
      this.gridGroup.visible = desiredStyle !== 'none' && settings.showGrid;
    }
    this.groundMesh.visible = settings.showGround;
    this.contactShadowMesh.visible = settings.groundShadow;
    this.autoRotateEnabled = settings.autoRotate;
    this.autoRotateSpeed = settings.autoRotateSpeed || 1.0;
    this.controls.autoRotate = false;
    if (this.autoRotateEnabled) {
      this.lastTickTime = performance.now();
    }

    this.setLightingPreset(settings.lightingPreset);
    if (immediateCamera) {
      this.applyCameraPreset(settings.cameraPreset, settings.cameraDistance, true);
    }
    this.requestRender();
  }

  setLightingPreset(preset: LightingPresetId): void {
    while (this.lightsGroup.children.length > 0) {
      this.lightsGroup.remove(this.lightsGroup.children[0]);
    }
    this.lightsGroup.rotation.set(0, 0, 0);

    const addHemi = (sky: number, ground: number, intensity: number) => {
      const h = new THREE.HemisphereLight(sky, ground, intensity);
      h.userData.__isAmbient = true;
      h.userData.__baseIntensity = intensity;
      this.lightsGroup.add(h);
      return h;
    };

    const addAmbientFill = (color: number, intensity: number) => {
      const a = new THREE.AmbientLight(color, intensity);
      a.userData.__isAmbient = true;
      a.userData.__baseIntensity = intensity;
      this.lightsGroup.add(a);
      return a;
    };

    const addDir = (
      color: number,
      intensity: number,
      pos: [number, number, number],
      castShadow = false
    ) => {
      const l = new THREE.DirectionalLight(color, intensity);
      l.position.set(...pos);
      l.userData.__isDirectional = true;
      l.userData.__baseIntensity = intensity;
      l.userData.__basePos = new THREE.Vector3(...pos);
      if (castShadow && !this.isSoftwareGl) {
        l.castShadow = true;
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.camera.near = 0.5;
        l.shadow.camera.far = 24;
        const d = 3.5;
        l.shadow.camera.left = -d;
        l.shadow.camera.right = d;
        l.shadow.camera.top = d;
        l.shadow.camera.bottom = -d;
        l.shadow.bias = -0.0005;
        l.shadow.normalBias = 0.02;
      }
      this.lightsGroup.add(l);
      return l;
    };

    const addRect = (
      color: number,
      intensity: number,
      w: number,
      h: number,
      pos: [number, number, number]
    ) => {
      if (this.isSoftwareGl) return;
      const r = new THREE.RectAreaLight(color, intensity, w, h);
      r.position.set(...pos);
      r.lookAt(0, 1.0, 0);
      r.userData.__isDirectional = true;
      r.userData.__baseIntensity = intensity;
      r.userData.__basePos = new THREE.Vector3(...pos);
      this.lightsGroup.add(r);
    };

    switch (preset) {
      case 'neutral-studio':
        this.renderer.toneMappingExposure = 1.12;
        addHemi(0xf6f7fb, 0x262521, 0.72);
        addAmbientFill(0xe8eefc, 0.18);
        addDir(0xfff5e8, 2.1, [4.5, 6.2, 4.5], true);
        addDir(0xd2e4ff, 0.9, [-5.0, 3.2, 3.0], false);
        addDir(0xffffff, 1.0, [0.5, 4.0, -5.5], false);
        break;
      case 'dark-studio':
        this.renderer.toneMappingExposure = 0.92;
        addHemi(0x8a95a8, 0x0c0c0a, 0.35);
        addAmbientFill(0xc6d4f0, 0.14);
        addDir(0xfff1dc, 1.75, [3.8, 5.5, 3.2], true);
        addDir(0x52698a, 0.65, [-4.5, 2.2, -3.5], false);
        addRect(0xfff4e0, 2.6, 3.0, 1.4, [3.2, 3.4, 2.4]);
        break;
      case 'softbox':
        this.renderer.toneMappingExposure = 1.18;
        addHemi(0xffffff, 0x2b2b27, 0.85);
        addAmbientFill(0xf2f6ff, 0.22);
        addDir(0xffffff, 1.5, [2.0, 7.0, 3.0], true);
        addRect(0xffffff, 4.2, 4.5, 2.5, [0, 4.8, 1.5]);
        addRect(0xf0f6ff, 2.8, 2.5, 3.5, [-4.2, 2.5, 1.2]);
        addRect(0xfff6eb, 2.8, 2.5, 3.5, [4.2, 2.5, 1.2]);
        break;
      case 'three-point':
        this.renderer.toneMappingExposure = 1.1;
        addHemi(0xdbe8ff, 0x26231e, 0.45);
        addAmbientFill(0xdce6fa, 0.18);
        addDir(0xfff0d9, 2.4, [4.8, 5.0, 4.2], true);
        addDir(0x9ec5ff, 1.0, [-5.2, 2.6, 3.6], false);
        addDir(0xffd79e, 1.65, [-1.5, 4.4, -5.2], false);
        break;
      case 'dramatic-cinematic':
        this.renderer.toneMappingExposure = 1.02;
        addHemi(0x4a5d82, 0x140e0a, 0.28);
        addAmbientFill(0xb0c4e8, 0.12);
        addDir(0xffb870, 2.8, [5.5, 4.2, 2.2], true);
        addDir(0x3a64ad, 1.15, [-4.8, 2.5, -4.5], false);
        break;
      case 'cyberpunk': {
        this.renderer.toneMappingExposure = 1.08;
        addHemi(0x302154, 0x0b1521, 0.45);
        addAmbientFill(0x8892c9, 0.16);
        addDir(0x00e5ff, 2.2, [-4.5, 4.2, 3.8], true);
        addDir(0xff2d95, 2.0, [4.8, 3.2, -3.6], false);
        const rim = new THREE.PointLight(0x9b5cff, 16, 16, 2);
        rim.position.set(0, 3.6, -3.0);
        rim.userData.__isDirectional = true;
        rim.userData.__baseIntensity = 16;
        rim.userData.__basePos = rim.position.clone();
        this.lightsGroup.add(rim);
        break;
      }
      case 'warm-luxury':
        this.renderer.toneMappingExposure = 1.14;
        addHemi(0xffe9cc, 0x291e14, 0.62);
        addAmbientFill(0xffe8cc, 0.2);
        addDir(0xffdca8, 2.35, [4.2, 5.4, 4.0], true);
        addDir(0xe6a23a, 1.1, [-4.6, 2.8, -2.5], false);
        addRect(0xffe6bd, 3.2, 3.6, 1.6, [2.6, 4.0, 2.5]);
        break;
      case 'outdoor-daylight':
        this.renderer.toneMappingExposure = 1.2;
        addHemi(0x9ed4ff, 0x5c5346, 0.95);
        addAmbientFill(0xe8f3ff, 0.22);
        addDir(0xfff7e0, 2.6, [6.5, 9.0, 4.8], true);
        addDir(0xaecfff, 0.75, [-5.0, 3.5, -4.0], false);
        break;
    }

    this.applyEnvironmentLighting();
  }

  getEnvironmentLighting(): EnvironmentLightingState {
    return { ...this.envLighting };
  }

  setEnvironmentLighting(partial: Partial<EnvironmentLightingState>): void {
    if (typeof partial.ambientIntensity === 'number') {
      this.envLighting.ambientIntensity = Math.max(0, Math.min(2.0, partial.ambientIntensity));
    }
    if (typeof partial.lightAzimuthDeg === 'number') {
      this.envLighting.lightAzimuthDeg = ((partial.lightAzimuthDeg % 360) + 360) % 360;
    }
    if (typeof partial.lightElevationDeg === 'number') {
      this.envLighting.lightElevationDeg = Math.max(8, Math.min(86, partial.lightElevationDeg));
    }
    if (typeof partial.keyIntensity === 'number') {
      this.envLighting.keyIntensity = Math.max(0.2, Math.min(2.0, partial.keyIntensity));
    }
    this.applyEnvironmentLighting();
  }

  private applyEnvironmentLighting(): void {
    const { ambientIntensity, lightAzimuthDeg, lightElevationDeg, keyIntensity } = this.envLighting;

    // Modulate scene IBL reflection intensity alongside ambient fill lights
    this.scene.environmentIntensity = 0.14 + ambientIntensity * 0.88;

    // Rotate entire studio light rig around Y for smooth 360° global light direction control
    this.lightsGroup.rotation.y = THREE.MathUtils.degToRad(lightAzimuthDeg - 45);

    const elevDeltaRad = THREE.MathUtils.degToRad(lightElevationDeg - 48);
    const minElev = THREE.MathUtils.degToRad(6);
    const maxElev = THREE.MathUtils.degToRad(86);

    for (const child of this.lightsGroup.children) {
      if (!(child instanceof THREE.Light)) continue;
      const baseIntensity =
        typeof child.userData.__baseIntensity === 'number'
          ? child.userData.__baseIntensity
          : child.intensity;

      if (child.userData.__isAmbient) {
        child.intensity = baseIntensity * ambientIntensity;
      } else if (child.userData.__isDirectional) {
        child.intensity = baseIntensity * keyIntensity;
        const basePos = child.userData.__basePos as THREE.Vector3 | undefined;
        if (basePos) {
          const radius = basePos.length();
          if (radius > 0.001) {
            const horizDist = Math.hypot(basePos.x, basePos.z);
            const baseElev = Math.atan2(basePos.y, Math.max(0.0001, horizDist));
            const nextElev = Math.max(minElev, Math.min(maxElev, baseElev + elevDeltaRad));
            const nextHoriz = radius * Math.cos(nextElev);
            const nextY = radius * Math.sin(nextElev);
            const az = Math.atan2(basePos.z, basePos.x);
            child.position.set(
              Math.cos(az) * nextHoriz,
              nextY,
              Math.sin(az) * nextHoriz
            );
            if (child instanceof THREE.RectAreaLight) {
              child.lookAt(0, 1.0, 0);
            }
          }
        }
      }
    }

    this.requestRender();
  }

  applyCameraPreset(preset: CameraPresetId, distance = 4.2, immediate = false): void {
    const box = new THREE.Box3().setFromObject(this.modelGroup);
    const center = box.isEmpty()
      ? new THREE.Vector3(0, 1.05, 0)
      : box.getCenter(new THREE.Vector3());

    const d = Math.max(1.4, Math.min(12, distance));
    const offset = new THREE.Vector3(0.62, 0.34, 0.72);

    switch (preset) {
      case 'product-hero':
        offset.set(0.58, 0.32, 0.76);
        break;
      case 'three-quarter':
        offset.set(0.7, 0.45, 0.7);
        break;
      case 'front':
        offset.set(0, 0.08, 1);
        break;
      case 'side':
        offset.set(1, 0.1, 0);
        break;
      case 'top':
        offset.set(0.02, 1, 0.08);
        break;
      case 'isometric':
        offset.set(0.58, 0.58, 0.58);
        break;
      case 'close-up':
        offset.set(0.45, 0.22, 0.85).normalize().multiplyScalar(0.56);
        break;
    }

    if (preset !== 'close-up') {
      offset.normalize();
    }
    const targetPos = center.clone().addScaledVector(offset, d);

    if (immediate || this.isSoftwareGl) {
      this.cameraTransition = null;
      this.camera.position.copy(targetPos);
      this.controls.target.copy(center);
      this.controls.update();
      this.requestRender();
    } else {
      this.cameraTransition = {
        targetPos,
        targetLook: center,
      };
      this.lastTickTime = performance.now();
      this.requestRender();
    }
  }

  setCameraDistance(distance: number): void {
    this._dir.subVectors(this.camera.position, this.controls.target);
    const len = this._dir.length() || 1;
    this._dir.multiplyScalar(distance / len);
    this.camera.position.copy(this.controls.target).add(this._dir);
    this.controls.update();
    this.requestRender();
  }

  captureImage(format: 'png' | 'jpeg' | 'transparent-png' = 'png'): string {
    const prevBg = this.scene.background;
    const prevGrid = this.gridGroup.visible;
    const prevGround = this.groundMesh.visible;
    const prevContact = this.contactShadowMesh.visible;
    const prevFaceHl = this.faceHighlightGroup.visible;
    const prevHoverHl = this.hoverHighlightGroup.visible;

    this.hoverHighlightGroup.visible = false;
    if (format === 'transparent-png') {
      this.scene.background = null;
      this.gridGroup.visible = false;
      this.groundMesh.visible = false;
      this.contactShadowMesh.visible = false;
      this.faceHighlightGroup.visible = false;
      this.renderer.setClearColor(0x000000, 0);
    }

    this.renderer.render(this.scene, this.camera);
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = this.renderer.domElement.toDataURL(mime, 0.94);

    this.hoverHighlightGroup.visible = prevHoverHl;
    this.faceHighlightGroup.visible = prevFaceHl;
    if (format === 'transparent-png') {
      this.scene.background = prevBg;
      this.gridGroup.visible = prevGrid;
      this.groundMesh.visible = prevGround;
      this.contactShadowMesh.visible = prevContact;
      this.renderer.render(this.scene, this.camera);
    }

    return dataUrl;
  }

  /**
   * Captures a compact, high-contrast viewport JPEG (hiding grid clutter, neutral studio backdrop for silhouette clarity)
   * and optionally draws Set-of-Mark numbered patch markers so Gemini Vision identifies parts accurately from ANY angle.
   */
  captureViewportForAI(
    maxDim = 640,
    patchMarkers?: { id: number; cx: number; cy: number }[]
  ): string {
    const prevGrid = this.gridGroup.visible;
    const prevFaceHl = this.faceHighlightGroup.visible;
    const prevHoverHl = this.hoverHighlightGroup.visible;
    const prevBg = this.scene.background;
    this.gridGroup.visible = false;
    this.faceHighlightGroup.visible = false;
    this.hoverHighlightGroup.visible = false;
    // Neutral mid-slate backdrop ensures dark metals and bright ceramics both have unmistakable silhouettes
    this.scene.background = new THREE.Color('#2E3034');
    this.renderer.render(this.scene, this.camera);

    const src = this.renderer.domElement;
    const scale = Math.min(1, maxDim / Math.max(src.width, src.height, 1));
    const w = Math.max(128, Math.round(src.width * scale));
    const h = Math.max(128, Math.round(src.height * scale));

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    if (ctx) {
      ctx.drawImage(src, 0, 0, w, h);

      // Draw crisp Set-of-Mark numbered badges directly onto each projected 3D super-patch
      if (patchMarkers && patchMarkers.length > 0) {
        const radius = Math.max(10, Math.min(14, Math.round(Math.min(w, h) * 0.026)));
        ctx.font = `700 ${Math.round(radius * 1.15)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Slightly separate overlapping badge positions so every number is legible
        const placed: { x: number; y: number; id: number }[] = [];
        for (const m of patchMarkers) {
          let x = Math.max(radius + 3, Math.min(w - radius - 3, (m.cx / 1000) * w));
          let y = Math.max(radius + 3, Math.min(h - radius - 3, (m.cy / 1000) * h));
          for (const prev of placed) {
            const dx = x - prev.x;
            const dy = y - prev.y;
            const dist = Math.hypot(dx, dy);
            const minSep = radius * 2.05;
            if (dist < minSep) {
              const ang = dist > 0.5 ? Math.atan2(dy, dx) : placed.length * 1.3;
              x = Math.max(radius + 3, Math.min(w - radius - 3, prev.x + Math.cos(ang) * minSep));
              y = Math.max(radius + 3, Math.min(h - radius - 3, prev.y + Math.sin(ang) * minSep));
            }
          }
          placed.push({ x, y, id: m.id });
        }

        for (const p of placed) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = '#10100E';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#E6A23A';
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(String(p.id), p.x, p.y + 0.5);
        }
      }
    }

    this.gridGroup.visible = prevGrid;
    this.faceHighlightGroup.visible = prevFaceHl;
    this.hoverHighlightGroup.visible = prevHoverHl;
    this.scene.background = prevBg;
    this.renderer.render(this.scene, this.camera);

    const dataUrl = off.toDataURL('image/jpeg', 0.84);
    return dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  }

  /**
   * Automatically captures a crisp 3x2 full-360° studio turnaround sheet
   * (FRONT, BACK, RIGHT, LEFT, TOP, BACK-LEFT 3/4) framed tightly around the model
   * with raycast occlusion-tested camera-facing numbered badges per angle.
   * Covers 100% of all 6 sides of the 3D object in ONE single API image ($0 extra cost).
   */
  captureMultiViewTurnaroundForAI(
    patches: {
      id: number;
      worldCenter: THREE.Vector3;
      debugColor: string;
      markers?: { pos: THREE.Vector3; normal: THREE.Vector3 }[];
    }[]
  ): string {
    const prevGrid = this.gridGroup.visible;
    const prevGround = this.groundMesh.visible;
    const prevContact = this.contactShadowMesh.visible;
    const prevFaceHl = this.faceHighlightGroup.visible;
    const prevHoverHl = this.hoverHighlightGroup.visible;
    const prevBg = this.scene.background;
    const prevCamPos = this.camera.position.clone();
    const prevCamQuat = this.camera.quaternion.clone();
    const prevAspect = this.camera.aspect;
    const prevModelRot = this.modelGroup.rotation.clone();

    this.gridGroup.visible = false;
    this.groundMesh.visible = false;
    this.contactShadowMesh.visible = false;
    this.faceHighlightGroup.visible = false;
    this.hoverHighlightGroup.visible = false;
    this.scene.background = new THREE.Color('#25272B');

    // Neutralize turntable rotation during capture so Front/Back/Left/Right match canonical model axes
    this.modelGroup.rotation.set(0, 0, 0);
    this.modelGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(this.currentModelRoot || this.modelGroup);
    const center = box.isEmpty()
      ? new THREE.Vector3(0, 1.0, 0)
      : box.getCenter(new THREE.Vector3());
    const sphere = box.isEmpty()
      ? new THREE.Sphere(center, 1.2)
      : box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(0.4, sphere.radius);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const fitDist = (radius / Math.sin(fovRad * 0.5)) * 1.18;

    const tileSize = 368;
    const cols = 3;
    const rows = 2;
    const sheet = document.createElement('canvas');
    sheet.width = tileSize * cols;
    sheet.height = tileSize * rows;
    const ctx = sheet.getContext('2d');

    const views: { label: string; dir: [number, number, number]; qx: number; qy: number }[] = [
      { label: 'FRONT', dir: [0, 0.06, 1], qx: 0, qy: 0 },
      { label: 'BACK', dir: [0, 0.06, -1], qx: tileSize, qy: 0 },
      { label: 'RIGHT', dir: [1, 0.06, 0], qx: tileSize * 2, qy: 0 },
      { label: 'LEFT', dir: [-1, 0.06, 0], qx: 0, qy: tileSize },
      { label: 'TOP', dir: [0.02, 1, 0.16], qx: tileSize, qy: tileSize },
      { label: 'BACK-3/4', dir: [-0.62, 0.34, -0.7], qx: tileSize * 2, qy: tileSize },
    ];
    const viewDirs = views.map((v) => new THREE.Vector3(...v.dir).normalize());

    // Inverse turntable matrix converts live world-space markers into canonical unrotated capture space
    const invRotMat = new THREE.Matrix4().makeRotationFromEuler(prevModelRot).invert();
    const invNormMat = new THREE.Matrix3().getNormalMatrix(invRotMat);

    const canonicalPatches = patches.map((p) => ({
      id: p.id,
      debugColor: p.debugColor,
      worldCenter: p.worldCenter.clone().applyMatrix4(invRotMat),
      markers:
        p.markers && p.markers.length > 0
          ? p.markers.map((m) => ({
              pos: m.pos.clone().applyMatrix4(invRotMat),
              normal: m.normal.clone().applyMatrix3(invNormMat).normalize(),
            }))
          : [{ pos: p.worldCenter.clone().applyMatrix4(invRotMat), normal: new THREE.Vector3(0, 1, 0) }],
    }));

    // Pre-pick each patch's single best fallback view so every patch appears on at least one angle
    const bestViewForPatch = new Map<number, number>();
    for (const p of canonicalPatches) {
      let bestVi = 0;
      let bestDot = -Infinity;
      for (let vi = 0; vi < viewDirs.length; vi++) {
        const vd = viewDirs[vi];
        for (const m of p.markers) {
          const dot = m.normal.dot(vd);
          if (dot > bestDot) {
            bestDot = dot;
            bestVi = vi;
          }
        }
      }
      bestViewForPatch.set(p.id, bestVi);
    }

    const src = this.renderer.domElement;
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPixelRatio = this.renderer.getPixelRatio();

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(tileSize, tileSize, false);
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();

    const tmpProj = new THREE.Vector3();
    const occRay = new THREE.Raycaster();
    const occDir = new THREE.Vector3();
    const occTolerance = radius * 0.14;

    if (ctx) {
      ctx.fillStyle = '#181815';
      ctx.fillRect(0, 0, sheet.width, sheet.height);

      for (let vi = 0; vi < views.length; vi++) {
        const v = views[vi];
        const dir = viewDirs[vi];
        this.camera.position.copy(center).addScaledVector(dir, fitDist);
        this.camera.lookAt(center);
        this.camera.updateMatrixWorld(true);

        this.renderer.render(this.scene, this.camera);
        ctx.drawImage(src, 0, 0, src.width, src.height, v.qx, v.qy, tileSize, tileSize);

        // Tile label pill
        ctx.fillStyle = 'rgba(16, 16, 14, 0.86)';
        ctx.fillRect(v.qx + 8, v.qy + 8, 86, 20);
        ctx.fillStyle = '#E6A23A';
        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.label, v.qx + 15, v.qy + 18);

        // Pick only camera-facing AND unoccluded surface markers for this view
        const visibleItems: { id: number; pos: THREE.Vector3; color: string; distSq: number }[] = [];
        for (const p of canonicalPatches) {
          let bestMarker: { pos: THREE.Vector3; normal: THREE.Vector3 } | null = null;
          let bestDot = -Infinity;
          for (const m of p.markers) {
            const dot = m.normal.dot(dir);
            if (dot > bestDot) {
              bestDot = dot;
              bestMarker = m;
            }
          }
          const isFallback = bestViewForPatch.get(p.id) === vi;
          if (!bestMarker || (bestDot <= 0.12 && !isFallback)) continue;

          // Raycast occlusion check so back-side badges never bleed onto the front
          if (!isFallback && this.currentModelRoot) {
            occDir.subVectors(bestMarker.pos, this.camera.position);
            const targetDist = occDir.length();
            if (targetDist > 0.001) {
              occDir.multiplyScalar(1 / targetDist);
              occRay.set(this.camera.position, occDir);
              const hits = occRay.intersectObject(this.currentModelRoot, true);
              if (hits.length > 0 && hits[0].distance < targetDist - occTolerance) {
                continue;
              }
            }
          }

          visibleItems.push({
            id: p.id,
            pos: bestMarker.pos,
            color: p.debugColor,
            distSq: bestMarker.pos.distanceToSquared(this.camera.position),
          });
        }
        visibleItems.sort((a, b) => a.distSq - b.distSq);

        const badgeR = 10;
        const placed: { x: number; y: number; id: number; color: string }[] = [];

        for (const item of visibleItems) {
          tmpProj.copy(item.pos).project(this.camera);
          if (tmpProj.z > 1 || tmpProj.z < -1) continue;
          let lx = (tmpProj.x * 0.5 + 0.5) * tileSize;
          let ly = (-tmpProj.y * 0.5 + 0.5) * tileSize;
          lx = Math.max(badgeR + 5, Math.min(tileSize - badgeR - 5, lx));
          ly = Math.max(badgeR + 30, Math.min(tileSize - badgeR - 5, ly));

          for (const prev of placed) {
            const dx = lx - prev.x;
            const dy = ly - prev.y;
            const dist = Math.hypot(dx, dy);
            const minSep = badgeR * 2.05;
            if (dist < minSep) {
              const ang = dist > 0.5 ? Math.atan2(dy, dx) : placed.length * 1.4;
              lx = Math.max(badgeR + 5, Math.min(tileSize - badgeR - 5, prev.x + Math.cos(ang) * minSep));
              ly = Math.max(badgeR + 30, Math.min(tileSize - badgeR - 5, prev.y + Math.sin(ang) * minSep));
            }
          }
          placed.push({ x: lx, y: ly, id: item.id, color: item.color });
        }

        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const b of placed) {
          const cx = v.qx + b.x;
          const cy = v.qy + b.y;
          ctx.beginPath();
          ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = '#10100E';
          ctx.fill();
          ctx.lineWidth = 2.2;
          ctx.strokeStyle = b.color;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(String(b.id), cx, cy + 0.5);
        }
      }

      // Crisp 2px grid dividers
      ctx.strokeStyle = '#34332D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tileSize, 0);
      ctx.lineTo(tileSize, sheet.height);
      ctx.moveTo(tileSize * 2, 0);
      ctx.lineTo(tileSize * 2, sheet.height);
      ctx.moveTo(0, tileSize);
      ctx.lineTo(sheet.width, tileSize);
      ctx.stroke();
    }

    // Restore viewport & turntable rotation cleanly
    this.modelGroup.rotation.copy(prevModelRot);
    this.modelGroup.updateMatrixWorld(true);
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(prevSize.x, prevSize.y, false);
    this.camera.aspect = prevAspect;
    this.camera.position.copy(prevCamPos);
    this.camera.quaternion.copy(prevCamQuat);
    this.camera.updateProjectionMatrix();
    this.gridGroup.visible = prevGrid;
    this.groundMesh.visible = prevGround;
    this.contactShadowMesh.visible = prevContact;
    this.faceHighlightGroup.visible = prevFaceHl;
    this.hoverHighlightGroup.visible = prevHoverHl;
    this.scene.background = prevBg;
    this.renderer.render(this.scene, this.camera);

    const dataUrl = sheet.toDataURL('image/jpeg', 0.84);
    return dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  }

  /**
   * Captures a clean 2x2 shaded 4-view turnaround (FRONT, BACK, RIGHT, LEFT) for FLUX Kontext
   * and returns per-view projection matrices so ONE single FLUX mask call votes across all 360°.
   */
  capture4ViewFluxSheetForAI(): {
    imageBase64: string;
    views: {
      qx: number;
      qy: number;
      dir: THREE.Vector3;
      viewProj: THREE.Matrix4;
    }[];
    invModelRot: THREE.Matrix4;
  } {
    const prevGrid = this.gridGroup.visible;
    const prevGround = this.groundMesh.visible;
    const prevContact = this.contactShadowMesh.visible;
    const prevFaceHl = this.faceHighlightGroup.visible;
    const prevHoverHl = this.hoverHighlightGroup.visible;
    const prevBg = this.scene.background;
    const prevCamPos = this.camera.position.clone();
    const prevCamQuat = this.camera.quaternion.clone();
    const prevAspect = this.camera.aspect;
    const prevModelRot = this.modelGroup.rotation.clone();

    this.gridGroup.visible = false;
    this.groundMesh.visible = false;
    this.contactShadowMesh.visible = false;
    this.faceHighlightGroup.visible = false;
    this.hoverHighlightGroup.visible = false;
    this.scene.background = new THREE.Color('#000000');

    this.modelGroup.rotation.set(0, 0, 0);
    this.modelGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(this.currentModelRoot || this.modelGroup);
    const center = box.isEmpty()
      ? new THREE.Vector3(0, 1.0, 0)
      : box.getCenter(new THREE.Vector3());
    const sphere = box.isEmpty()
      ? new THREE.Sphere(center, 1.2)
      : box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(0.4, sphere.radius);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const fitDist = (radius / Math.sin(fovRad * 0.5)) * 1.18;

    const quadSize = 448;
    const sheet = document.createElement('canvas');
    sheet.width = quadSize * 2;
    sheet.height = quadSize * 2;
    const ctx = sheet.getContext('2d');

    const specs: { dir: [number, number, number]; qx: number; qy: number }[] = [
      { dir: [0, 0.04, 1], qx: 0, qy: 0 },
      { dir: [0, 0.04, -1], qx: 0.5, qy: 0 },
      { dir: [1, 0.04, 0], qx: 0, qy: 0.5 },
      { dir: [-1, 0.04, 0], qx: 0.5, qy: 0.5 },
    ];

    const src = this.renderer.domElement;
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPixelRatio = this.renderer.getPixelRatio();

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(quadSize, quadSize, false);
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();

    const views: { qx: number; qy: number; dir: THREE.Vector3; viewProj: THREE.Matrix4 }[] = [];

    if (ctx) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, sheet.width, sheet.height);

      for (const sp of specs) {
        const dir = new THREE.Vector3(...sp.dir).normalize();
        this.camera.position.copy(center).addScaledVector(dir, fitDist);
        this.camera.lookAt(center);
        this.camera.updateMatrixWorld(true);
        this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();

        const viewProj = new THREE.Matrix4().multiplyMatrices(
          this.camera.projectionMatrix,
          this.camera.matrixWorldInverse
        );
        views.push({ qx: sp.qx, qy: sp.qy, dir, viewProj });

        this.renderer.render(this.scene, this.camera);
        ctx.drawImage(
          src,
          0,
          0,
          src.width,
          src.height,
          sp.qx * sheet.width,
          sp.qy * sheet.height,
          quadSize,
          quadSize
        );
      }
    }

    const invModelRot = new THREE.Matrix4().makeRotationFromEuler(prevModelRot).invert();

    this.modelGroup.rotation.copy(prevModelRot);
    this.modelGroup.updateMatrixWorld(true);
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(prevSize.x, prevSize.y, false);
    this.camera.aspect = prevAspect;
    this.camera.position.copy(prevCamPos);
    this.camera.quaternion.copy(prevCamQuat);
    this.camera.updateProjectionMatrix();
    this.gridGroup.visible = prevGrid;
    this.groundMesh.visible = prevGround;
    this.contactShadowMesh.visible = prevContact;
    this.faceHighlightGroup.visible = prevFaceHl;
    this.hoverHighlightGroup.visible = prevHoverHl;
    this.scene.background = prevBg;
    this.renderer.render(this.scene, this.camera);

    const dataUrl = sheet.toDataURL('image/jpeg', 0.88);
    return {
      imageBase64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
      views,
      invModelRot,
    };
  }

  requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastTickTime) / 1000);
      this.lastTickTime = now;

      let keepAnimating = false;
      if (this.cameraTransition) {
        const alpha = 1 - Math.exp(-8.5 * dt);
        this.camera.position.lerp(this.cameraTransition.targetPos, alpha);
        this.controls.target.lerp(this.cameraTransition.targetLook, alpha);
        if (
          this.camera.position.distanceTo(this.cameraTransition.targetPos) < 0.012 &&
          this.controls.target.distanceTo(this.cameraTransition.targetLook) < 0.012
        ) {
          this.camera.position.copy(this.cameraTransition.targetPos);
          this.controls.target.copy(this.cameraTransition.targetLook);
          this.cameraTransition = null;
        } else {
          keepAnimating = true;
        }
      }

      if (this.autoRotateEnabled) {
        // Continuous slow turntable rotation (~14s per full revolution at 1.0x) so highlights sweep across the material
        this.modelGroup.rotation.y =
          (this.modelGroup.rotation.y + dt * 0.45 * this.autoRotateSpeed) % (Math.PI * 2);
        keepAnimating = true;
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.drawFisheyeLens();

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || keepAnimating) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  private drawFisheyeLens(): void {
    if (!this.fisheyeEnabled || !this.fisheyePointer.inside || !this.fisheyeCtx) {
      if (this.fisheyeCanvas.style.display !== 'none') {
        this.fisheyeCanvas.style.display = 'none';
      }
      return;
    }

    const src = this.renderer.domElement;
    const rect = src.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const size = this.fisheyeCanvas.width;
    const half = size / 2;
    const { x, y } = this.fisheyePointer;

    // Position loupe cleanly centered on the pointer (clamped inside container)
    const left = Math.max(8, Math.min(rect.width - size - 8, x - half));
    const top = Math.max(8, Math.min(rect.height - size - 8, y - half));
    this.fisheyeCanvas.style.left = `${Math.round(left)}px`;
    this.fisheyeCanvas.style.top = `${Math.round(top)}px`;
    if (this.fisheyeCanvas.style.display !== 'block') {
      this.fisheyeCanvas.style.display = 'block';
    }

    const scaleX = src.width / rect.width;
    const scaleY = src.height / rect.height;
    const sxCenter = x * scaleX;
    const syCenter = y * scaleY;

    const ctx = this.fisheyeCtx;
    ctx.clearRect(0, 0, size, size);

    // Outer barrel pass (1.75x magnification)
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#10100E';
    ctx.fillRect(0, 0, size, size);

    const outerZoom = 1.75;
    const outerSrcW = (size / outerZoom) * scaleX;
    const outerSrcH = (size / outerZoom) * scaleY;
    ctx.drawImage(
      src,
      sxCenter - outerSrcW / 2,
      syCenter - outerSrcH / 2,
      outerSrcW,
      outerSrcH,
      0,
      0,
      size,
      size
    );

    // Inner fisheye core pass (2.55x optical center magnification)
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half * 0.68, 0, Math.PI * 2);
    ctx.clip();
    const innerZoom = 2.55;
    const innerSrcW = (size / innerZoom) * scaleX;
    const innerSrcH = (size / innerZoom) * scaleY;
    ctx.drawImage(
      src,
      sxCenter - innerSrcW / 2,
      syCenter - innerSrcH / 2,
      innerSrcW,
      innerSrcH,
      0,
      0,
      size,
      size
    );
    ctx.restore();

    // Subtle spherical barrel vignette + optical rim highlight
    const vig = ctx.createRadialGradient(half, half, half * 0.48, half, half, half);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.75, 'rgba(16,16,14,0.18)');
    vig.addColorStop(1, 'rgba(16,16,14,0.68)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, size, size);

    // Precision amber crosshair at exact pick pixel
    ctx.strokeStyle = 'rgba(230, 162, 58, 0.9)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(half - 10, half);
    ctx.lineTo(half - 3, half);
    ctx.moveTo(half + 3, half);
    ctx.lineTo(half + 10, half);
    ctx.moveTo(half, half - 10);
    ctx.lineTo(half, half - 3);
    ctx.moveTo(half, half + 3);
    ctx.lineTo(half, half + 10);
    ctx.stroke();

    // Hovered part / face readout tucked cleanly along the lower arc
    if (this.fisheyeLabel) {
      ctx.fillStyle = 'rgba(16, 16, 14, 0.84)';
      ctx.fillRect(18, size - 28, size - 36, 19);
      ctx.fillStyle = '#F2F0E9';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.fisheyeLabel.slice(0, 18), half, size - 18.5);
    }

    ctx.restore();

    // Crisp outer metallic ring
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#E6A23A';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  pickAtClientPoint(clientX: number, clientY: number): ViewportPickResult | null {
    if (!this.currentModelRoot) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.currentModelRoot, true);
    const meshHit = hits.find((h) => (h.object as THREE.Mesh).isMesh);
    if (!meshHit) return null;
    return {
      mesh: meshHit.object as THREE.Mesh,
      faceIndex: meshHit.faceIndex ?? undefined,
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
    };
  }

  private raycastPointer(e: PointerEvent): ViewportPickResult | null {
    const hit = this.pickAtClientPoint(e.clientX, e.clientY);
    if (!hit) return null;
    return {
      ...hit,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey || e.metaKey,
      altKey: e.altKey,
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    if (this.brushModeEnabled && e.button === 0) {
      this.isBrushDragging = true;
      const hit = this.raycastPointer(e);
      if (hit) this.onBrushPaintCallback?.(hit);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.fisheyePointer.x = e.clientX - rect.left;
    this.fisheyePointer.y = e.clientY - rect.top;
    this.fisheyePointer.inside = true;

    const now = performance.now();
    if (this.isBrushDragging && this.brushModeEnabled) {
      if (now - this.lastHoverTime >= 18) {
        this.lastHoverTime = now;
        const hit = this.raycastPointer(e);
        if (hit) this.onBrushPaintCallback?.(hit);
      }
      if (this.fisheyeEnabled) this.requestRender();
      return;
    }

    if (this.hoverTrackingEnabled || this.fisheyeEnabled) {
      if (now - this.lastHoverTime >= 32) {
        this.lastHoverTime = now;
        const hit = this.raycastPointer(e);
        if (this.fisheyeEnabled) {
          this.fisheyeLabel = this.fisheyeLabelResolver ? this.fisheyeLabelResolver(hit) : '';
        }
        if (this.hoverTrackingEnabled) {
          this.onSurfaceHoverCallback?.(hit);
        }
        this.requestRender();
      } else if (this.fisheyeEnabled) {
        this.requestRender();
      }
    }
  };

  private handlePointerLeave = (): void => {
    this.isBrushDragging = false;
    this.fisheyePointer.inside = false;
    this.fisheyeCanvas.style.display = 'none';
    if (this.hoverTrackingEnabled) {
      this.clearOverlayGroup(this.hoverHighlightGroup);
      this.onSurfaceHoverCallback?.(null);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.isBrushDragging) {
      this.isBrushDragging = false;
      return;
    }
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 5) return;

    const hit = this.raycastPointer(e);
    this.onSurfaceClickCallback?.(hit);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.clearOverlayGroup(this.faceHighlightGroup);
    this.clearOverlayGroup(this.hoverHighlightGroup);
    this.clearOverlayGroup(this.creaseOverlayGroup);
    this.clearOverlayGroup(this.slicePlaneGroup);
    this.disposeGridGroup();
    this.fisheyeCanvas.remove();
    this.controls.dispose();
    this.envTexture.dispose();
    this.groundMesh.geometry.dispose();
    (this.groundMesh.material as THREE.Material).dispose();
    this.contactShadowMesh.geometry.dispose();
    const cm = this.contactShadowMesh.material as THREE.MeshBasicMaterial;
    cm.map?.dispose();
    cm.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
