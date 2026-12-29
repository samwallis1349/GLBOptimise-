import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { CollisionDebugOverlay } from './collisions.js';

/**
 * Interactive 3D studio viewport for Character Equipment Animator.
 * Features:
 *  - Alpha WebGLRenderer over AssetBench slate-blue studio radial gradient
 *  - Soft shadows + subtle ground grid
 *  - Synced top-left 3D XYZ orientation cube gizmo
 *  - Interactive amber rig point markers + glowing connecting bone lines
 *  - Three.js TransformControls 3D RGB movement gizmo on selected rig point
 *  - Click-on-mesh raycasting to place new rig points directly on equipment
 *  - Visual attachment socket marker + optional character SkeletonHelper
 */
export class EquipmentViewport {
  constructor(containerEl, axisCanvasEl, callbacks = {}) {
    this.container = containerEl;
    this.axisCanvas = axisCanvasEl;
    this.callbacks = callbacks;

    this.disposed = false;
    this.addPointMode = false;
    this.gizmoMode = 'rig'; // 'rig' | 'move' | 'rotate' | 'scale'
    this.objectSelected = false; // Object-only selection mode (hides rig clutter, highlights equipment, enables direct drag)
    this.showRigOverlay = true;
    this.showAttachmentMarker = true;
    this.showCharacterSkeleton = false;
    this.showCollisions = false;
    this.showGrid = true;

    this.characterRoot = null;
    this.socketGroup = null;
    this.equipmentContainer = null;
    this.rigPoints = [];
    this.selectedPointId = null;

    // Scene
    this.scene = new THREE.Scene();

    // Camera
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 200);
    this.camera.position.set(1.35, 1.35, 2.35);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'cea-canvas';
    this.container.appendChild(this.renderer.domElement);

    // Studio 3-point + hemisphere lighting
    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x1b2032, 1.25);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5e4, 2.25);
    key.position.set(3.2, 5.2, 3.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.2;
    key.shadow.camera.far = 16;
    const d = 2.6;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x88aeff, 0.85);
    fill.position.set(-4.0, 2.5, 1.5);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffba42, 0.95);
    rim.position.set(-2.2, 3.2, -4.0);
    this.scene.add(rim);

    // Subtle ground grid + contact shadow catcher
    this.gridHelper = new THREE.GridHelper(10, 24, 0x5c6f9c, 0x3b486b);
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.34;
    this.gridHelper.position.y = 0.001;
    this.scene.add(this.gridHelper);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.ShadowMaterial({ opacity: 0.28 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.92, 0);
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 18;
    this.controls.update();

    // TransformControls 3D movement gizmo for selected rig point
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setMode('translate');
    this.transformControls.setSize(0.55);
    this.transformControls.setSpace('local');
    this.transformHelper = this.transformControls.getHelper();
    this.transformHelper.userData.isViewportHelper = true;
    this.scene.add(this.transformHelper);

    // Proxy object positioned in world space at the selected rig point
    this.gizmoProxy = new THREE.Object3D();
    this.gizmoProxy.name = 'AB_Gizmo_Proxy';
    this.gizmoProxy.userData.isViewportHelper = true;
    this.scene.add(this.gizmoProxy);
    this.cleanView = false;
    this.extraOverlays = []; // overlays added by the page, hidden in clean view too

    this._draggingGizmo = false;
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this._draggingGizmo = e.value;
      this.controls.enabled = !e.value;
      if (!e.value) {
        if (this.gizmoMode === 'rig' && this.selectedPointId) {
          this.callbacks.onRigPointDragEnd?.(this.selectedPointId);
        } else if (this.gizmoMode !== 'rig' && this.socketGroup) {
          this.callbacks.onEquipmentGizmoEnd?.();
        }
      }
    });

    this.transformControls.addEventListener('objectChange', () => {
      if (!this._draggingGizmo) return;
      if (this.gizmoMode !== 'rig' && this.socketGroup) {
        if (this.gizmoMode === 'scale') {
          const s = this.socketGroup.scale;
          const avg = Math.max(0.02, (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3);
          this.socketGroup.scale.setScalar(avg);
        }
        this.socketGroup.updateMatrixWorld(true);
        this.callbacks.onEquipmentGizmoChange?.(this.socketGroup);
        return;
      }
      if (!this.selectedPointId) return;
      const pt = this.rigPoints.find((p) => p.id === this.selectedPointId);
      const refSpace = this._getRigReferenceObject();
      if (!pt || !refSpace) return;
      refSpace.updateMatrixWorld(true);
      const localPos = refSpace.worldToLocal(this.gizmoProxy.position.clone());
      pt.position.copy(localPos);
      this._updateRigMarkersGeometry();
      this.callbacks.onRigPointMoved?.(pt.id, pt.position.clone());
    });

    // Rig point overlay group (reparented inside equipment socket or standalone equipment)
    this.rigOverlayGroup = new THREE.Group();
    this.rigOverlayGroup.name = 'AB_Rig_Overlay';
    this.rigOverlayGroup.userData.isViewportHelper = true;

    this.attachmentMarkerGroup = this._createAttachmentMarker();
    this.attachmentMarkerGroup.userData.isViewportHelper = true;

    // Placement hover preview dot when Add Rig Point mode is active
    this.hoverMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd15c, transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.hoverMarker.renderOrder = 20;
    this.hoverMarker.visible = false;
    this.hoverMarker.userData.isViewportHelper = true;
    this.scene.add(this.hoverMarker);

    this.pointMeshes = new Map();
    this.boneLineObj = null;
    this.skelHelper = null;

    // Live wireframe overlay for character body collision capsules & equipment probes
    this.collisionOverlay = new CollisionDebugOverlay();
    this.scene.add(this.collisionOverlay.group);

    // Amber bounding-box selection highlight shown around the equipment when selected
    this.selectionBoxHelper = null;

    // Direct screen-plane drag state when dragging the selected equipment object directly
    this._directDrag = {
      active: false,
      plane: new THREE.Plane(),
      startHitWorld: new THREE.Vector3(),
      startSocketWorld: new THREE.Vector3(),
      tmpHit: new THREE.Vector3(),
    };

    // Pointer raycasting for clicking equipment, rig points, or placing new points
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._pointerDownPos = { x: 0, y: 0 };

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);

    const dom = this.renderer.domElement;
    // Capture phase on pointerdown so direct object dragging preempts OrbitControls cleanly
    dom.addEventListener('pointerdown', this._onPointerDown, true);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointerup', this._onPointerUp);

    // Axis orientation cube 2D overlay context
    this._axisCtx = this.axisCanvas ? this.axisCanvas.getContext('2d') : null;

    // Resize observer
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.container);
    this.resize();

    // Render loop (deferred via rAF so constructor completes before first onFrame callback)
    this._clock = new THREE.Clock();
    this._tick = this._tick.bind(this);
    this._raf = requestAnimationFrame(this._tick);
  }

  _createAttachmentMarker() {
    const group = new THREE.Group();
    group.name = 'AB_Attachment_Marker';
    const ringGeo = new THREE.RingGeometry(0.032, 0.044, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffb82e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.renderOrder = 8;

    const ring2 = ring.clone();
    ring2.rotation.y = Math.PI / 2;

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
    );
    core.renderOrder = 9;
    group.add(ring, ring2, core);
    return group;
  }

  _getRigReferenceObject() {
    return this.socketGroup || this.equipmentContainer || null;
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setCharacter(characterRoot) {
    if (this.characterRoot && this.characterRoot.parent === this.scene) {
      this.scene.remove(this.characterRoot);
    }
    if (this.skelHelper) {
      this.scene.remove(this.skelHelper);
      this.skelHelper.dispose?.();
      this.skelHelper = null;
    }

    this.characterRoot = characterRoot;
    if (characterRoot) {
      characterRoot.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.scene.add(characterRoot);
      this._rebuildSkeletonHelper();
    }
  }

  _rebuildSkeletonHelper() {
    if (this.skelHelper) {
      this.scene.remove(this.skelHelper);
      this.skelHelper.dispose?.();
      this.skelHelper = null;
    }
    if (!this.characterRoot) return;
    let hasBone = false;
    this.characterRoot.traverse((o) => { if (o.isBone) hasBone = true; });
    if (hasBone) {
      this.skelHelper = new THREE.SkeletonHelper(this.characterRoot);
      this.skelHelper.visible = this.showCharacterSkeleton;
      this.skelHelper.userData.isViewportHelper = true;
      this.scene.add(this.skelHelper);
    }
  }

  setEquipmentAttachment(socketGroup, equipmentContainer, standalone = false) {
    // Detach overlays safely before swapping
    this.rigOverlayGroup.parent?.remove(this.rigOverlayGroup);
    this.attachmentMarkerGroup.parent?.remove(this.attachmentMarkerGroup);

    if (this.equipmentContainer && this.equipmentContainer.parent === this.scene) {
      this.scene.remove(this.equipmentContainer);
    }

    this.socketGroup = socketGroup;
    this.equipmentContainer = equipmentContainer;

    if (standalone && equipmentContainer) {
      this.scene.add(equipmentContainer);
    }

    const ref = this._getRigReferenceObject();
    if (ref) {
      ref.add(this.rigOverlayGroup);
      if (socketGroup) {
        socketGroup.add(this.attachmentMarkerGroup);
        this.attachmentMarkerGroup.visible = this.showAttachmentMarker;
      }
    }
    this._rebuildSelectionHelper();
    this.syncRigPoints(this.rigPoints, this.selectedPointId);
  }

  _rebuildSelectionHelper() {
    if (this.selectionBoxHelper) {
      this.scene.remove(this.selectionBoxHelper);
      this.selectionBoxHelper.geometry?.dispose?.();
      this.selectionBoxHelper.material?.dispose?.();
      this.selectionBoxHelper = null;
    }
    if (!this.equipmentContainer) return;
    this.selectionBoxHelper = new THREE.BoxHelper(this.equipmentContainer, 0xffc845);
    this.selectionBoxHelper.material.transparent = true;
    this.selectionBoxHelper.material.opacity = 0.85;
    this.selectionBoxHelper.visible = this.objectSelected;
    this.selectionBoxHelper.userData.isViewportHelper = true;
    this.scene.add(this.selectionBoxHelper);
  }

  isDraggingEquipment() {
    return (this._draggingGizmo && this.gizmoMode !== 'rig') || this._directDrag.active;
  }

  setObjectSelected(selected, preferredMode = 'move') {
    const next = !!selected && !!this.socketGroup;
    this.objectSelected = next;
    if (next) {
      if (this.addPointMode) this.setAddPointMode(false);
      this.gizmoMode = ['move', 'rotate', 'scale'].includes(preferredMode) ? preferredMode : 'move';
      this.rigOverlayGroup.visible = false; // Hide rig-point clutter so ONLY the equipment object is active
    } else {
      this.gizmoMode = 'rig';
      this.rigOverlayGroup.visible = this.showRigOverlay;
    }
    if (this.selectionBoxHelper) {
      this.selectionBoxHelper.visible = this.objectSelected;
    }
    this._attachGizmoToSelected();
    this.renderer.domElement.style.cursor = this.objectSelected ? 'move' : (this.addPointMode ? 'crosshair' : 'grab');
  }

  setGizmoMode(mode = 'rig') {
    const valid = ['rig', 'move', 'rotate', 'scale'].includes(mode) ? mode : 'rig';
    this.gizmoMode = valid;
    this.objectSelected = valid !== 'rig' && !!this.socketGroup;
    if (valid !== 'rig' && this.addPointMode) {
      this.setAddPointMode(false);
    }
    this.rigOverlayGroup.visible = this.objectSelected ? false : this.showRigOverlay;
    if (this.selectionBoxHelper) {
      this.selectionBoxHelper.visible = this.objectSelected;
    }
    this.renderer.domElement.style.cursor = this.objectSelected ? 'move' : (this.addPointMode ? 'crosshair' : 'grab');
    this._attachGizmoToSelected();
  }

  setAddPointMode(enabled) {
    this.addPointMode = !!enabled;
    this.renderer.domElement.style.cursor = this.addPointMode ? 'crosshair' : (this.objectSelected ? 'move' : 'grab');
    if (!this.addPointMode) this.hoverMarker.visible = false;
    if (this.addPointMode && (this.gizmoMode !== 'rig' || this.objectSelected)) {
      this.objectSelected = false;
      this.gizmoMode = 'rig';
      this.rigOverlayGroup.visible = this.showRigOverlay;
      if (this.selectionBoxHelper) this.selectionBoxHelper.visible = false;
      this._attachGizmoToSelected();
    }
  }

  setVisibilityOptions({ showRigOverlay, showAttachmentMarker, showCharacterSkeleton, showCollisions, showGrid } = {}) {
    if (showRigOverlay !== undefined) {
      this.showRigOverlay = showRigOverlay;
      this.rigOverlayGroup.visible = showRigOverlay;
      if (!showRigOverlay) this.transformControls.detach();
      else this._attachGizmoToSelected();
    }
    if (showAttachmentMarker !== undefined) {
      this.showAttachmentMarker = showAttachmentMarker;
      this.attachmentMarkerGroup.visible = showAttachmentMarker;
    }
    if (showCharacterSkeleton !== undefined) {
      this.showCharacterSkeleton = showCharacterSkeleton;
      if (this.skelHelper) this.skelHelper.visible = showCharacterSkeleton;
    }
    if (showCollisions !== undefined) {
      this.showCollisions = showCollisions;
      this.collisionOverlay?.setVisible(showCollisions);
    }
    if (showGrid !== undefined) {
      this.showGrid = showGrid;
      this.gridHelper.visible = showGrid;
    }
  }

  rebuildCollisionOverlay(bodyColliders, equipProbes) {
    this.collisionOverlay?.rebuild(bodyColliders, equipProbes);
    this.collisionOverlay?.setVisible(this.showCollisions);
  }

  updateCollisionOverlay(bodyColliders, rig, equipProbes, contacts, activeSlot) {
    this.collisionOverlay?.update(bodyColliders, rig, equipProbes, contacts, activeSlot);
  }

  syncRigPoints(rigPoints = [], selectedPointId = null) {
    this.rigPoints = rigPoints;
    this.selectedPointId = selectedPointId;

    // Dispose previous markers
    while (this.rigOverlayGroup.children.length) {
      const child = this.rigOverlayGroup.children.pop();
      child.traverse((o) => {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
    }
    this.pointMeshes.clear();
    this.boneLineObj = null;

    if (!rigPoints.length) {
      this.transformControls.detach();
      return;
    }

    // Scale marker sphere radius nicely relative to equipment size
    let radius = 0.022;
    if (this.equipmentContainer) {
      const box = new THREE.Box3().setFromObject(this.equipmentContainer);
      if (!box.isEmpty()) {
        const ref = this._getRigReferenceObject();
        const ws = new THREE.Vector3(1, 1, 1);
        ref?.getWorldScale(ws);
        const avgS = Math.max(0.01, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);
        const worldMax = Math.max(...box.getSize(new THREE.Vector3()).toArray());
        radius = THREE.MathUtils.clamp((worldMax / avgS) * 0.044, 0.01, 0.06);
      }
    }

    const sphereGeo = new THREE.SphereGeometry(radius, 16, 16);
    const haloGeo = new THREE.SphereGeometry(radius * 1.75, 16, 16);

    for (let i = 0; i < rigPoints.length; i++) {
      const pt = rigPoints[i];
      const isSelected = pt.id === selectedPointId;
      const isRoot = i === 0 || !pt.parentId;

      const mat = new THREE.MeshBasicMaterial({
        color: isSelected ? 0xfff0a8 : (isRoot ? 0xff9f1a : 0xffbe3b),
        depthTest: false,
      });
      const mesh = new THREE.Mesh(sphereGeo.clone(), mat);
      mesh.position.copy(pt.position);
      mesh.renderOrder = 15;
      mesh.userData = { isViewportHelper: true, rigPointId: pt.id };

      const haloMat = new THREE.MeshBasicMaterial({
        color: isSelected ? 0xffc83d : 0xff9d1c,
        transparent: true,
        opacity: isSelected ? 0.45 : 0.22,
        depthTest: false,
      });
      const halo = new THREE.Mesh(haloGeo.clone(), haloMat);
      halo.renderOrder = 14;
      halo.userData = { isViewportHelper: true, rigPointId: pt.id };
      mesh.add(halo);

      this.rigOverlayGroup.add(mesh);
      this.pointMeshes.set(pt.id, mesh);
    }

    sphereGeo.dispose();
    haloGeo.dispose();

    // Connecting bone lines
    const lineGeo = new THREE.BufferGeometry();
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xffc842,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    this.boneLineObj = new THREE.LineSegments(lineGeo, lineMat);
    this.boneLineObj.renderOrder = 12;
    this.boneLineObj.userData.isViewportHelper = true;
    this.rigOverlayGroup.add(this.boneLineObj);

    this._updateRigMarkersGeometry();
    this.rigOverlayGroup.visible = this.showRigOverlay;
    this._attachGizmoToSelected();
  }

  _updateRigMarkersGeometry() {
    const byId = new Map();
    for (const pt of this.rigPoints) {
      byId.set(pt.id, pt);
      const mesh = this.pointMeshes.get(pt.id);
      if (mesh) mesh.position.copy(pt.position);
    }

    if (this.boneLineObj) {
      const positions = [];
      for (const pt of this.rigPoints) {
        if (pt.parentId && byId.has(pt.parentId)) {
          const parent = byId.get(pt.parentId);
          positions.push(parent.position.x, parent.position.y, parent.position.z);
          positions.push(pt.position.x, pt.position.y, pt.position.z);
        }
      }
      this.boneLineObj.geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
      );
      this.boneLineObj.geometry.computeBoundingSphere();
    }
  }

  _attachGizmoToSelected() {
    // Equipment Move / Rotate / Scale gizmo directly attached to the equipment socket
    if (this.gizmoMode !== 'rig') {
      if (!this.socketGroup) {
        this.transformControls.detach();
        return;
      }
      const tcMode = this.gizmoMode === 'move' ? 'translate' : this.gizmoMode;
      this.transformControls.setMode(tcMode);
      this.transformControls.setSize(this.gizmoMode === 'rotate' ? 0.78 : 0.7);
      this.transformControls.setSpace('local');
      this.transformControls.attach(this.socketGroup);
      return;
    }

    // Rig point translate gizmo
    if (!this.showRigOverlay || !this.selectedPointId || !this._getRigReferenceObject()) {
      this.transformControls.detach();
      return;
    }
    const pt = this.rigPoints.find((p) => p.id === this.selectedPointId);
    if (!pt || pt.fromExistingSkeleton) {
      this.transformControls.detach();
      return;
    }
    this.transformControls.setMode('translate');
    this.transformControls.setSize(0.55);
    this.transformControls.setSpace('local');
    this._syncGizmoProxyPosition();
    this.transformControls.attach(this.gizmoProxy);
  }

  _syncGizmoProxyPosition() {
    if (this._draggingGizmo || this.gizmoMode !== 'rig' || !this.selectedPointId) return;
    const pt = this.rigPoints.find((p) => p.id === this.selectedPointId);
    const ref = this._getRigReferenceObject();
    if (!pt || !ref) return;
    ref.updateMatrixWorld(true);
    const worldPos = pt.position.clone().applyMatrix4(ref.matrixWorld);
    this.gizmoProxy.position.copy(worldPos);
  }

  _updatePointer(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  _getEquipmentMeshes() {
    const meshes = [];
    if (!this.equipmentContainer) return meshes;
    this.equipmentContainer.traverse((o) => {
      if (o.isMesh && !o.userData?.isViewportHelper) meshes.push(o);
    });
    return meshes;
  }

  _intersectEquipmentHit() {
    if (!this.equipmentContainer) return null;
    const meshes = this._getEquipmentMeshes();
    if (meshes.length) {
      const hits = this._raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) return hits[0].point.clone();
    }
    // Fallback to live world bounding box so clicking anywhere inside the amber selection frame grabs smoothly
    this.equipmentContainer.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.equipmentContainer);
    if (!box.isEmpty()) {
      const pt = new THREE.Vector3();
      if (this._raycaster.ray.intersectBox(box, pt)) return pt;
    }
    return null;
  }

  _handlePointerDown(e) {
    if (e.button !== 0) return;
    this._pointerDownPos = { x: e.clientX, y: e.clientY };

    if (this.strapPicking || this.cleanView) return;

    // Direct drag on equipment object when Object-Only Move mode is active (and not grabbing a TransformControls axis)
    if (this.objectSelected && this.gizmoMode === 'move' && !this._draggingGizmo && !this.addPointMode && this.socketGroup) {
      if (this.transformControls.axis) return;
      this._updatePointer(e);
      this._raycaster.setFromCamera(this._pointer, this.camera);
      const hitPoint = this._intersectEquipmentHit();
      if (hitPoint) {
        e.stopImmediatePropagation();
        const camDir = new THREE.Vector3();
        this.camera.getWorldDirection(camDir);
        this._directDrag.active = true;
        this._directDrag.startHitWorld.copy(hitPoint);
        this._directDrag.plane.setFromNormalAndCoplanarPoint(camDir.negate(), hitPoint);
        this.socketGroup.updateMatrixWorld(true);
        this.socketGroup.getWorldPosition(this._directDrag.startSocketWorld);
        this.controls.enabled = false;
        this.renderer.domElement.style.cursor = 'grabbing';
      }
    }
  }

  _handlePointerMove(e) {
    if (this._directDrag.active && this.socketGroup) {
      this._updatePointer(e);
      this._raycaster.setFromCamera(this._pointer, this.camera);
      if (this._raycaster.ray.intersectPlane(this._directDrag.plane, this._directDrag.tmpHit)) {
        const delta = this._directDrag.tmpHit.clone().sub(this._directDrag.startHitWorld);
        const targetWorld = this._directDrag.startSocketWorld.clone().add(delta);
        if (this.socketGroup.parent) {
          this.socketGroup.parent.updateMatrixWorld(true);
          const localPos = this.socketGroup.parent.worldToLocal(targetWorld);
          this.socketGroup.position.copy(localPos);
        } else {
          this.socketGroup.position.copy(targetWorld);
        }
        this.socketGroup.updateMatrixWorld(true);
        this.callbacks.onEquipmentGizmoChange?.(this.socketGroup);
      }
      return;
    }

    if (!this.addPointMode || this._draggingGizmo) {
      this.hoverMarker.visible = false;
      return;
    }
    const meshes = this._getEquipmentMeshes();
    if (!meshes.length) {
      this.hoverMarker.visible = false;
      return;
    }
    this._updatePointer(e);
    this._raycaster.setFromCamera(this._pointer, this.camera);
    const hits = this._raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      this.hoverMarker.position.copy(hits[0].point);
      this.hoverMarker.visible = true;
    } else {
      this.hoverMarker.visible = false;
    }
  }

  _handlePointerUp(e) {
    if (this._directDrag.active) {
      this._directDrag.active = false;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = this.objectSelected ? 'move' : 'grab';
      this.callbacks.onEquipmentGizmoEnd?.();
      return;
    }

    if (e.button !== 0 || this._draggingGizmo) return;
    if (e.target !== this.renderer.domElement) return;
    const dist = Math.hypot(e.clientX - this._pointerDownPos.x, e.clientY - this._pointerDownPos.y);
    if (dist > 6 || this.cleanView) return; // Was an orbit drag, not a click

    this._updatePointer(e);
    this._raycaster.setFromCamera(this._pointer, this.camera);

    // Secondary Motion: picking a strap, or selecting one by its bones. This runs once for the canvas and once for the window
    if (this._strapEvent === e) return;
    if (this.callbacks.onStrapClick?.(this._raycaster)) {
      this._strapEvent = e;
      return;
    }

    // 1. Check if user clicked an existing rig point marker to select it (only in rig mode)
    if (this.gizmoMode === 'rig' && this.showRigOverlay && this.pointMeshes.size > 0 && !this.addPointMode) {
      const markerList = [...this.pointMeshes.values()];
      const markerHits = this._raycaster.intersectObjects(markerList, true);
      if (markerHits.length > 0) {
        const hitId = markerHits[0].object.userData?.rigPointId;
        if (hitId) {
          this.callbacks.onRigPointSelected?.(hitId);
          return;
        }
      }
    }

    // 2. If in Add Rig Point mode, raycast onto equipment mesh to place a new point
    if (this.addPointMode) {
      const meshes = this._getEquipmentMeshes();
      const ref = this._getRigReferenceObject();
      if (meshes.length && ref) {
        const hits = this._raycaster.intersectObjects(meshes, false);
        if (hits.length > 0) {
          ref.updateMatrixWorld(true);
          const localPos = ref.worldToLocal(hits[0].point.clone());
          this.callbacks.onRigPointAdded?.(localPos);
          return;
        }
      }
      return;
    }

    // 3. Direct click on the equipment selects ONLY the equipment object to move/reposition it!
    if (this.equipmentContainer && this.socketGroup) {
      const hitPoint = this._intersectEquipmentHit();
      if (hitPoint) {
        if (!this.objectSelected) {
          this.callbacks.onObjectSelectionChanged?.(true);
        }
        return;
      }
      // Clicking empty space (away from gizmo & equipment) deselects object back to normal view
      if (this.objectSelected && !this.transformControls.axis) {
        this.callbacks.onObjectSelectionChanged?.(false);
      }
    }
  }

  frameTarget(targetObj = null, yaw = 0.58, pitch = 0.14, zoom = 1.45) {
    const obj = targetObj || this.characterRoot || this.equipmentContainer;
    if (!obj) return;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const dist = (maxDim / (2 * Math.tan(fov / 2))) * zoom;

    this.controls.target.copy(center);
    this.camera.position.set(
      center.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      center.y + Math.sin(pitch) * dist,
      center.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    this.controls.update();
  }

  focusEquipment() {
    if (!this.equipmentContainer) return;
    this.frameTarget(this.equipmentContainer, -2.55, 0.18, 2.2);
  }

  /** Clean view: rig points, gizmos, skeletons, straps' bones and collision shapes are left out of the picture. Their own settings stay as they are. */
  setCleanView(on) {
    this.cleanView = Boolean(on);
    this.transformControls.enabled = !this.cleanView;
    this.renderer.domElement.style.cursor = 'grab';
  }

  _draw() {
    const hidden = [];
    if (this.cleanView) {
      for (const o of [this.rigOverlayGroup, this.attachmentMarkerGroup, this.skelHelper, this.transformHelper, this.selectionBoxHelper, this.hoverMarker, this.collisionOverlay?.group, ...this.extraOverlays]) {
        if (o?.visible) hidden.push(o);
      }
    }
    for (const o of hidden) o.visible = false;
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = true;
  }

  captureScreenshotPng() {
    // Composite radial studio backdrop + WebGL canvas onto a clean PNG
    const src = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext('2d');
    const grad = ctx.createRadialGradient(
      out.width * 0.5, out.height * 0.62, out.width * 0.06,
      out.width * 0.5, out.height * 0.5, out.width * 0.65,
    );
    grad.addColorStop(0, '#3a4668');
    grad.addColorStop(0.55, '#202638');
    grad.addColorStop(1, '#12151f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, out.width, out.height);
    this._draw();
    ctx.drawImage(src, 0, 0);
    return out.toDataURL('image/png');
  }

  _drawAxisCube() {
    const ctx = this._axisCtx;
    if (!ctx || !this.axisCanvas) return;
    const w = this.axisCanvas.width;
    const h = this.axisCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2 + 2;
    const invQ = this.camera.quaternion.clone().invert();

    const project = (x, y, z, scale = 19) => {
      const v = new THREE.Vector3(x, y, z).applyQuaternion(invQ);
      return { x: cx + v.x * scale, y: cy - v.y * scale, z: v.z };
    };

    // Draw subtle shaded 3D orientation cube faces
    const verts = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ].map(([x, y, z]) => project(x, y, z, 11));

    const faces = [
      { idx: [4, 5, 6, 7], color: 'rgba(130, 146, 178, 0.72)' },
      { idx: [0, 3, 2, 1], color: 'rgba(85, 98, 128, 0.72)' },
      { idx: [1, 2, 6, 5], color: 'rgba(112, 126, 156, 0.72)' },
      { idx: [0, 4, 7, 3], color: 'rgba(92, 106, 136, 0.72)' },
      { idx: [3, 7, 6, 2], color: 'rgba(155, 170, 198, 0.78)' },
      { idx: [0, 1, 5, 4], color: 'rgba(72, 82, 108, 0.72)' },
    ];

    faces.sort((a, b) => {
      const za = a.idx.reduce((s, i) => s + verts[i].z, 0);
      const zb = b.idx.reduce((s, i) => s + verts[i].z, 0);
      return za - zb;
    });

    for (const f of faces) {
      ctx.beginPath();
      f.idx.forEach((vi, k) => {
        const p = verts[vi];
        if (k === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 25, 38, 0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw RGB XYZ axes
    const axes = [
      { vec: [1, 0, 0], color: '#ef4444', label: 'X' },
      { vec: [0, 1, 0], color: '#22c55e', label: 'Y' },
      { vec: [0, 0, 1], color: '#3b82f6', label: 'Z' },
    ].map((a) => ({ ...a, tip: project(...a.vec, 25), lbl: project(...a.vec, 33) }))
      .sort((a, b) => a.tip.z - b.tip.z);

    ctx.font = 'bold 11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const a of axes) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(a.tip.x, a.tip.y);
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = a.color;
      ctx.fillText(a.label, a.lbl.x, a.lbl.y);
    }
  }

  _tick() {
    if (this.disposed) return;
    this._raf = requestAnimationFrame(this._tick);
    const dt = Math.min(this._clock.getDelta(), 0.1);

    // Let controller update AnimationMixer + secondary-motion physics
    this.callbacks.onFrame?.(dt, this);

    this.callbacks.onAfterFrame?.(this.camera);

    // Keep 3D gizmo glued to the selected rig point as the character moves
    this._syncGizmoProxyPosition();

    // Keep amber selection highlight synced around the equipment
    if (this.selectionBoxHelper && this.objectSelected && this.equipmentContainer) {
      this.selectionBoxHelper.update();
    }

    this.controls.update();
    this._draw();
    this._drawAxisCube();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this._raf);
    this._ro.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown, true);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointerup', this._onPointerUp);
    if (this.selectionBoxHelper) {
      this.scene.remove(this.selectionBoxHelper);
      this.selectionBoxHelper.geometry?.dispose?.();
      this.selectionBoxHelper.material?.dispose?.();
    }
    this.collisionOverlay?.dispose();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
