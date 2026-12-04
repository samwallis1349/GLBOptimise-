import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CameraPreset, DisplayMode } from '../engine/types';

export interface ViewportCallbacks {
  onContextLost?: (lost: boolean) => void;
}

const _tmpVec = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();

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
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.04,
      size / 2,
      size / 2,
      size * 0.48
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ViewportController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private resizeObserver: ResizeObserver;

  private gridHelper: THREE.GridHelper;
  private axesHelper: THREE.AxesHelper;
  private contactShadow: THREE.Mesh;
  private envTexture: THREE.Texture;

  private originalGroup: THREE.Group | null = null;
  private originalWireframeGroup: THREE.Group | null = null;
  private retopoGroup: THREE.Group | null = null;
  private quadWireframeGroup: THREE.Group | null = null;
  private boundaryWireframeGroup: THREE.Group | null = null;
  private heatmapGroup: THREE.Group | null = null;

  private originalMaterialsBackup = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private retopoMaterialsBackup = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();

  private clayMaterial: THREE.MeshStandardMaterial;
  private wireBaseMaterial: THREE.MeshStandardMaterial;
  private originalWireMaterial: THREE.MeshBasicMaterial;

  private displayMode: DisplayMode = 'original-material';
  private showWireframeOverlay = false;
  private showGrid = true;
  private showAxes = false;
  private splitRatio = 0.5;

  // Camera framing state
  private defaultCameraPos = new THREE.Vector3(2.8, 2.1, 3.2);
  private defaultTarget = new THREE.Vector3(0, 0.75, 0);
  private modelRadius = 1.5;

  // Smooth camera transition
  private transitionActive = false;
  private transitionTargetPos = new THREE.Vector3();
  private transitionTargetLook = new THREE.Vector3();
  private lastTransitionTime = 0;

  // On-demand render scheduler
  private frameId = 0;
  private resizeFrameId = 0;
  private lastWidth = 0;
  private lastHeight = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;

  private onContextLostHandler: (e: Event) => void;
  private onContextRestoredHandler: () => void;

  constructor(container: HTMLElement, callbacks?: ViewportCallbacks) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a13);
    this.scene.fog = new THREE.Fog(0x060a13, 22, 65);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 250);
    this.camera.position.copy(this.defaultCameraPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Procedural RoomEnvironment studio reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // Calibrated 3-point studio lighting rig
    const hemi = new THREE.HemisphereLight(0xdce6f5, 0x101a2e, 0.75);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.55);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xb8d0f5, 0.78);
    rimLight.position.set(-6, 4.5, -5);
    this.scene.add(rimLight);

    // Studio floor grid & axes (Asset Bench Optimise GLB navy grid)
    this.gridHelper = new THREE.GridHelper(16, 32, 0x263854, 0x111c31);
    this.gridHelper.position.y = 0.001;
    const gridMats = Array.isArray(this.gridHelper.material)
      ? this.gridHelper.material
      : [this.gridHelper.material];
    for (const m of gridMats) {
      m.polygonOffset = true;
      m.polygonOffsetFactor = 1;
      m.polygonOffsetUnits = 1;
    }
    this.scene.add(this.gridHelper);

    this.axesHelper = new THREE.AxesHelper(1.4);
    this.axesHelper.visible = false;
    this.axesHelper.position.y = 0.003;
    this.scene.add(this.axesHelper);

    // Ground contact shadow plane
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = -0.002;
    this.contactShadow.visible = false;
    this.scene.add(this.contactShadow);

    // Inspection materials
    this.clayMaterial = new THREE.MeshStandardMaterial({
      color: 0xc9d2e0,
      roughness: 0.62,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    this.wireBaseMaterial = new THREE.MeshStandardMaterial({
      color: 0x131d30,
      roughness: 0.78,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: 1.2,
      polygonOffsetUnits: 1.2,
    });

    this.originalWireMaterial = new THREE.MeshBasicMaterial({
      color: 0xa5b4c8,
      wireframe: true,
      transparent: true,
      opacity: 0.35,
    });

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.target.copy(this.defaultTarget);
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 120;
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => {
      this.transitionActive = false;
    });

    // Context loss safety
    this.onContextLostHandler = (e: Event) => {
      e.preventDefault();
      callbacks?.onContextLost?.(true);
    };
    this.onContextRestoredHandler = () => {
      callbacks?.onContextLost?.(false);
      this.requestRender();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostHandler);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredHandler);

    // Responsive container resize (deferred to next animation frame to prevent ResizeObserver loops)
    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || this.resizeFrameId !== 0) return;
      this.resizeFrameId = requestAnimationFrame(() => {
        this.resizeFrameId = 0;
        this.handleResize();
      });
    });
    this.resizeObserver.observe(container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.requestRender();
  }

  public setOriginalModel(group: THREE.Group | null): void {
    this.clearOriginal();
    if (!group) {
      this.contactShadow.visible = false;
      this.requestRender();
      return;
    }

    this.originalGroup = group;
    this.originalMaterialsBackup.clear();

    // Build synchronized triangle wireframe overlay for original mesh inspection
    const wireGroup = new THREE.Group();
    wireGroup.name = 'Original_Wireframe_Overlay';
    group.updateMatrixWorld(true);

    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        this.originalMaterialsBackup.set(obj, obj.material);
        const wMesh = new THREE.Mesh(obj.geometry, this.originalWireMaterial);
        wMesh.applyMatrix4(obj.matrixWorld);
        wireGroup.add(wMesh);
      }
    });

    this.originalWireframeGroup = wireGroup;
    this.scene.add(this.originalGroup);
    this.scene.add(this.originalWireframeGroup);

    this.computeFramingFromGroup(group);
    this.applyDisplayVisibility();
    this.setCameraPreset('fit', false);
  }

  public setRetopologyResult(
    retopoGroup: THREE.Group | null,
    quadWireframeGroup: THREE.Group | null,
    boundaryWireframeGroup: THREE.Group | null,
    heatmapGroup: THREE.Group | null
  ): void {
    this.clearRetopo();
    if (!retopoGroup) {
      this.applyDisplayVisibility();
      this.requestRender();
      return;
    }

    this.retopoGroup = retopoGroup;
    this.quadWireframeGroup = quadWireframeGroup;
    this.boundaryWireframeGroup = boundaryWireframeGroup;
    this.heatmapGroup = heatmapGroup;

    this.retopoMaterialsBackup.clear();
    retopoGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        this.retopoMaterialsBackup.set(obj, obj.material);
      }
    });

    this.scene.add(this.retopoGroup);
    if (this.quadWireframeGroup) this.scene.add(this.quadWireframeGroup);
    if (this.boundaryWireframeGroup) this.scene.add(this.boundaryWireframeGroup);
    if (this.heatmapGroup) this.scene.add(this.heatmapGroup);

    this.applyDisplayVisibility();
    this.requestRender();
  }

  public setDisplayMode(mode: DisplayMode): void {
    this.displayMode = mode;
    this.applyDisplayVisibility();
    this.requestRender();
  }

  public setWireframeOverlay(enabled: boolean): void {
    this.showWireframeOverlay = enabled;
    this.applyDisplayVisibility();
    this.requestRender();
  }

  public setGridVisible(visible: boolean): void {
    this.showGrid = visible;
    this.gridHelper.visible = visible;
    this.requestRender();
  }

  public setAxesVisible(visible: boolean): void {
    this.showAxes = visible;
    this.axesHelper.visible = visible;
    this.requestRender();
  }

  public setSplitRatio(ratio: number): void {
    this.splitRatio = THREE.MathUtils.clamp(ratio, 0.04, 0.96);
    this.requestRender();
  }

  public notifyHeatmapUpdated(): void {
    this.requestRender();
  }

  public setCameraPreset(preset: CameraPreset, animate = true): void {
    const dist = Math.max(this.modelRadius * 2.55, 0.6);
    const target = this.defaultTarget.clone();
    const pos = new THREE.Vector3();

    switch (preset) {
      case 'front':
        pos.set(target.x, target.y, target.z + dist);
        break;
      case 'side':
        pos.set(target.x + dist, target.y, target.z);
        break;
      case 'top':
        pos.set(target.x, target.y + dist, target.z + 0.001);
        break;
      case 'perspective':
      case 'fit':
      case 'reset':
      default:
        pos.set(
          target.x + dist * 0.68,
          target.y + dist * 0.44,
          target.z + dist * 0.72
        );
        break;
    }

    if (!animate || this.isSoftwareGl) {
      this.transitionActive = false;
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this.requestRender();
      return;
    }

    this.transitionTargetPos.copy(pos);
    this.transitionTargetLook.copy(target);
    this.transitionActive = true;
    this.lastTransitionTime = performance.now();
    this.requestRender();
  }

  private computeFramingFromGroup(group: THREE.Group): void {
    group.updateMatrixWorld(true);
    _tmpBox.setFromObject(group);
    if (_tmpBox.isEmpty()) return;

    _tmpBox.getSize(_tmpSize);
    _tmpBox.getCenter(_tmpCenter);

    const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z, 0.2);
    this.modelRadius = maxDim * 0.62;
    this.defaultTarget.copy(_tmpCenter);

    const dist = Math.max(this.modelRadius * 2.55, 0.6);
    this.defaultCameraPos.set(
      _tmpCenter.x + dist * 0.68,
      _tmpCenter.y + dist * 0.44,
      _tmpCenter.z + dist * 0.72
    );

    // Scale grid & contact shadow harmoniously to the loaded model scale
    const shadowSpan = Math.max(_tmpSize.x, _tmpSize.z, 0.5) * 1.65;
    this.contactShadow.scale.set(shadowSpan / 3.2, shadowSpan / 3.2, 1);
    this.contactShadow.position.set(_tmpCenter.x, _tmpBox.min.y - 0.002, _tmpCenter.z);
    this.contactShadow.visible = true;

    const gridScale = Math.max(0.25, maxDim * 0.6);
    this.gridHelper.scale.setScalar(gridScale);
    this.gridHelper.position.y = _tmpBox.min.y - 0.001;
    this.axesHelper.scale.setScalar(Math.max(0.25, maxDim * 0.45));
    this.axesHelper.position.y = _tmpBox.min.y + 0.002;

    this.camera.near = Math.max(0.002, maxDim * 0.002);
    this.camera.far = Math.max(80, maxDim * 60);
    this.camera.updateProjectionMatrix();
  }

  private restoreOriginalMaterials(): void {
    for (const [mesh, mat] of this.originalMaterialsBackup.entries()) {
      mesh.material = mat;
    }
  }

  private restoreRetopoMaterials(): void {
    for (const [mesh, mat] of this.retopoMaterialsBackup.entries()) {
      mesh.material = mat;
    }
  }

  private setGroupMaterial(group: THREE.Group | null, mat: THREE.Material): void {
    if (!group) return;
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = mat;
      }
    });
  }

  private applyDisplayVisibility(): void {
    const hasRetopo = Boolean(this.retopoGroup);

    // Hide everything by default, then enable explicitly for active mode
    if (this.originalGroup) this.originalGroup.visible = false;
    if (this.originalWireframeGroup) this.originalWireframeGroup.visible = false;
    if (this.retopoGroup) this.retopoGroup.visible = false;
    if (this.quadWireframeGroup) this.quadWireframeGroup.visible = false;
    if (this.boundaryWireframeGroup) this.boundaryWireframeGroup.visible = false;
    if (this.heatmapGroup) this.heatmapGroup.visible = false;

    this.restoreOriginalMaterials();
    this.restoreRetopoMaterials();

    const effectiveMode: DisplayMode =
      !hasRetopo &&
      (this.displayMode === 'retopo-shaded' ||
        this.displayMode === 'retopo-wireframe' ||
        this.displayMode === 'comparison' ||
        this.displayMode === 'deviation-heatmap')
        ? 'original-material'
        : this.displayMode;

    switch (effectiveMode) {
      case 'original-material':
        if (this.originalGroup) this.originalGroup.visible = true;
        if (this.originalWireframeGroup) {
          this.originalWireframeGroup.visible = this.showWireframeOverlay;
        }
        break;

      case 'original-wireframe':
        if (this.originalGroup) {
          this.originalGroup.visible = true;
          this.setGroupMaterial(this.originalGroup, this.wireBaseMaterial);
        }
        if (this.originalWireframeGroup) this.originalWireframeGroup.visible = true;
        break;

      case 'retopo-shaded':
        if (this.retopoGroup) this.retopoGroup.visible = true;
        if (this.quadWireframeGroup) {
          this.quadWireframeGroup.visible = this.showWireframeOverlay;
        }
        if (this.boundaryWireframeGroup) {
          this.boundaryWireframeGroup.visible = this.showWireframeOverlay;
        }
        break;

      case 'retopo-wireframe':
        if (this.retopoGroup) {
          this.retopoGroup.visible = true;
          this.setGroupMaterial(this.retopoGroup, this.wireBaseMaterial);
        }
        if (this.quadWireframeGroup) this.quadWireframeGroup.visible = true;
        if (this.boundaryWireframeGroup) this.boundaryWireframeGroup.visible = true;
        break;

      case 'solid-clay':
        if (hasRetopo && this.retopoGroup) {
          this.retopoGroup.visible = true;
          this.setGroupMaterial(this.retopoGroup, this.clayMaterial);
          if (this.quadWireframeGroup) {
            this.quadWireframeGroup.visible = this.showWireframeOverlay;
          }
        } else if (this.originalGroup) {
          this.originalGroup.visible = true;
          this.setGroupMaterial(this.originalGroup, this.clayMaterial);
          if (this.originalWireframeGroup) {
            this.originalWireframeGroup.visible = this.showWireframeOverlay;
          }
        }
        break;

      case 'deviation-heatmap':
        if (this.heatmapGroup) this.heatmapGroup.visible = true;
        if (this.quadWireframeGroup) {
          this.quadWireframeGroup.visible = this.showWireframeOverlay;
        }
        break;

      case 'comparison':
        // Rendered via dual-pass scissor split inside renderFrame()
        break;
    }
  }

  private renderFrame(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    if (this.displayMode === 'comparison' && this.originalGroup && this.retopoGroup) {
      const splitX = Math.floor(width * this.splitRatio);

      this.renderer.setScissorTest(true);
      this.renderer.setViewport(0, 0, width, height);

      // Left pass: Original model
      this.renderer.setScissor(0, 0, splitX, height);
      this.restoreOriginalMaterials();
      this.originalGroup.visible = true;
      if (this.originalWireframeGroup) {
        this.originalWireframeGroup.visible = this.showWireframeOverlay;
      }
      this.retopoGroup.visible = false;
      if (this.quadWireframeGroup) this.quadWireframeGroup.visible = false;
      if (this.boundaryWireframeGroup) this.boundaryWireframeGroup.visible = false;
      if (this.heatmapGroup) this.heatmapGroup.visible = false;
      this.renderer.render(this.scene, this.camera);

      // Right pass: Retopologised quad model (with crisp quad wireframe overlay)
      this.renderer.setScissor(splitX, 0, width - splitX, height);
      this.originalGroup.visible = false;
      if (this.originalWireframeGroup) this.originalWireframeGroup.visible = false;
      this.restoreRetopoMaterials();
      this.retopoGroup.visible = true;
      if (this.quadWireframeGroup) this.quadWireframeGroup.visible = true;
      if (this.boundaryWireframeGroup) this.boundaryWireframeGroup.visible = true;
      this.renderer.render(this.scene, this.camera);

      this.renderer.setScissorTest(false);
    } else {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, width, height);
      this.renderer.render(this.scene, this.camera);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 64);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = window.setTimeout(cb, 64);
    }
  }

  public requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;

      // Advance damped camera transition if active
      let keepAnimating = false;
      if (this.transitionActive) {
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTransitionTime) / 1000));
        this.lastTransitionTime = now;
        const lambda = 10;

        this.camera.position.x = THREE.MathUtils.damp(
          this.camera.position.x,
          this.transitionTargetPos.x,
          lambda,
          dt
        );
        this.camera.position.y = THREE.MathUtils.damp(
          this.camera.position.y,
          this.transitionTargetPos.y,
          lambda,
          dt
        );
        this.camera.position.z = THREE.MathUtils.damp(
          this.camera.position.z,
          this.transitionTargetPos.z,
          lambda,
          dt
        );

        this.controls.target.x = THREE.MathUtils.damp(
          this.controls.target.x,
          this.transitionTargetLook.x,
          lambda,
          dt
        );
        this.controls.target.y = THREE.MathUtils.damp(
          this.controls.target.y,
          this.transitionTargetLook.y,
          lambda,
          dt
        );
        this.controls.target.z = THREE.MathUtils.damp(
          this.controls.target.z,
          this.transitionTargetLook.z,
          lambda,
          dt
        );

        _tmpVec.subVectors(this.camera.position, this.transitionTargetPos);
        const posDist = _tmpVec.length();
        _tmpVec.subVectors(this.controls.target, this.transitionTargetLook);
        const tgtDist = _tmpVec.length();

        if (posDist < 0.004 && tgtDist < 0.004) {
          this.camera.position.copy(this.transitionTargetPos);
          this.controls.target.copy(this.transitionTargetLook);
          this.transitionActive = false;
        } else {
          keepAnimating = true;
        }
      }

      if (this.controls.enableDamping) {
        this.controls.update();
      } else {
        this.camera.lookAt(this.controls.target);
      }

      this.renderFrame();

      const done = () => {
        if (this.disposed) return;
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

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    if (width === this.lastWidth && height === this.lastHeight) return;
    this.lastWidth = width;
    this.lastHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  }

  private clearOriginal(): void {
    if (this.originalGroup) {
      this.scene.remove(this.originalGroup);
      disposeObjectResources(this.originalGroup);
      this.originalGroup = null;
    }
    if (this.originalWireframeGroup) {
      this.scene.remove(this.originalWireframeGroup);
      // Geometries were shared with originalGroup (already disposed), material is shared class field
      this.originalWireframeGroup = null;
    }
    this.originalMaterialsBackup.clear();
  }

  private clearRetopo(): void {
    if (this.retopoGroup) {
      this.scene.remove(this.retopoGroup);
      disposeObjectResources(this.retopoGroup);
      this.retopoGroup = null;
    }
    if (this.quadWireframeGroup) {
      this.scene.remove(this.quadWireframeGroup);
      disposeObjectResources(this.quadWireframeGroup);
      this.quadWireframeGroup = null;
    }
    if (this.boundaryWireframeGroup) {
      this.scene.remove(this.boundaryWireframeGroup);
      disposeObjectResources(this.boundaryWireframeGroup);
      this.boundaryWireframeGroup = null;
    }
    if (this.heatmapGroup) {
      this.scene.remove(this.heatmapGroup);
      disposeObjectResources(this.heatmapGroup);
      this.heatmapGroup = null;
    }
    this.retopoMaterialsBackup.clear();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    cancelAnimationFrame(this.resizeFrameId);
    this.resizeFrameId = 0;
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostHandler);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.onContextRestoredHandler
    );

    this.clearOriginal();
    this.clearRetopo();

    this.clayMaterial.dispose();
    this.wireBaseMaterial.dispose();
    this.originalWireMaterial.dispose();
    this.envTexture.dispose();
    this.contactShadow.geometry.dispose();
    if (this.contactShadow.material instanceof THREE.MeshBasicMaterial) {
      this.contactShadow.material.map?.dispose();
      this.contactShadow.material.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

function disposeObjectResources(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        materials.add(m);
        for (const val of Object.values(m)) {
          if (val instanceof THREE.Texture) {
            textures.add(val);
          }
        }
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
}
