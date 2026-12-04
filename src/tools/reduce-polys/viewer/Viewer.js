import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { disposeModel } from './disposeModel.js';

/**
 * A self-contained Three.js preview: one per result card. Original and
 * Optimised viewers are each configured identically (camera, lighting,
 * neutral studio background) so a side-by-side comparison is meaningful.
 */
export class Viewer {
  constructor(container) {
    this.container = container;
    this.currentModel = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
    this.camera.position.set(2, 1.6, 2.4);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 200;

    this._setupLighting();

    this._resizeObserver = new ResizeObserver(() => this._onResize());
    this._resizeObserver.observe(container);
    this._onResize();

    this._running = true;
    this._animate();
  }

  _setupLighting() {
    // Strictly white lights on a black background. Beyond matching the
    // theme, neutral lighting is the correct choice for an inspection tool:
    // a tinted rig would misrepresent the colour of the user's textures.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.9);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 6, 4);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xffffff, 0.6);
    fill.position.set(-5, 2, -3);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.5);
    rim.position.set(-2, 3, 5);
    this.scene.add(rim);
  }

  _onResize() {
    const { clientWidth, clientHeight } = this.container;
    if (!clientWidth || !clientHeight) return;
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight, false);
  }

  _animate() {
    if (!this._running) return;
    requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /** Replaces the current preview model, disposing the previous one. */
  setModel(object3d) {
    this.clear();
    this.currentModel = object3d;
    this.scene.add(object3d);
    this.autoFrame(object3d);
    // Re-apply the current display mode to the new model.
    if (this._wireframeMode && this._wireframeMode !== 'solid') {
      this.setWireframeMode(this._wireframeMode);
    }
  }

  clear() {
    this._removeWireframeOverlay();
    if (this.currentModel) {
      this.scene.remove(this.currentModel);
      disposeModel(this.currentModel);
      this.currentModel = null;
    }
  }

  // ---------------------------------------------------------------------
  // Display controls. Additive — the tools that only need a plain preview
  // never call these and are unaffected.
  // ---------------------------------------------------------------------

  /**
   * @param {'solid'|'wireframe'|'both'} mode
   * 1 Dec 2026 (user: "make wireframe preview work"): the lines were a frozen copy of each mesh's rest-pose geometry,
   * so on rigged/animated models (the sample Guardian, BenchBot) they sat off the posed body and never moved. Now each
   * mesh gets a wireframe twin as its child, sharing its geometry and (for skinned meshes) its skeleton, so the lines
   * follow the pose and the animation exactly. Wireframe-only hides the model's own materials, not the mesh (a hidden
   * mesh would hide its twin too).
   */
  setWireframeMode(mode) {
    this._wireframeMode = mode;
    this._removeWireframeOverlay();
    if (!this.currentModel) return;
    if (mode === 'solid') return;

    const wireMat = new THREE.MeshBasicMaterial({
      color: mode === 'wireframe' ? 0xffb547 : 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: mode === 'wireframe' ? 0.95 : 0.28,
      depthTest: mode !== 'wireframe', // pure wireframe shows every edge; "both" keeps to the visible surface
      depthWrite: false,
      toneMapped: false,
    });
    const meshes = [];
    this.currentModel.traverse((node) => { if (node.isMesh && node.geometry && node.name !== '__wire') meshes.push(node); });
    this._hiddenMaterials = new Set();
    this._wireTwins = [];
    for (const node of meshes) {
      let twin;
      if (node.isSkinnedMesh) {
        twin = new THREE.SkinnedMesh(node.geometry, wireMat);
        twin.bind(node.skeleton, node.bindMatrix);
        twin.bindMode = node.bindMode;
      } else {
        twin = new THREE.Mesh(node.geometry, wireMat);
      }
      twin.name = '__wire';
      twin.frustumCulled = false;
      twin.renderOrder = 1000;
      node.add(twin); // identity local transform: the same world matrix as the mesh it outlines
      this._wireTwins.push(twin);
      if (mode === 'wireframe') {
        for (const m of [].concat(node.material)) if (m && m.visible) { m.visible = false; this._hiddenMaterials.add(m); }
      }
    }
    this._wireMaterial = wireMat;
  }

  _removeWireframeOverlay() {
    for (const twin of this._wireTwins ?? []) twin.parent?.remove(twin); // geometry is the mesh's own: not disposed
    this._wireTwins = [];
    for (const m of this._hiddenMaterials ?? []) m.visible = true;
    this._hiddenMaterials = new Set();
    this._wireMaterial?.dispose();
    this._wireMaterial = null;
  }

  setGridVisible(visible) {
    if (visible && !this._grid) {
      const size = this._frameRadius ? this._frameRadius * 8 : 10;
      this._grid = new THREE.GridHelper(size, 20, 0xffb547, 0xffffff);
      this._grid.material.transparent = true;
      this._grid.material.opacity = 0.14;
      if (this._frameCenter) this._grid.position.y = this._frameCenter.y - (this._frameRadius || 0);
      this.scene.add(this._grid);
    } else if (!visible && this._grid) {
      this.scene.remove(this._grid);
      this._grid.geometry.dispose();
      this._grid.material.dispose();
      this._grid = null;
    }
  }

  /** Re-frames the current model. */
  resetCamera() {
    if (this.currentModel) this.autoFrame(this.currentModel);
  }

  /** Copies this viewer's camera pose onto another viewer. */
  copyCameraTo(other) {
    if (!other || other === this) return;
    other.camera.position.copy(this.camera.position);
    other.camera.quaternion.copy(this.camera.quaternion);
    other.camera.near = this.camera.near;
    other.camera.far = this.camera.far;
    other.camera.updateProjectionMatrix();
    other.controls.target.copy(this.controls.target);
    other.controls.update();
  }

  onControlsChange(callback) {
    this.controls.addEventListener('change', callback);
    return () => this.controls.removeEventListener('change', callback);
  }

  /** Frames the camera/controls target to fit the given object's bounding sphere. */
  autoFrame(object3d) {
    const box = new THREE.Box3().setFromObject(object3d);
    if (box.isEmpty()) return;

    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const center = sphere.center;
    const radius = Math.max(sphere.radius, 0.001);
    this._frameCenter = center.clone();
    this._frameRadius = radius;

    const fovRad = (this.camera.fov * Math.PI) / 180;
    const distance = (radius / Math.sin(fovRad / 2)) * 1.35;

    const direction = new THREE.Vector3(1, 0.65, 1).normalize();
    this.camera.position.copy(center.clone().add(direction.multiplyScalar(distance)));
    this.camera.near = Math.max(distance / 100, 0.001);
    this.camera.far = distance * 100;
    this.camera.updateProjectionMatrix();

    this.controls.target.copy(center);
    this.controls.update();
  }

  dispose() {
    this._running = false;
    this.clear();
    this._resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
