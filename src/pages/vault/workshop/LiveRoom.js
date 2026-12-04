// 🧭 A room shown as a live 3D map (30 Nov 2026, user: "need it as a map, rotate, scroll zoom"): instead of a
// picture drawn once at the room's angle, the room's GLB in a three.js scene you can turn and zoom.
//   drag          rotate round the room
//   scroll        zoom in / out
//   right-drag    pan (or Shift + drag)
//   double-click  back to the starting view
// Used by InteriorView when a room's config has `live3d: { model, elevation?, yaw?, autoRotate? }`.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js';
import {
  DEFAULT_COLLISION,
  isSpotClear,
  isSegmentClear,
  resolveCollision,
  computeAvoidanceHeading,
  findGridPath,
} from './roomCollision.js';
import { createNebulaSkyDome } from './nebulaSky.js';
import {
  createBlueprintScrollMesh,
  createUnfoldingBlueprint,
  getBlueprintTicketTexture,
} from './blueprintScroll.js';
import {
  lockSitClipXZ,
  measureChairSeat,
  calibrateSeatedRig,
  computeSeatedRootTransform,
  pickChairApproachSpot,
} from './seatCalibrator.js';
import { ArrivalsBoard, LedBoard, TabletScreens, findHand, applyGrip, createArmRig } from './workshopFx.js';

const shadowsOn = (obj) => obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

/** Cleanly mirror a Three.js mesh hierarchy along local X while flipping triangle winding so normals & shadows never glitch. */
function mirrorGeometryX(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.clone();
    o.geometry = g;
    const pos = g.getAttribute('position');
    if (pos) {
      for (let i = 0; i < pos.count; i++) pos.setX(i, -pos.getX(i));
      pos.needsUpdate = true;
    }
    const nrm = g.getAttribute('normal');
    if (nrm) {
      for (let i = 0; i < nrm.count; i++) nrm.setX(i, -nrm.getX(i));
      nrm.needsUpdate = true;
    }
    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
      g.index.needsUpdate = true;
    } else if (pos) {
      for (const attr of Object.values(g.attributes)) {
        const sz = attr.itemSize;
        const arr = attr.array;
        for (let i = 0; i + 2 < attr.count; i += 3) {
          const a = (i + 1) * sz;
          const b = (i + 2) * sz;
          for (let k = 0; k < sz; k++) {
            const tmp = arr[a + k];
            arr[a + k] = arr[b + k];
            arr[b + k] = tmp;
          }
        }
        attr.needsUpdate = true;
      }
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
  });
}

/** Build a rolled architect-blue blueprint scroll with white drafting grid. */
function createScrollMesh(radius, length) {
  return createBlueprintScrollMesh(radius, length);
}

export class LiveRoom {
  constructor(host, { model, elevation = 30, yaw = 45, autoRotate = false, extras = [], background = 'radial-gradient(ellipse 85% 75% at 72% 22%, #2a2a2e 0%, #1a1a1c 42%, #0f0f10 72%, #0a0a0b 100%)', exposure = 1.0, sunIntensity = 2.8, hdr = '/hdri/kloofendal-partly-cloudy-2k.hdr', hdrIntensity = 0.85, hdrBackground = false, hdrGround = null, skyBackdrop = null, skyShader = null, minElevation = 1, maxZoomOut = 6, backgroundBlur = 0, floor = null, azimuth = null, floorTint = null, floorTexture = null, terrain = null, wallLights = null, collision = null, layoutKey = 'live3d', savedLayout = null, onSaveLayout = null, jobs = null, hideChrome = false, dracoPath = '/workshop/draco/', onProgress = null, onReady = null, onFrame = null } = {}) {
    this.extras = extras; // models stood in the room: [{ model, at: [x, z], width, yaw }] (see place())
    this.hideChrome = Boolean(hideChrome);
    this.dracoPath = dracoPath;
    this.onProgress = typeof onProgress === 'function' ? onProgress : null;
    this.onReady = typeof onReady === 'function' ? onReady : null;
    this.onFrame = typeof onFrame === 'function' ? onFrame : null;
    this.paused = false;
    this.camFlight = null;
    this.followBot = false;
    this._followPrev = null;
    this.layoutKey = layoutKey;
    this.initialSavedLayout = savedLayout;
    this.onSaveLayout = typeof onSaveLayout === 'function' ? onSaveLayout : null;
    this.collisionConfig = collision ? { ...DEFAULT_COLLISION, ...collision } : { ...DEFAULT_COLLISION };
    this.obstacles = []; // 2D floor AABBs registered from placed floor furniture + manual colliders
    this.walkBounds = null; // walkable inside floor bounds (computed in computeWalkBounds())
    this.agents = []; // active wandering characters for peer separation & chair eviction
    this.seats = []; // lounge chairs that bots can sit in
    this.placedItems = []; // every placed extra entry (for 3D Move mode + obstacle rebuild)
    this.moveMode = false;
    this.selectedItem = null;
    this.selectBox = null;
    this.dragState = null;
    this.ticketMachine = null;
    this.scrollBasket = null;
    this.activeDeskBlueprint = null;
    // 2 Dec (user: "tickets only when job arrives"): the job feed, the basket's bubble, the TV arrivals board,
    // the animated tablets and per-frame hooks that run after the animation mixers (finger grip, arm motion)
    this.jobsOptions = jobs;
    this.postMix = [];
    this.timers = [];
    this.board = null;
    this.tablets = new TabletScreens();
    this.basketBubble = null;
    this.el = document.createElement('div');
    this.el.className = 'live-room';
    this.el.__liveRoom = this;
    this.el.style.cssText = 'position:absolute;inset:0;z-index:1;touch-action:none';
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'width:100%;height:100%;display:block;cursor:grab';
    this.status = document.createElement('div');
    this.status.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#c9ced6;font:600 14px ui-monospace,monospace;pointer-events:none';
    this.hint = document.createElement('div');
    this.hint.textContent = 'Drag to rotate · scroll to zoom · right-drag to pan · double-click to reset';
    this.hint.style.cssText = 'position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:6px 12px;border-radius:8px;background:rgba(8,14,24,.72);color:#b9c7d8;font:12px ui-monospace,monospace;pointer-events:none';
    this.moveToolbar = document.createElement('div');
    this.moveToolbar.hidden = true;
    this.moveToolbar.style.cssText = 'position:absolute;left:50%;bottom:48px;transform:translateX(-50%);display:none;align-items:center;gap:8px;padding:6px 12px;border-radius:10px;background:rgba(8,16,28,.9);border:1px solid rgba(34,211,238,.45);color:#e2f3ff;font:12px ui-monospace,monospace;z-index:5;box-shadow:0 8px 24px rgba(0,0,0,.45)';
    this.moveToolbar.innerHTML = '<span data-mv-label>Move 3D · Click &amp; drag any model</span><button type="button" data-mv-rot style="padding:3px 8px;border-radius:6px;border:1px solid rgba(34,211,238,.5);background:rgba(34,211,238,.15);color:#e2f3ff;cursor:pointer;font:inherit">↻ Rotate (R)</button><button type="button" data-mv-save style="padding:3px 8px;border-radius:6px;border:1px solid rgba(52,211,153,.55);background:rgba(52,211,153,.18);color:#d1fae5;cursor:pointer;font:inherit">💾 Save config</button><button type="button" data-mv-reset style="padding:3px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#e2f3ff;cursor:pointer;font:inherit">↺ Reset</button>';
    this.moveToolbar.addEventListener('click', (e) => {
      if (e.target.closest('[data-mv-rot]')) this.rotateSelected(Math.PI / 4);
      if (e.target.closest('[data-mv-save]')) {
        this.saveLayout();
        const btn = e.target.closest('[data-mv-save]');
        if (btn) { btn.textContent = '✓ Saved'; setTimeout(() => { btn.textContent = '💾 Save config'; }, 1600); }
      }
      if (e.target.closest('[data-mv-reset]')) this.resetSavedLayout();
    });
    if (this.hideChrome) {
      this.status.style.display = 'none';
      this.hint.style.display = 'none';
    }
    this.el.append(this.canvas, this.status, this.moveToolbar, this.hint);
    host.append(this.el);
    // Keep the room's own zoom/pan (Stage) from also reacting underneath
    for (const ev of ['pointerdown', 'wheel', 'dblclick', 'contextmenu']) this.el.addEventListener(ev, (e) => e.stopPropagation());
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // 30 Nov (user's reference picture: "turn brightness up, white bg", "put an outdoor HDR there"): bright studio look -
    // white background, outdoor HDRI daylight (Poly Haven CC0, public/hdri), soft sun shadows, shadow under the room.
    this.renderer.toneMappingExposure = exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    // smoky black like the Website Office picture (CSS gradient, canvas is transparent over it)
    this.el.style.background = background;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd8dce4, 0.9));
    this.sun = new THREE.DirectionalLight(0xfff6ea, sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 6;
    this.scene.add(this.sun, this.sun.target);
    if (hdr) new HDRLoader().load(hdr, (tex) => {
      if (this.disposed) return tex.dispose();
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envMap = pm.fromEquirectangular(tex).texture;
      pm.dispose();
      this.scene.environment = this.envMap;
      this.scene.environmentIntensity = hdrIntensity;
      // 1 Dec (user: "turn the background like outdoor hdr on sunny day"): the HDR itself as the backdrop
      if ((hdrBackground || hdrGround) && !skyBackdrop && !skyShader) {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        this.skyMap = tex;
        if (hdrGround) { this.hdrGround = hdrGround; this.groundSky(); } // waits for the room if it isn't in yet
        else {
          this.scene.background = tex;
          this.scene.backgroundBlurriness = backgroundBlur; // soft-focus backdrop: no detail left to look stretched
        }
      } else tex.dispose();
    });
    if (skyShader === 'nebula') {
      // Infinite-resolution GPU procedural starry nebula sky dome (razor-sharp at native monitor pixels, zero blur)
      this.skyDome = createNebulaSkyDome(25);
      this.scene.add(this.skyDome.mesh);
    } else if (skyBackdrop) {
      new THREE.TextureLoader().load(skyBackdrop, (tex) => {
        if (this.disposed) return tex.dispose();
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        this.skyMap = tex;
        this.scene.background = tex;
        this.scene.backgroundBlurriness = backgroundBlur;
      });
    }
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 2000);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    // never under the floor; minElevation (degrees) keeps the camera steeper still - 1 Dec (user: "got stretched HDR, i need
    // a steeper angle"): a ground-projected HDR stretches towards the horizon, so the gallery keeps it out of view
    this.controls.maxPolarAngle = minElevation <= 0
      ? Math.PI * 0.496
      : Math.min(Math.PI * 0.49, THREE.MathUtils.degToRad(90 - minElevation));
    this.maxZoomOut = maxZoomOut; // furthest zoom-out, in room radii (see frame())
    // 1 Dec (user: "i want some drag to rotate and scale 20 - 180 degres"): azimuth = [min, max] degrees the camera can be
    // dragged round (0 = looking from +Z, 90 = from +X); scroll still zooms between frame()'s limits
    if (azimuth) {
      this.controls.minAzimuthAngle = THREE.MathUtils.degToRad(azimuth[0]);
      this.controls.maxAzimuthAngle = THREE.MathUtils.degToRad(azimuth[1]);
    }
    this.floorOptions = floor;
    this.floorTint = floorTint; // a colour the room's own floor is multiplied by (tintFloor)
    this.floorTexture = floorTexture; // repeating PBR floor surface over the inside floor (applyFloorTexture)
    this.terrainOptions = terrain; // repeating 3D terrain tiles surrounding the workshop (makeTerrain)
    this.wallLightsOptions = wallLights; // multi-colour spotlight fixtures along wall cylinders (makeWallLights)
    this.wallLightItems = [];
    this.controls.autoRotate = autoRotate;
    this.controls.autoRotateSpeed = 0.6;
    this.canvas.addEventListener('pointerdown', this.onCanvasDown = (e) => this.handlePointerDown(e), { capture: true });
    window.addEventListener('pointermove', this.onWinMove = (e) => this.handlePointerMove(e));
    window.addEventListener('pointerup', this.onUp = () => this.handlePointerUp());
    window.addEventListener('keydown', this.onKey = (e) => {
      if (!this.moveMode || !this.selectedItem) return;
      if (e.key === 'r' || e.key === 'R') { e.preventDefault(); this.rotateSelected(Math.PI / 4); }
    });
    this.canvas.addEventListener('dblclick', () => { if (!this.moveMode) this.frame(); });
    this.view = { elevation, yaw };
    this.mixers = []; // animated characters in the room
    this.walkers = []; // per-frame movers for characters with `wander` (see wander())
    this.clock = new THREE.Clock();

    this.loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(this.loop);
      if (this.paused) { this.clock.getDelta(); return; }
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio, 2);
      if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
      const dt = Math.min(this.clock.getDelta(), 0.1) * (this.timeScale ?? 1); // timeScale: fast-forward for headless checks
      for (const w of this.walkers) w(dt);
      for (const m of this.mixers) m.update(dt);
      for (const f of this.postMix) f(dt);
      this.updateTicketScrolls(dt);
      this.tablets.update(dt);
      this.board?.update(dt, this.agents.some((a) => a.isBusy?.()));
      for (let i = this.timers.length - 1; i >= 0; i--) if ((this.timers[i].t -= dt) <= 0) this.timers.splice(i, 1)[0].fn();
      this.updateWallLights(dt);
      this.updateCameraGame(dt);
      if (this.skyDome) {
        this.skyDome.uniforms.uTime.value += dt;
        this.skyDome.mesh.position.copy(this.camera.position);
      }
      if (this.selectBox && this.selectedItem) this.selectBox.update();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.onFrame?.(dt);
    };
    this.controls.addEventListener('start', () => { this.camFlight = null; });
    this.loop();
    this.load(model);
  }

  async load(url) {
    this.status.textContent = 'Loading the room…';
    const draco = new DRACOLoader().setDecoderPath(this.dracoPath || '/workshop/draco/');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco);
    const totalSteps = 1 + this.extras.length;
    let doneSteps = 0;
    const reportProgress = (label) => {
      this.onProgress?.({ loaded: doneSteps, total: totalSteps, pct: Math.min(100, Math.round((doneSteps / totalSteps) * 100)), label });
    };
    reportProgress('Loading workshop hall…');
    try {
      const gltf = await loader.loadAsync(url, (e) => {
        if (e.total) {
          const roomPct = Math.round((e.loaded / e.total) * 100);
          this.status.textContent = `Loading the room… ${roomPct}%`;
          this.onProgress?.({ loaded: e.loaded / e.total, total: totalSteps, pct: Math.max(4, Math.round((e.loaded / e.total) * 28)), label: 'Loading 3D workshop hall…' });
        }
      });
      if (this.disposed) return;
      doneSteps = 1;
      reportProgress('Placing workbenches & stations…');
      this.model = gltf.scene;
      // Crisp textures at grazing angles (the floor): full anisotropic filtering
      const aniso = this.renderer.capabilities.getMaxAnisotropy();
      this.model.traverse((o) => { for (const m of [].concat(o.material ?? [])) for (const v of Object.values(m)) if (v?.isTexture) { v.anisotropy = aniso; v.needsUpdate = true; } });
      shadowsOn(this.model);
      this.scene.add(this.model);
      this.lightRoom();
      this.groundSky();
      this.makeFloor();
      if (this.terrainOptions) this.makeTerrain(loader);
      if (this.floorTexture) this.applyFloorTexture();
      else this.tintFloor();
      if (this.wallLightsOptions) this.makeWallLights();
      this.computeWalkBounds();
      this.status.textContent = '';
      if (this.jobsOptions) this.startJobFeed();
      this.frame();
      // Static furniture first so collision AABBs & tabletop surfaces are complete before placing onTop items & wandering bots
      const savedLayout = this.loadSavedLayout();
      const placeOne = (x, idx) => this.place(loader, x, idx, savedLayout)
        .catch((e) => console.warn('[live room]', x.model, e.message))
        .finally(() => {
          doneSteps += 1;
          reportProgress(x.id ? `Mounting ${x.id.replace(/-/g, ' ')}…` : 'Mounting workshop gear…');
        });
      const indexed = this.extras.map((x, idx) => [x, idx]);
      const baseExtras = indexed.filter(([x]) => !x.onTop && !x.wander);
      const laterExtras = indexed.filter(([x]) => x.onTop || x.wander);
      Promise.allSettled(baseExtras.map(([x, idx]) => placeOne(x, idx)))
        .then(() => {
          if (this.disposed) return;
          this.rebuildObstacles();
          if (this.collisionConfig.debug) this.drawCollisionDebug();
          return Promise.allSettled(laterExtras.map(([x, idx]) => placeOne(x, idx)));
        })
        .then(() => {
          if (this.disposed) return;
          this.isWorkshopReady = true;
          this.onReady?.(this);
        });
    } catch (e) {
      this.status.textContent = `Couldn't load the room: ${e.message}`;
    }
  }

  /**
   * A model stood on the room's floor. at: [x, z] as fractions of the room (0,0 = middle, ±0.5 = the walls);
   * width: its longest side as a fraction of the room's width - or height: its height as a fraction of the room's
   * width (for characters); yaw: degrees; clip: the animation to loop (characters, e.g. 'Idle');
   * wander: walk round a spot doing tricks (characters with Walk/Run/Idle clips, see wander()).
   * wall: hang it on a wall instead - { side: '-x' | '+x' | '-z' | '+z', lift } (lift = its bottom edge above the
   * floor, as a fraction of the room's width); at[0] is then its place along that wall (0 = middle, ±0.5 = the ends).
   * The model's front (+Z) is turned to face into the room.
   * onTop: stand it on whatever is highest under that spot - a bench, a counter - instead of the floor (1 Dec 2026,
   * user: "put 3 of those tablets on work surfaces"). Placed after all the other extras.
   */
  async place(loader, opts, idx = 0, savedLayout = {}) {
    if (opts.led) return this.placeLed(opts, idx, savedLayout);
    const { model, at = [0, 0], width = 0.2, height = null, yaw = 0, clip = null, wander = null, wall = null, onTop = false, flipX = false, scrollCatcher = false, seat = false, arrivals = false, screenFx = false, faceTable = false } = opts;
    const id = opts.id || `${model.split('/').pop().replace(/\.glb$/i, '')}-${idx}`;
    const gltf = await loader.loadAsync(model);
    if (this.disposed) return;
    const obj = gltf.scene;
    if (flipX) mirrorGeometryX(obj);
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    obj.traverse((o) => { for (const m of [].concat(o.material ?? [])) for (const v of Object.values(m)) if (v?.isTexture) v.anisotropy = aniso; });
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    this.furniture ??= [];
    if (wall) { // wall pieces can animate too (1 Dec 2026: the golden ticket machine's lever pull + printing tickets)
      this.hang(obj, room, rs, { ...wall, along: at[0], width });
      let mixer = null, anim = null;
      if (gltf.animations?.length) {
        anim = gltf.animations.find((a) => a.name === clip) ?? gltf.animations[0];
        mixer = new THREE.AnimationMixer(obj);
        mixer.clipAction(anim).play();
        this.mixers.push(mixer);
        obj.traverse((o) => { if (o.isMesh) o.frustumCulled = false; }); // moving parts leave their rest bounds
        if (clip === 'Print' || model.includes('golden-ticket-machine')) {
          // 2 Dec (user: "stop testing ticket machine now tickets only when job arrives"): it rests on its first
          // frame and runs the Print clip once per job (see printNext)
          const action = mixer.clipAction(anim);
          action.paused = true;
          action.time = 0;
          this.ticketMachine = { obj, mixer, action, duration: anim.duration || 3.6, queue: [], job: null, t: 0, dropped: false };
          // Colour the printed ticket strip emerging from the machine in architect blueprint blue + white grid
          const bpTicketTex = getBlueprintTicketTexture();
          obj.traverse((o) => {
            if (!o.isMesh) return;
            const mats = [].concat(o.material ?? []);
            const isTicketMesh = /ticket/i.test(o.name || '') || mats.some((m) => /ticket/i.test(m?.name || ''));
            if (!isTicketMesh) return;
            for (const m of mats) {
              if (!m) continue;
              m.map = bpTicketTex;
              if (m.color) m.color.setHex(0xffffff);
              m.roughness = 0.62;
              m.metalness = 0.04;
              m.needsUpdate = true;
            }
          });
        }
      }
      const origPos = obj.position.clone();
      const origRotY = obj.rotation.y;
      const saved = savedLayout[id];
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && Number.isFinite(saved.z)) {
        obj.position.set(saved.x, saved.y, saved.z);
        if (Number.isFinite(saved.rotY)) obj.rotation.y = saved.rotY;
      }
      const entry = { id, obj, opts, origPos, origRotY, isWall: true, isOnTop: false, isWander: false };
      this.placedItems.push(entry);
      this.furniture.push(obj);
      this.registerObstacle(obj, opts, room, rs);
      if (scrollCatcher) this.setupScrollBasket(obj);
      if (arrivals) { // 2 Dec (user: "turn the TV on wall into a arrival system")
        let screen = null;
        obj.traverse((o) => { for (const m of [].concat(o.material ?? [])) if (/screen/i.test(m?.name || '')) screen = m; });
        if (screen) { this.board = new ArrivalsBoard(screen); this.boardBacklog?.forEach((j) => this.board.addJob(j, 'arrived')); }
      }
      return;
    }
    obj.rotation.y = THREE.MathUtils.degToRad(yaw);
    let b = new THREE.Box3().setFromObject(obj);
    const s = b.getSize(new THREE.Vector3());
    obj.scale.setScalar(height ? (rs.x * height) / s.y : (rs.x * width) / Math.max(s.x, s.z));
    if (gltf.animations?.length) {
      const anim = gltf.animations.find((a) => a.name === clip) ?? gltf.animations.find((a) => /idle/i.test(a.name)) ?? gltf.animations[0];
      const mixer = new THREE.AnimationMixer(obj);
      mixer.clipAction(anim).play();
      this.mixers.push(mixer);
      obj.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; }); // posed limbs leave the bind-pose bounds
    }
    b = new THREE.Box3().setFromObject(obj);
    const x = room.min.x + rs.x * (0.5 + at[0]);
    const z = room.min.z + rs.z * (0.5 + at[1]);
    // Floor height under that spot: cast straight down onto the room (the room has no ceiling)
    const ray = new THREE.Raycaster(new THREE.Vector3(x, room.max.y + 1, z), new THREE.Vector3(0, -1, 0));
    const surfaces = onTop ? [this.model, ...this.furniture] : [this.model];
    const floorY = ray.intersectObjects(surfaces, true)[0]?.point.y ?? room.min.y;
    const c = b.getCenter(new THREE.Vector3());
    obj.position.add(new THREE.Vector3(x - c.x, floorY - b.min.y, z - c.z));
    const origPos = obj.position.clone();
    const origRotY = obj.rotation.y;
    const saved = !wander ? savedLayout[id] : null;
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && Number.isFinite(saved.z)) {
      obj.position.set(saved.x, saved.y, saved.z);
      if (Number.isFinite(saved.rotY)) obj.rotation.y = saved.rotY;
    }
    if (faceTable && gltf.animations?.length) this.faceTable(obj, this.mixers.at(-1), gltf.animations.find((a) => a.name === clip) ?? gltf.animations[0]);
    if (screenFx) obj.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material ?? [])) this.tablets.add(m); });
    const entry = { id, obj, opts, origPos, origRotY, isWall: false, isOnTop: !!onTop, isWander: !!wander, baseFloorY: floorY };
    this.placedItems.push(entry);
    if (!gltf.animations?.length) {
      this.furniture.push(obj); // a surface for onTop items (not the walking characters)
      this.registerObstacle(obj, opts, room, rs);
    }
    if (seat) this.seats.push({ id, obj, entry, seatOpts: typeof seat === 'object' ? seat : {} });
    shadowsOn(obj);
    this.scene.add(obj);
    if (wander && gltf.animations?.length) this.wander(obj, gltf.animations, this.mixers.at(-1), room, wander);
    if (opts.armMotion && gltf.animations?.length) this.armMotion(obj, opts.armMotion, this.mixers.at(-1), gltf.animations);
  }

  /**
   * 2 Dec 2026 (user: "turn that screen into a scrolling LED screen covers the tv space and the right peg board"):
   * a dot-matrix LED sign built in code (workshopFx.js LedBoard) and hung on a wall like the models.
   * { id, led: { text, color, accent, listColor, liveColor, speed, rows, listings }, at, width, height, wall }:
   * width / height as fractions of the room's width; text = the editable message (★ separates items);
   * listings: a feed URL (e.g. '/api/listings') whose product names scroll after it. It becomes the room's board,
   * so live job arrivals and BenchBot's status scroll across it too.
   */
  placeLed(opts, idx, savedLayout) {
    const { led, at = [0, 0], width = 0.3, height = 0.1, wall = { side: '-z', lift: 0.05 } } = opts;
    const id = opts.id || `led-${idx}`;
    const board = new LedBoard(width / height, led);
    const obj = board.group;
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    this.hang(obj, room, rs, { ...wall, along: at[0], width });
    const origPos = obj.position.clone();
    const origRotY = obj.rotation.y;
    const saved = savedLayout[id];
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && Number.isFinite(saved.z)) {
      obj.position.set(saved.x, saved.y, saved.z);
      if (Number.isFinite(saved.rotY)) obj.rotation.y = saved.rotY;
    }
    this.placedItems.push({ id, obj, opts, origPos, origRotY, isWall: true, isOnTop: false, isWander: false });
    (this.furniture ??= []).push(obj);
    this.registerObstacle(obj, opts, room, rs);
    this.board?.dispose?.();
    this.board = board;
    this.boardBacklog?.forEach((j) => board.addJob(j, 'arrived'));
    if (led.listings) {
      fetch(led.listings, { cache: 'no-store' }).then((r) => r.json()).then((d) => {
        if (this.disposed || !d?.ok) return;
        const sym = { GBP: '£', USD: '$', EUR: '€' };
        board.setListings((d.listings ?? []).filter((l) => l.product_name && String(l.include ?? 'YES').toUpperCase() !== 'NO')
          .map((l) => ({ name: l.product_name, price: l.price ? `${sym[l.currency] ?? ''}${l.price}` : '' })));
      }).catch(() => {});
    }
  }

  /**
   * 1 Dec 2026 (user: "peg board for the walls ... put 2 about the room"): a flat model hung on a wall - found by
   * casting from the middle of the room towards that wall at the height it hangs at, so it sits on the wall's real
   * inside face (not the room's outer bounds).
   */
  hang(obj, room, rs, { side = '-z', lift = 0.09, along = 0, width = 0.26 }) {
    const axis = side[1], sign = side[0] === '-' ? -1 : 1;
    // front (+Z) faces into the room, i.e. away from the wall
    obj.rotation.y = { '-z': 0, '+z': Math.PI, '-x': Math.PI / 2, '+x': -Math.PI / 2 }[side];
    let b = new THREE.Box3().setFromObject(obj);
    const s = b.getSize(new THREE.Vector3());
    obj.scale.setScalar((rs.x * width) / Math.max(s.x, s.z));
    b = new THREE.Box3().setFromObject(obj);
    const size = b.getSize(new THREE.Vector3());
    const c = room.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(c.x, room.max.y + 1, c.z), new THREE.Vector3(0, -1, 0));
    const floorY = ray.intersectObject(this.model, true)[0]?.point.y ?? room.min.y;
    const y = floorY + rs.x * lift + size.y / 2;
    const alongAxis = axis === 'z' ? 'x' : 'z';
    const from = c.clone().setY(y);
    from[alongAxis] = room.min[alongAxis] + rs[alongAxis] * (0.5 + along);
    const dir = new THREE.Vector3(); dir[axis] = sign;
    ray.set(from, dir);
    const hit = ray.intersectObject(this.model, true)[0];
    const face = hit ? hit.point[axis] : (sign < 0 ? room.min[axis] : room.max[axis]);
    const target = from.clone();
    target[axis] = face - sign * (size[axis] / 2 + rs.x * 0.0005); // back just off the wall
    obj.position.add(target.sub(b.getCenter(new THREE.Vector3())));
    shadowsOn(obj);
    this.scene.add(obj);
  }

  /**
   * Compute walkable inside floor boundaries by raycasting to inside wall faces / open edges,
   * inset by `collision.wallMargin`, plus register any manual `collision.colliders` boxes.
   */
  computeWalkBounds() {
    if (!this.model) return;
    const cfg = this.collisionConfig;
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    const c = room.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(c.x, room.max.y + 1, c.z), new THREE.Vector3(0, -1, 0));
    const floorY = ray.intersectObject(this.model, true)[0]?.point.y ?? room.min.y;
    const reach = (axis, sign) => {
      const from = c.clone().setY(floorY + rs.x * 0.04);
      const dir = new THREE.Vector3(); dir[axis] = sign;
      ray.set(from, dir);
      const hit = ray.intersectObject(this.model, true)[0];
      return hit ? hit.point[axis] : (sign < 0 ? room.min[axis] : room.max[axis]);
    };
    const margin = rs.x * (cfg.wallMargin ?? 0.042);
    this.walkBounds = {
      minX: reach('x', -1) + margin,
      maxX: reach('x', 1) - margin,
      minZ: reach('z', -1) + margin,
      maxZ: reach('z', 1) - margin,
      floorY,
      roomWidth: rs.x,
    };
    for (const col of cfg.colliders ?? []) {
      const cx = room.min.x + rs.x * (0.5 + (col.at?.[0] ?? 0));
      const cz = room.min.z + rs.z * (0.5 + (col.at?.[1] ?? 0));
      const hw = (rs.x * (col.size?.[0] ?? 0.1)) / 2;
      const hd = (rs.z * (col.size?.[1] ?? 0.1)) / 2;
      this.obstacles.push({
        minX: cx - hw,
        maxX: cx + hw,
        minZ: cz - hd,
        maxZ: cz + hd,
        pad: rs.x * (col.pad ?? cfg.furniturePad ?? 0.018),
        name: col.name || 'collider',
      });
    }
  }

  /**
   * Register a placed 3D furniture mesh as a 2D floor obstacle AABB if it sits near the floor.
   * High wall-mounted pieces (TV, pegboards, golden ticket machine) and onTop props are skipped automatically.
   */
  registerObstacle(obj, opts, room, rs) {
    const cfg = this.collisionConfig;
    if (cfg.enabled === false || opts.collide === false || opts.onTop) return;
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj);
    const floorY = this.walkBounds?.floorY ?? room.min.y;
    const band = rs.x * (cfg.floorBand ?? 0.06);
    if (opts.collide !== true && b.min.y > floorY + band) return;
    this.obstacles.push({
      minX: b.min.x,
      maxX: b.max.x,
      minZ: b.min.z,
      maxZ: b.max.z,
      pad: rs.x * (opts.collidePad ?? cfg.furniturePad ?? 0.018),
      name: opts.model || 'furniture',
    });
  }

  /** Optional debug wireframe outlines for walkable floor bounds and obstacle colliders (`collision.debug: true`). */
  drawCollisionDebug() {
    if (!this.walkBounds) return;
    const y = this.walkBounds.floorY + this.walkBounds.roomWidth * 0.012;
    const addRect = (minX, maxX, minZ, maxZ, color) => {
      const pts = [
        new THREE.Vector3(minX, y, minZ),
        new THREE.Vector3(maxX, y, minZ),
        new THREE.Vector3(maxX, y, maxZ),
        new THREE.Vector3(minX, y, maxZ),
        new THREE.Vector3(minX, y, minZ),
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
      line.name = 'collisionDebug';
      this.scene.add(line);
    };
    const wb = this.walkBounds;
    addRect(wb.minX, wb.maxX, wb.minZ, wb.maxZ, 0x22d3ee);
    for (const o of this.obstacles) {
      const p = o.pad ?? 0;
      addRect(o.minX - p, o.maxX + p, o.minZ - p, o.maxZ + p, 0xf97316);
    }
  }

  /** Expose collision parameters & active collider boxes for inspection/testing. */
  getCollisionState() {
    return {
      config: { ...this.collisionConfig },
      walkBounds: this.walkBounds ? { ...this.walkBounds } : null,
      obstacles: this.obstacles.map((o) => ({ ...o })),
      agents: this.agents.map((a) => ({ x: a.obj.position.x, z: a.obj.position.z, radius: a.radius })),
    };
  }

  /** Rebuild all floor collision AABBs cleanly from current furniture positions (called after load & Move mode drops). */
  rebuildObstacles() {
    if (!this.model) return;
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    const cfg = this.collisionConfig;
    this.obstacles = [];
    for (const col of cfg.colliders ?? []) {
      const cx = room.min.x + rs.x * (0.5 + (col.at?.[0] ?? 0));
      const cz = room.min.z + rs.z * (0.5 + (col.at?.[1] ?? 0));
      const hw = (rs.x * (col.size?.[0] ?? 0.1)) / 2;
      const hd = (rs.z * (col.size?.[1] ?? 0.1)) / 2;
      this.obstacles.push({
        minX: cx - hw,
        maxX: cx + hw,
        minZ: cz - hd,
        maxZ: cz + hd,
        pad: rs.x * (col.pad ?? cfg.furniturePad ?? 0.018),
        name: col.name || 'collider',
      });
    }
    for (const item of this.placedItems) {
      if (item.isWander) continue;
      this.registerObstacle(item.obj, item.opts, room, rs);
    }
    // Gently push any standing wandering bot out of newly moved obstacles so nothing clips
    if (cfg.enabled !== false && this.walkBounds) {
      for (const a of this.agents) {
        if (a.isSeated?.()) continue;
        const fix = resolveCollision(a.obj.position.x, a.obj.position.z, a.radius, this.walkBounds, this.obstacles);
        a.obj.position.x = fix.x;
        a.obj.position.z = fix.z;
      }
    }
    if (cfg.debug) {
      for (const ch of [...this.scene.children]) if (ch.name === 'collisionDebug') this.scene.remove(ch);
      this.drawCollisionDebug();
    }
  }

  /**
   * 1 Dec (user: "the tickets fall out the machine into the pot and appear as scrolls on the basket"):
   * attaches a local scroll group inside the basket mouth and drops a new parchment scroll each Print cycle.
   */
  setupScrollBasket(basketObj) {
    // Measure basket in its own local coordinates (before world scale)
    const inv = basketObj.matrixWorld.clone().invert();
    basketObj.updateMatrixWorld(true);
    const wb = new THREE.Box3().setFromObject(basketObj);
    const localMin = wb.min.clone().applyMatrix4(inv);
    const localMax = wb.max.clone().applyMatrix4(inv);
    const lx = Math.abs(localMax.x - localMin.x) || 0.9;
    const ly = Math.abs(localMax.y - localMin.y) || 0.8;
    const lz = Math.abs(localMax.z - localMin.z) || 0.9;
    const cx = (localMin.x + localMax.x) / 2;
    const cz = (localMin.z + localMax.z) / 2;
    const topY = Math.max(localMin.y, localMax.y);
    const span = Math.min(lx, lz);

    const group = new THREE.Group();
    group.name = 'ticketScrolls';
    basketObj.add(group);

    // 10 organic nested scroll resting spots clustered visibly in/just above the basket mouth
    const slots = [
      { ox: -0.14, oz: -0.10, oy: -0.08, rx: 0.35, rz: 0.28, ry: 0.4 },
      { ox: 0.14, oz: -0.06, oy: -0.06, rx: -0.30, rz: -0.36, ry: 1.1 },
      { ox: -0.02, oz: 0.14, oy: -0.05, rx: 0.42, rz: -0.18, ry: 2.0 },
      { ox: 0.18, oz: 0.12, oy: -0.02, rx: -0.22, rz: 0.40, ry: 0.7 },
      { ox: -0.18, oz: 0.08, oy: -0.01, rx: 0.25, rz: -0.44, ry: 2.6 },
      { ox: 0.04, oz: -0.16, oy: 0.01, rx: -0.40, rz: 0.15, ry: 1.5 },
      { ox: -0.08, oz: 0.00, oy: 0.03, rx: 0.18, rz: 0.48, ry: 0.2 },
      { ox: 0.10, oz: 0.02, oy: 0.04, rx: -0.45, rz: -0.22, ry: 2.9 },
      { ox: -0.02, oz: -0.08, oy: 0.06, rx: 0.50, rz: 0.12, ry: 1.8 },
      { ox: 0.06, oz: 0.10, oy: 0.07, rx: -0.32, rz: 0.35, ry: 0.9 },
    ].map((s) => ({
      x: cx + s.ox * span,
      y: topY + s.oy * ly,
      z: cz + s.oz * span,
      rx: s.rx,
      ry: s.ry,
      rz: s.rz,
    }));

    this.scrollBasket = {
      obj: basketObj,
      group,
      slots,
      span,
      ly,
      topY,
      scrolls: new Array(slots.length).fill(null),
      nextSlot: 0,
      falling: [],
    };
    // 2 Dec: no test scrolls - a scroll only lands here when a paid job prints its ticket
    this.basketBubble = null;
  }

  countBasketScrolls() {
    const sb = this.scrollBasket;
    if (!sb) return 0;
    let n = 0;
    for (const s of sb.scrolls) {
      if (s && !sb.falling.some((f) => f.mesh === s)) n++;
    }
    return n;
  }

  takeScrollFromBasket() {
    const sb = this.scrollBasket;
    if (!sb) return false;
    // Oldest job first (scrolls fill the first empty slot)
    const order = sb.scrolls.map((s, i) => i).sort((a, b) => (sb.scrolls[a]?.userData.job?.ts ?? 0) - (sb.scrolls[b]?.userData.job?.ts ?? 0));
    for (const i of order) {
      const s = sb.scrolls[i];
      if (!s || sb.falling.some((f) => f.mesh === s)) continue;
      sb.group.remove(s);
      sb.scrolls[i] = null;
      return s.userData.job ?? true;
    }
    return false;
  }

  spawnScrollInBasket(animateDrop = true, job = null) {
    const sb = this.scrollBasket;
    if (!sb) return;
    // Prefer the first empty slot in the pipeline basket so robot pickups free room naturally
    let idx = sb.scrolls.findIndex((s) => !s);
    if (idx < 0) {
      idx = sb.nextSlot % sb.slots.length;
      sb.nextSlot++;
      if (sb.scrolls[idx]) {
        sb.group.remove(sb.scrolls[idx]);
        sb.scrolls[idx] = null;
      }
    }
    const slot = sb.slots[idx];
    const scroll = createScrollMesh(sb.span * 0.088, sb.span * 0.58);
    scroll.rotation.set(slot.rx, slot.ry, slot.rz);
    scroll.userData.job = job;
    if (animateDrop) {
      scroll.position.set(slot.x, sb.topY + sb.ly * 0.72, slot.z);
      sb.falling.push({ mesh: scroll, targetY: slot.y, startY: scroll.position.y, t: 0, dur: 0.45 });
    } else {
      scroll.position.set(slot.x, slot.y, slot.z);
    }
    sb.group.add(scroll);
    sb.scrolls[idx] = scroll;
  }

  updateTicketScrolls(dt) {
    const sb = this.scrollBasket;
    const tm = this.ticketMachine;
    if (tm) {
      if (!tm.job && tm.queue.length) { // the next paid job: pull the lever, print its ticket
        tm.job = tm.queue.shift();
        tm.t = 0;
        tm.dropped = false;
        tm.action.reset();
        tm.action.paused = false;
        tm.action.play();
        this.board?.setStatus(tm.job.id, 'printing');
      }
      if (tm.job) {
        tm.t += dt;
        // the ticket tears off and reaches the basket at ~0.72 of the 3.6 s Print clip
        if (!tm.dropped && tm.t >= tm.duration * 0.72) {
          tm.dropped = true;
          if (sb) this.spawnScrollInBasket(true, tm.job);
          this.board?.setStatus(tm.job.id, 'basket');
        }
        if (tm.t >= tm.duration) { // back to rest until the next job
          tm.action.time = 0;
          tm.action.paused = true;
          tm.job = null;
        }
      }
    }
    if (!sb) return;
    for (let i = sb.falling.length - 1; i >= 0; i--) {
      const f = sb.falling[i];
      f.t += dt;
      const p = Math.min(1, f.t / f.dur);
      // Smooth ease-out bounce settle into basket
      const ease = 1 - Math.pow(1 - p, 3);
      f.mesh.position.y = f.startY + (f.targetY - f.startY) * ease;
      if (p >= 1) sb.falling.splice(i, 1);
    }
    // 2 Dec (user: "place when one has a speech bubble rotating on top of basket"): a spinning bubble over the basket
    // while it holds a job
    if (this.basketBubble) {
      const waiting = sb.scrolls.filter((x) => x && !sb.falling.some((f) => f.mesh === x)).map((x) => x.userData.job).filter(Boolean);
      waiting.sort((a, b) => a.ts - b.ts);
      if (waiting.length) this.basketBubble.set('🎫', waiting.length === 1 ? 'NEW JOB' : `${waiting.length} JOBS`, `${waiting[0].ticket} · ${waiting[0].toolName}`.slice(0, 22));
      else this.basketBubble.set('');
      if ((this.bubbleRefresh = (this.bubbleRefresh ?? 0) - dt) <= 0) { this.bubbleRefresh = 1; this.placeBasketBubble(); }
      this.basketBubble.update(dt, this.camera);
    }
  }

  placeBasketBubble() {
    const sb = this.scrollBasket;
    if (!sb || !this.basketBubble) return;
    const b = new THREE.Box3().setFromObject(sb.obj);
    const c = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3());
    // in front of the machine (into the room, +x off the -x wall), above the basket's rim
    this.basketBubble.group.position.set(c.x + size.x * 0.25, b.max.y + size.y * 0.9, c.z);
  }

  /** 2 Dec: a paid job arrived - queue its ticket at the machine and list it on the arrivals board */
  receiveJob(job) {
    if (!job?.id || this.seenJobs?.has(job.id)) return;
    (this.seenJobs ??= new Set()).add(job.id);
    this.board?.addJob(job, 'printing');
    if (this.ticketMachine) this.ticketMachine.queue.push(job);
    else if (this.scrollBasket) { this.spawnScrollInBasket(true, job); this.board?.setStatus(job.id, 'basket'); }
  }

  /** run fn after `t` seconds of room time (stops with the room) */
  later(t, fn) { this.timers.push({ t, fn }); }

  /** poll the workshop's job queue (server/workshopJobs.js); only jobs that arrive while the room is open print */
  startJobFeed() {
    const { feed = '/api/workshop/jobs', poll = 6000 } = this.jobsOptions === true ? {} : this.jobsOptions;
    let since = 0;
    const tick = async () => {
      if (this.disposed) return;
      try {
        const r = await fetch(`${feed}?since=${since}`, { cache: 'no-store' });
        const d = await r.json();
        if (this.disposed || !d?.ok) return;
        if (!since) { // first look: today's earlier orders go on the board as received, nothing prints
          const day = d.now - 12 * 3600e3;
          this.seenJobs ??= new Set();
          const recent = (d.jobs ?? []).filter((j) => j.ts > day).reverse();
          for (const j of recent) { this.seenJobs.add(j.id); this.board?.addJob(j, 'arrived'); }
          this.boardBacklog = recent;
          for (const j of d.jobs ?? []) this.seenJobs.add(j.id);
        } else {
          for (const j of [...(d.jobs ?? [])].reverse()) this.receiveJob(j);
        }
        since = d.now;
      } catch { /* feed offline: try again next time */ }
      finally { if (!this.disposed) this.jobTimer = setTimeout(tick, poll); }
    };
    tick();
  }

  /**
   * 2 Dec (user: "face the robot arm toward the table"): turn a rigged arm stood on a table so it reaches over the
   * table's middle. Its reach is measured from the rig: base -> claw at rest.
   */
  /** the box of the furniture an item stands on (the one whose footprint holds it, highest first) */
  tableUnder(obj) {
    const bp = (obj.getObjectByName('Base') ?? obj).getWorldPosition(new THREE.Vector3());
    let table = null;
    for (const f of this.furniture ?? []) {
      if (f === obj) continue;
      const b = new THREE.Box3().setFromObject(f);
      if (bp.x >= b.min.x && bp.x <= b.max.x && bp.z >= b.min.z && bp.z <= b.max.z && b.max.y <= bp.y + 0.02 && (!table || b.max.y > table.max.y)) table = b;
    }
    return table;
  }

  faceTable(obj, mixer, clip) {
    obj.updateMatrixWorld(true);
    const base = obj.getObjectByName('Base') ?? obj;
    const claw = obj.getObjectByName('TCP') ?? obj.getObjectByName('Claw') ?? obj.getObjectByName('Wrist');
    if (!claw) return;
    const bp = base.getWorldPosition(new THREE.Vector3());
    // where it reaches down to pick: the claw at its lowest point in the loop
    const cp = claw.getWorldPosition(new THREE.Vector3());
    if (mixer && clip) {
      let low = Infinity;
      const p = new THREE.Vector3();
      for (let i = 0; i <= 24; i++) {
        mixer.setTime((clip.duration * i) / 24);
        obj.updateMatrixWorld(true);
        claw.getWorldPosition(p);
        if (p.y < low && Math.hypot(p.x - bp.x, p.z - bp.z) > 1e-4) { low = p.y; cp.copy(p); }
      }
      mixer.setTime(0);
    }
    const reachYaw = Math.atan2(cp.x - bp.x, cp.z - bp.z);
    const table = this.tableUnder(obj);
    if (!table) return;
    const tc = table.getCenter(new THREE.Vector3());
    const wantYaw = Math.atan2(tc.x - bp.x, tc.z - bp.z);
    // turn about the base so it stays on its spot
    const turn = wantYaw - reachYaw;
    const pivot = bp.clone();
    obj.rotation.y += turn;
    obj.position.sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(pivot);
    obj.updateMatrixWorld(true);
  }

  /**
   * 2 Dec (user: "add more joint and movement animation"): layered motion on top of the arm's Pick loop - the turret
   * sweeps, the shoulder and elbow breathe, the wrist pitches and rolls, the claw twitches - each joint on its own
   * rhythm so the loop never looks the same twice.
   */
  armMotion(obj, opts = {}, mixer = null, clip = null) {
    // the full routine: live 6-piece sci-fi assembly station on its own table (workshopFx.js createArmRig + armAssembly.js)
    const table = this.tableUnder(obj);
    const variant = (this._armCount = (this._armCount ?? 0) + 1) - 1;
    const rig = mixer && clip && table ? createArmRig(obj, mixer, clip, table, { scene: this.scene, variant }) : null;
    if (rig) {
      this.postMix.push((dt) => rig.update(dt));
      obj.userData.armRig = rig;
      const stationTag = variant % 2 === 0 ? 'core' : 'drone';
      const saved = this.loadSavedLayout();
      if (rig.station) {
        const registerPart = (id, partObj) => {
          const origPos = partObj.position.clone();
          const origRotY = partObj.rotation.y;
          const sv = saved[id];
          if (sv && Number.isFinite(sv.x) && Number.isFinite(sv.y) && Number.isFinite(sv.z)) {
            partObj.position.set(sv.x, sv.y, sv.z);
            if (Number.isFinite(sv.rotY)) partObj.rotation.y = sv.rotY;
            partObj.updateMatrixWorld(true);
          }
          this.placedItems.push({
            id,
            obj: partObj,
            opts: { id, onTop: true, buildable: true },
            origPos,
            origRotY,
            isWall: false,
            isOnTop: true,
            isWander: false,
          });
        };
        registerPart(`build-${stationTag}-pedestal`, rig.station.pedestal);
        registerPart(`build-${stationTag}-tray`, rig.station.tray);
        rig.recomputeTargets?.();
      }
      (this.armRigs ??= []).push({
        id: obj.name || `robot-arm-${variant}`,
        getDebugState: () => rig.getDebugState?.() ?? rig.station?.getDebugState?.() ?? {},
        recomputeTargets: () => rig.recomputeTargets?.(),
      });
      return;
    }
    // otherwise: layered sway on top of its own clip
    const amp = typeof opts === 'object' ? (opts.amount ?? 1) : 1;
    const joints = [
      ['Turret', 'y', 0.38, 0.31, 0],
      ['UpperArm', 'x', 0.16, 0.53, 1.3],
      ['Forearm', 'x', 0.22, 0.71, 2.1],
      ['Wrist', 'x', 0.35, 0.97, 0.4],
      ['Wrist', 'z', 0.9, 0.43, 2.6],
      ['Claw', 'y', 1.2, 0.37, 1.7],
    ].map(([name, axis, a, f, ph]) => ({ bone: obj.getObjectByName(name), axis, a: a * amp, f, ph })).filter((j) => j.bone);
    const fingers = [];
    obj.traverse((o) => { if (o.isBone && /finger/i.test(o.name)) fingers.push(o); });
    const saved = new Map();
    const applied = new Map();
    let t = Math.random() * 10;
    const axes = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
    const q = new THREE.Quaternion();
    this.postMix.push((dt) => {
      t += dt;
      const bones = new Set([...joints.map((j) => j.bone), ...fingers]);
      // clips that don't key a joint leave last frame's offset on it: put it back before adding this frame's
      for (const b of bones) {
        if (applied.has(b) && b.quaternion.equals(applied.get(b))) b.quaternion.copy(saved.get(b));
        saved.set(b, b.quaternion.clone());
      }
      for (const j of joints) {
        const v = Math.sin(t * j.f * Math.PI * 2 * 0.5 + j.ph) * 0.6 + Math.sin(t * j.f * 1.7 + j.ph * 2) * 0.4;
        q.setFromAxisAngle(axes[j.axis], v * j.a);
        j.bone.quaternion.multiply(q);
      }
      fingers.forEach((b, i) => {
        q.setFromAxisAngle(axes.z, Math.sin(t * 5.3 + i * Math.PI) * 0.06 * amp);
        b.quaternion.multiply(q);
      });
      for (const b of bones) applied.set(b, b.quaternion.clone());
    });
  }

  clearDeskBlueprint() {
    if (!this.activeDeskBlueprint) return;
    this.scene.remove(this.activeDeskBlueprint.group);
    this.activeDeskBlueprint.dispose?.();
    this.activeDeskBlueprint = null;
  }

  /**
   * 30 Nov + 1 Dec (user: "make sure the robot never glitches or stops stop is idle. turn the scroll colour like
   * architect blua with white grid, comes from ticket machine - scroll basket - robot picks scroll up - walks over
   * to the front table - unfolds it on the front desk and casssualy looks / studys it. pipeline basket of scrolls"):
   * Glitch-free A* navigation where stationary/paused always plays Idle, running the continuous blueprint scroll
   * pipeline from the scroll basket to the front table with smooth unfolding & casual studying.
   */
  wander(obj, clips, mixer, room, { around = [0, 0], radius = [0.2, 0.3], maxStep = 1.1, walk = 1.05,
    agentRadius = null }) {
    const get = (n) => clips.find((a) => a.name === n);
    if (!get('Walk') || !get('Idle')) return;
    mixer.stopAllAction();
    const rs = room.getSize(new THREE.Vector3());
    const cfg = this.collisionConfig;
    const collideOn = cfg.enabled !== false;
    const colRadius = rs.x * (agentRadius ?? cfg.agentRadius ?? 0.045);
    const floorY = obj.position.y;
    const hasSit = Boolean(get('Sit'));
    const hasReach = Boolean(get('Open Door'));
    const hasAgree = Boolean(get('Agree'));

    const cx = room.min.x + rs.x * (0.5 + around[0]), cz = room.min.z + rs.z * (0.5 + around[1]);
    const scale = obj.scale.x;
    let ang = Math.atan2(obj.position.x - cx, obj.position.z - cz);
    let cur = null, curName = '', state = 'idle_decide', timer = 1.2, legs = 0, speed = walk, dir = 1, stuckTime = 0;
    let lastFootGapPx = 0, lastFootGapWorld = 0;
    let path = [], wpIdx = 0;
    let targetSeat = null, standSpot = null, transT = 0, transStart = null, transEnd = null;
    let hasScroll = false, pipelineCycles = 0, boxedIn = 0;
    let taskFaceYaw = obj.rotation.y, taskElapsed = 0, taskTaken = false, taskUnfolded = false, taskAgreed = false;
    let studyDuration = 7.2, blueprintProgress = 0;
    let deskGoal = null;
    const actionsByName = new Map();

    // 2 Dec (user: "when robot grabs a scroll, re target his fingers to wrap around the scroll, scroll within fingers"):
    // the carried scroll is a slim roll laid across his right palm; each frame, after the animation has posed him, his
    // fingers and thumb curl round it (applyGrip) and the roll is put exactly inside them.
    obj.updateMatrixWorld(true);
    const hand = findHand(obj, 'Right');
    const heldScroll = createScrollMesh(rs.x * 0.0034, rs.x * 0.05);
    heldScroll.visible = false;
    this.scene.add(heldScroll);
    let grip = 0;
    const gripFrame = { pos: new THREE.Vector3(), axis: new THREE.Vector3(), normal: new THREE.Vector3() };
    const gripSaved = new Map(), gripApplied = new Map();
    const gripBones = hand ? [...hand.fingers.flat(), ...(hand.thumb ?? [])] : [];
    const Y = new THREE.Vector3(0, 1, 0);
    if (hand) this.postMix.push((dt) => {
      // clips without finger keys leave last frame's curl on: put the animated pose back first
      for (const b of gripBones) {
        if (gripApplied.has(b) && b.quaternion.equals(gripApplied.get(b))) b.quaternion.copy(gripSaved.get(b));
        gripSaved.set(b, b.quaternion.clone());
      }
      grip += ((hasScroll ? 1 : 0) - grip) * Math.min(1, dt * 9);
      if (grip < 0.002 && !hasScroll) { heldScroll.visible = false; return; }
      applyGrip(hand, grip, gripFrame);
      for (const b of gripBones) gripApplied.set(b, b.quaternion.clone());
      heldScroll.visible = hasScroll;
      if (hasScroll) {
        heldScroll.position.copy(gripFrame.pos);
        heldScroll.quaternion.setFromUnitVectors(Y, gripFrame.axis);
      }
    });

    const setHeldScroll = (on) => {
      hasScroll = !!on;
      if (!hand) heldScroll.visible = false;
    };

    // 2 Dec: what he's doing on the TV's arrivals board (floating speech bubbles removed)
    let job = null;
    const say = () => {
      const tk = job?.ticket ?? '';
      const tool = job?.toolName ?? '';
      const map = {
        walk_to_basket: ['🎫', 'New ticket…', 'Collecting it', `Collecting ticket ${tk}`.trim()],
        pickup_scroll: ['🎫', 'Got it…', tk, `Picking up ticket ${tk}`.trim()],
        walk_to_desk: ['📜', 'Reading…', tk, `Reading ticket ${tk} · ${tool}`.trim()],
        unfold_scroll: ['📜', 'Opening plans…', tool, `Opening the plans for ${tool || 'the job'}`],
        study_scroll: ['🛠', 'Working…', tool, `Working on ${tool || 'the job'} with AI`],
        rollup_scroll: ['✅', 'Review…', tk, `Sending ${tk} to private review`.trim()],
      }[state];
      if (map && job) {
        this.board?.setAgent(map[0], map[3], 'busy');
      } else {
        const sitting = state === 'sit' || state === 'sit_enter';
        this.board?.setAgent(sitting ? '☕' : '🤖', sitting ? 'On a short break - back for the next ticket' : 'Waiting for the next order', 'idle');
      }
    };

    // Rock-solid animation switcher: always cancels stale fade-outs so clips can NEVER drop to 0 weight or freeze
    const play = (n, fade = 0.25) => {
      const targetName = get(n) ? n : 'Idle';
      const clip = get(targetName);
      if (!clip) return;
      if (curName === targetName && cur && cur.isRunning() && cur.getEffectiveWeight() > 0.05) return;
      for (const [k, act] of actionsByName) {
        if (k !== targetName && k !== curName) {
          act.stopFading();
          act.stop();
        }
      }
      const next = mixer.clipAction(clip);
      actionsByName.set(targetName, next);
      next.stopFading();
      next.enabled = true;
      next.paused = false;
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
      next.setEffectiveTimeScale(1);
      next.setEffectiveWeight(1);
      if (cur && cur !== next && fade > 0) {
        cur.stopFading();
        next.reset().play();
        cur.crossFadeTo(next, fade, false);
      } else {
        mixer.stopAllAction();
        next.reset().play();
      }
      cur = next;
      curName = targetName;
    };

    // Smooth yaw turn toward target angle with strict angular velocity clamp (zero snap/jitter)
    const turnToward = (targetYaw, dt, rate = 5.2) => {
      const diff = Math.atan2(Math.sin(targetYaw - obj.rotation.y), Math.cos(targetYaw - obj.rotation.y));
      const maxTurn = dt * rate;
      obj.rotation.y += Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, dt * 6.5)));
      return diff;
    };

    // Find the closest strictly clear standing spot around a target world Box3, preferring room-facing candidates
    const pickClearSpotAround = (box, preferDirX = 0, preferDirZ = 1, extraDist = 0.04) => {
      const bc = box.getCenter(new THREE.Vector3());
      const bs = box.getSize(new THREE.Vector3());
      const padX = bs.x * 0.5 + colRadius + rs.x * extraDist;
      const padZ = bs.z * 0.5 + colRadius + rs.x * extraDist;
      const cands = [
        [bc.x + preferDirX * padX, bc.z + preferDirZ * padZ],
        [bc.x + padX, bc.z],
        [bc.x, bc.z + padZ],
        [bc.x - padX, bc.z],
        [bc.x, bc.z - padZ],
        [bc.x + padX * 0.85, bc.z + padZ * 0.85],
        [bc.x - padX * 0.85, bc.z + padZ * 0.85],
        [bc.x + padX * 0.85, bc.z - padZ * 0.85],
        [bc.x - padX * 0.85, bc.z - padZ * 0.85],
        [bc.x + preferDirX * (padX + rs.x * 0.05), bc.z + preferDirZ * (padZ + rs.x * 0.05)],
      ];
      if (!this.walkBounds) return { x: cands[0][0], z: cands[0][1], faceYaw: Math.atan2(bc.x - cands[0][0], bc.z - cands[0][1]) };
      const valid = cands.filter(([ax, az]) => isSpotClear(ax, az, colRadius, this.walkBounds, this.obstacles));
      if (!valid.length) return null;
      valid.sort((a, b) => {
        const da = Math.hypot(a[0] - (bc.x + preferDirX * padX), a[1] - (bc.z + preferDirZ * padZ));
        const db = Math.hypot(b[0] - (bc.x + preferDirX * padX), b[1] - (bc.z + preferDirZ * padZ));
        return da - db;
      });
      for (const [ax, az] of valid) {
        if (findGridPath(obj.position.x, obj.position.z, ax, az, colRadius, this.walkBounds, this.obstacles)) {
          return { x: ax, z: az, faceYaw: Math.atan2(bc.x - ax, bc.z - az) };
        }
      }
      return null;
    };

    const getBasketTarget = () => {
      if (!this.scrollBasket?.obj) return null;
      this.scrollBasket.obj.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(this.scrollBasket.obj);
      // Basket hangs on -X wall, so +X (into room) is the natural open approach side
      return pickClearSpotAround(b, 1, 0.25, 0.045);
    };

    // 2 Dec (user: "he should open his plans on the other desk facing forward"): the desk marked planDesk (else
    // frontDesk); with planFrom: 'back' he stands on its far side (-z) so he faces out into the room, towards you.
    const getFrontDeskTarget = () => {
      const deskItem =
        this.placedItems.find((it) => it.opts.planDesk) ||
        this.placedItems.find((it) => it.opts.frontDesk || it.id === 'workbench-2') ||
        this.placedItems.find((it) => it.opts.model?.includes('workshop-organizer-table'));
      if (!deskItem) return null;
      deskItem.obj.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(deskItem.obj);
      const dc = b.getCenter(new THREE.Vector3());
      const ds = b.getSize(new THREE.Vector3());
      const fromBack = deskItem.opts.planFrom === 'back';
      // the plans: on the desk's middle, nearer his side (clear of the tablets at the desk's ends)
      const bpX = fromBack ? dc.x : dc.x - ds.x * 0.19;
      const bpZ = fromBack ? dc.z - ds.z * 0.06 : dc.z + ds.z * 0.04;
      const ray = new THREE.Raycaster(new THREE.Vector3(bpX, b.max.y + 0.5, bpZ), new THREE.Vector3(0, -1, 0));
      const hitY = ray.intersectObject(deskItem.obj, true)[0]?.point.y ?? b.max.y;
      const stand = fromBack ? pickClearSpotAround(b, 0, -1, 0.02) : pickClearSpotAround(b, -0.35, 1, 0.035);
      if (!stand) return null;
      return {
        deskItem,
        standX: stand.x,
        standZ: stand.z,
        faceYaw: Math.atan2(bpX - stand.x, bpZ - stand.z),
        bpX,
        bpY: hitY,
        bpZ,
        bpW: ds.x * 0.44,
        bpD: ds.z * 0.56,
        bpRotY: deskItem.obj.rotation.y + (fromBack ? Math.PI : 0),
      };
    };

    // Calibrate the character's Sit rig once (lock XZ Hips drift + measure seated pelvis/thigh/foot bone offsets)
    const sitClip = get('Sit');
    if (sitClip) lockSitClipXZ(sitClip);
    const sitRig = sitClip ? calibrateSeatedRig(obj, sitClip) : null;
    let sitElapsed = 0;

    const getSeatPose = (seat) => {
      const roomFloorY = this.walkBounds?.floorY ?? room.min.y;
      const chairSeat = measureChairSeat(seat.obj, roomFloorY, seat.seatOpts);
      const rootPose = sitRig
        ? computeSeatedRootTransform(chairSeat, sitRig, roomFloorY, seat.seatOpts)
        : { x: chairSeat.seatX, y: floorY, z: chairSeat.seatZ, yaw: chairSeat.seatYaw };
      const approach = pickChairApproachSpot(
        chairSeat, colRadius, rs.x, this.walkBounds, this.obstacles, [cx, cz], isSpotClear,
      );
      return {
        seatX: rootPose.x,
        seatY: rootPose.y,
        seatZ: rootPose.z,
        cushionY: chairSeat.cushionY,
        seatYaw: rootPose.yaw,
        approachX: approach.x,
        approachZ: approach.z,
        hasClearApproach: approach.hasClearApproach,
        method: chairSeat.method,
      };
    };

    const evictFromSeat = (chairObj) => {
      if (!targetSeat || (chairObj && targetSeat.obj !== chairObj)) return;
      if ((state === 'sit' || state === 'sit_enter' || state === 'sit_exit') && standSpot) {
        const fix = this.walkBounds
          ? resolveCollision(standSpot.x, standSpot.z, colRadius, this.walkBounds, this.obstacles)
          : standSpot;
        obj.position.set(fix.x, floorY, fix.z);
      } else {
        obj.position.y = floorY;
      }
      targetSeat = null;
      standSpot = null;
      path = [];
      state = 'idle_decide';
      timer = 0.8;
      play('Idle', 0.25);
    };

    const planPathTo = (gx, gz) => {
      if (!collideOn || !this.walkBounds) { path = [[gx, gz]]; wpIdx = 0; return true; }
      const p = findGridPath(obj.position.x, obj.position.z, gx, gz, colRadius, this.walkBounds, this.obstacles);
      if (!p || !p.length) return false;
      path = p;
      wpIdx = 0;
      return true;
    };

    const pick = () => {
      stuckTime = 0;
      if (Math.random() < 0.2) dir = -dir;
      const wb = this.walkBounds;
      if (!collideOn || !wb) {
        ang += dir * (0.5 + Math.random() * (maxStep - 0.5));
        const r = rs.x * (radius[0] + Math.random() * (radius[1] - radius[0]));
        path = [[cx + Math.sin(ang) * r, cz + Math.cos(ang) * r]];
        wpIdx = 0;
        return true;
      }
      for (let tries = 0; tries < 20; tries++) {
        const candAng = ang + dir * (0.45 + Math.random() * (maxStep - 0.35)) + (tries > 8 ? (Math.random() - 0.5) * 2.4 : 0);
        const r = rs.x * (radius[0] + Math.random() * (radius[1] - radius[0]));
        const candX = cx + Math.sin(candAng) * r;
        const candZ = cz + Math.cos(candAng) * r;
        if (isSpotClear(candX, candZ, colRadius, wb, this.obstacles) && planPathTo(candX, candZ)) {
          ang = candAng;
          return true;
        }
      }
      for (let tries = 0; tries < 24; tries++) {
        const candX = wb.minX + colRadius + Math.random() * Math.max(0.01, (wb.maxX - wb.minX) - colRadius * 2);
        const candZ = wb.minZ + colRadius + Math.random() * Math.max(0.01, (wb.maxZ - wb.minZ) - colRadius * 2);
        if (isSpotClear(candX, candZ, colRadius, wb, this.obstacles) && planPathTo(candX, candZ)) {
          ang = Math.atan2(candX - cx, candZ - cz);
          return true;
        }
      }
      path = [];
      return false;
    };

    const tryStartBasketJob = () => {
      if (this.countBasketScrolls() <= 0) return false;
      const bt = getBasketTarget();
      if (!bt || !planPathTo(bt.x, bt.z)) return false;
      taskFaceYaw = bt.faceYaw;
      stuckTime = 0;
      speed = walk;
      state = 'walk_to_basket';
      return true;
    };

    const tryStartDeskDelivery = () => {
      const dtgt = getFrontDeskTarget();
      if (!dtgt || !planPathTo(dtgt.standX, dtgt.standZ)) return false;
      deskGoal = dtgt;
      taskFaceYaw = dtgt.faceYaw;
      stuckTime = 0;
      speed = walk;
      state = 'walk_to_desk';
      return true;
    };

    const tryPickSeat = () => {
      if (!hasSit || !this.seats.length || !this.walkBounds) return false;
      const shuffled = [...this.seats].sort(() => Math.random() - 0.5);
      for (const seat of shuffled) {
        const pose = getSeatPose(seat);
        if (!pose.hasClearApproach) continue;
        if (!planPathTo(pose.approachX, pose.approachZ)) continue;
        targetSeat = seat;
        standSpot = { x: pose.approachX, z: pose.approachZ };
        state = 'approach_seat';
        speed = walk;
        stuckTime = 0;
        return true;
      }
      return false;
    };

    const agentRec = {
      obj,
      radius: colRadius,
      isSeated: () => state === 'sit' || state === 'sit_enter' || state === 'sit_exit',
      isBusy: () => Boolean(job) && /scroll|basket|desk/.test(state),
      getDebugState: () => ({
        state,
        clip: curName,
        clipRunning: Boolean(cur?.isRunning?.()),
        clipWeight: cur ? Number(cur.getEffectiveWeight().toFixed(2)) : 0,
        x: obj.position.x,
        y: obj.position.y,
        z: obj.position.z,
        yaw: obj.rotation.y,
        wpCount: Math.max(0, path.length - wpIdx),
        hasScroll,
        basketCount: this.countBasketScrolls(),
        blueprintActive: Boolean(this.activeDeskBlueprint),
        blueprintProgress: Number(blueprintProgress.toFixed(2)),
        footGapPx: Number(lastFootGapPx.toFixed(3)),
        footGapWorld: Number(lastFootGapWorld.toFixed(5)),
      }),
      evictFromSeat,
      sitNow: (seatIndex = 0) => {
        if (!hasSit || !this.seats.length) return false;
        const s = this.seats[seatIndex % this.seats.length];
        const pose = getSeatPose(s);
        setHeldScroll(false);
        targetSeat = s;
        standSpot = { x: pose.approachX, z: pose.approachZ };
        obj.position.set(pose.seatX, pose.seatY, pose.seatZ);
        obj.rotation.y = pose.seatYaw;
        state = 'sit';
        timer = 7.0;
        play('Sit', 0.2);
        return true;
      },
      // Helper for verification/demo: jump straight into studying an unfolded blueprint at the front desk
      studyNow: () => {
        const dtgt = getFrontDeskTarget();
        if (!dtgt) return false;
        this.clearDeskBlueprint();
        setHeldScroll(false);
        obj.position.set(dtgt.standX, floorY, dtgt.standZ);
        obj.rotation.y = dtgt.faceYaw;
        deskGoal = dtgt;
        taskFaceYaw = dtgt.faceYaw;
        const bp = createUnfoldingBlueprint(dtgt.bpW, dtgt.bpD);
        bp.group.position.set(dtgt.bpX, dtgt.bpY, dtgt.bpZ);
        bp.group.rotation.y = dtgt.bpRotY;
        bp.setProgress(1);
        this.scene.add(bp.group);
        this.activeDeskBlueprint = bp;
        blueprintProgress = 1;
        state = 'study_scroll';
        taskElapsed = 0;
        taskAgreed = false;
        studyDuration = 7.5;
        play('Idle', 0.2);
        return true;
      },
      walkToSeat: () => {
        if (state === 'sit' || state === 'sit_enter' || state === 'approach_seat') return true;
        if (state === 'study_scroll' || state === 'unfold_scroll' || state === 'rollup_scroll') {
          this.clearDeskBlueprint();
          setHeldScroll(false);
        }
        return tryPickSeat();
      },
      patrolNow: () => {
        if (state === 'sit' || state === 'sit_enter') {
          state = 'sit_exit';
          timer = 0.65;
          play('Idle', 0.25);
          return true;
        }
        if (state === 'study_scroll' || state === 'unfold_scroll') {
          state = 'rollup_scroll';
          taskElapsed = 0;
          return true;
        }
        state = 'idle_decide';
        timer = 0.05;
        return true;
      },
      emote: (preferred = ['Wave', 'Agree', 'Victory', 'Dance', 'Jump']) => {
        if (state === 'sit' || state === 'sit_enter' || state === 'sit_exit') return false;
        const clipName = preferred.find((n) => actions.has(n));
        if (!clipName) return false;
        state = 'trick';
        timer = 2.6;
        play(clipName, 0.2);
        return true;
      },
    };
    this.agents.push(agentRec);

    // Ensure starting position is cleanly clear of obstacles & bounds
    if (collideOn && this.walkBounds) {
      const startFix = resolveCollision(obj.position.x, obj.position.z, colRadius, this.walkBounds, this.obstacles);
      obj.position.x = startFix.x;
      obj.position.z = startFix.z;
    }

    play('Idle', 0);
    this.walkers.push((dt) => {
      // Self-healing watchdog: robot NEVER freezes with a stopped or zero-weight clip
      if (!cur || !cur.isRunning()) play('Idle', 0.15);
      say();

      // 2-phase sit_enter (0.55s): first turn cleanly at chair front (0..0.32), then cubic-ease onto calibrated seat cushion
      if (state === 'sit_enter') {
        if (!targetSeat) { state = 'idle_decide'; timer = 0.8; play('Idle'); return; }
        transT = Math.min(1, transT + dt / 0.55);
        const pose = getSeatPose(targetSeat);
        turnToward(pose.seatYaw, dt, 7.5);
        const moveP = Math.max(0, Math.min(1, (transT - 0.25) / 0.75));
        const ease = 1 - Math.pow(1 - moveP, 3);
        obj.position.set(
          transStart.x + (pose.seatX - transStart.x) * ease,
          transStart.y + (pose.seatY - transStart.y) * ease,
          transStart.z + (pose.seatZ - transStart.z) * ease,
        );
        if (transT >= 0.22) play('Sit', 0.32);
        if (transT >= 1) {
          state = 'sit';
          sitElapsed = 0;
          timer = 5.5 + Math.random() * 2.5;
          play('Sit', 0.2);
        }
        return;
      }

      // Seated idle on lounge chair cushion (calibrated root pose + subtle relaxed look sway)
      if (state === 'sit') {
        if (!targetSeat) { state = 'idle_decide'; timer = 0.8; play('Idle'); return; }
        if (this.countBasketScrolls() > 0 && timer > 1.2) timer = 1.2; // a ticket landed: break's over
        sitElapsed += dt;
        const pose = getSeatPose(targetSeat);
        const k = Math.min(1, dt * 8);
        obj.position.x += (pose.seatX - obj.position.x) * k;
        obj.position.z += (pose.seatZ - obj.position.z) * k;
        obj.position.y += (pose.seatY - obj.position.y) * k;
        // Gentle seated gaze sway (±5°) while staying locked to the cushion
        const seatedSway = Math.sin(sitElapsed * 0.65) * 0.08;
        turnToward(pose.seatYaw + seatedSway, dt, 3.5);
        play('Sit', 0.25);
        if ((timer -= dt) <= 0) {
          const exitFix = this.walkBounds
            ? resolveCollision(pose.approachX, pose.approachZ, colRadius, this.walkBounds, this.obstacles)
            : { x: pose.approachX, z: pose.approachZ };
          transStart = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
          transEnd = { x: exitFix.x, y: floorY, z: exitFix.z };
          transT = 0;
          state = 'sit_exit';
          play('Idle', 0.3);
        }
        return;
      }

      // Smooth stand-up glide off the chair cushion onto clear oak floor (0.5s, zero snap)
      if (state === 'sit_exit') {
        transT = Math.min(1, transT + dt / 0.5);
        const ease = 1 - Math.pow(1 - transT, 3);
        obj.position.set(
          transStart.x + (transEnd.x - transStart.x) * ease,
          transStart.y + (transEnd.y - transStart.y) * ease,
          transStart.z + (transEnd.z - transStart.z) * ease,
        );
        if (transT >= 1) {
          targetSeat = null;
          standSpot = null;
          state = 'idle_decide';
          timer = 0.9;
          play('Idle', 0.25);
        }
        return;
      }

      // Picking an architect-blue scroll out of the pipeline basket
      if (state === 'pickup_scroll') {
        obj.position.y += (floorY - obj.position.y) * Math.min(1, dt * 10);
        turnToward(taskFaceYaw, dt, 5.5);
        taskElapsed += dt;
        if (taskElapsed < 0.6 && hasReach) play('Open Door', 0.22);
        else play('Idle', 0.25);
        if (!taskTaken && taskElapsed >= 0.42) {
          taskTaken = true;
          const got = this.takeScrollFromBasket();
          job = got && typeof got === 'object' ? got : job;
          if (job) this.board?.setStatus(job.id, 'reading');
          setHeldScroll(got || true);
        }
        if (taskElapsed >= 1.25) {
          if (!tryStartDeskDelivery()) {
            setHeldScroll(false);
            if (job) { this.spawnScrollInBasket(false, job); this.board?.setStatus(job.id, 'basket'); job = null; }
            state = 'idle_decide';
            timer = 1.2;
            play('Idle', 0.25);
          }
        }
        return;
      }

      // Setting the scroll down on the front desk & unfolding it flat
      if (state === 'unfold_scroll') {
        obj.position.y += (floorY - obj.position.y) * Math.min(1, dt * 10);
        turnToward(taskFaceYaw, dt, 5.5);
        taskElapsed += dt;
        if (taskElapsed < 0.55 && hasReach) play('Open Door', 0.22);
        else play('Idle', 0.25);

        if (!taskUnfolded && taskElapsed >= 0.28 && deskGoal) {
          taskUnfolded = true;
          setHeldScroll(false);
          this.clearDeskBlueprint();
          const bp = createUnfoldingBlueprint(deskGoal.bpW, deskGoal.bpD);
          bp.group.position.set(deskGoal.bpX, deskGoal.bpY, deskGoal.bpZ);
          bp.group.rotation.y = deskGoal.bpRotY;
          this.scene.add(bp.group);
          this.activeDeskBlueprint = bp;
        }
        if (this.activeDeskBlueprint && taskUnfolded) {
          const p = Math.min(1, (taskElapsed - 0.28) / 1.05);
          const ease = 1 - Math.pow(1 - p, 3);
          blueprintProgress = ease;
          this.activeDeskBlueprint.setProgress(ease);
        }
        if (taskElapsed >= 1.45) {
          blueprintProgress = 1;
          this.activeDeskBlueprint?.setProgress(1);
          state = 'study_scroll';
          taskElapsed = 0;
          taskAgreed = false;
          studyDuration = 6.8 + Math.random() * 2.0;
          if (job) this.board?.setStatus(job.id, 'working');
          play('Idle', 0.25);
        }
        return;
      }

      // Casually looking at and studying the unfolded blueprint on the front desk
      if (state === 'study_scroll') {
        obj.position.y += (floorY - obj.position.y) * Math.min(1, dt * 10);
        taskElapsed += dt;
        // Subtle organic gaze shift left/right across the blueprint while standing casually in Idle
        const glanceOffset = Math.sin(taskElapsed * 0.95) * 0.14;
        turnToward(taskFaceYaw + glanceOffset, dt, 2.2);
        if (!taskAgreed && hasAgree && taskElapsed >= 3.0 && taskElapsed < 4.65) {
          taskAgreed = true;
          play('Agree', 0.3);
        } else if (taskElapsed >= 4.65 || taskElapsed < 3.0) {
          play('Idle', 0.3);
        }
        if (taskElapsed >= studyDuration) {
          state = 'rollup_scroll';
          if (job) this.board?.setStatus(job.id, 'review');
          taskElapsed = 0;
          play('Idle', 0.25);
        }
        return;
      }

      // Smoothly roll up the studied blueprint and finish the cycle
      if (state === 'rollup_scroll') {
        obj.position.y += (floorY - obj.position.y) * Math.min(1, dt * 10);
        turnToward(taskFaceYaw, dt, 4.0);
        play('Idle', 0.25);
        taskElapsed += dt;
        const p = Math.max(0, 1 - taskElapsed / 0.7);
        blueprintProgress = p;
        this.activeDeskBlueprint?.setProgress(p);
        if (taskElapsed >= 0.78) {
          this.clearDeskBlueprint();
          blueprintProgress = 0;
          pipelineCycles++;
          if (job) { const done = job; this.later(6, () => this.board?.setStatus(done.id, 'done')); }
          job = null;
          state = 'idle_decide';
          timer = 1.1 + Math.random() * 0.8;
          play('Idle', 0.25);
        }
        return;
      }

      // Walking along clean A* grid waypoints (never glitches; stationary turning always uses Idle)
      if (state === 'move' || state === 'approach_seat' || state === 'walk_to_basket' || state === 'walk_to_desk') {
        obj.position.y += (floorY - obj.position.y) * Math.min(1, dt * 10);
        if (!path.length || wpIdx >= path.length) {
          state = 'idle_decide';
          timer = 0.9;
          play('Idle', 0.25);
          return;
        }
        const [tx, tz] = path[wpIdx];
        const dx = tx - obj.position.x, dz = tz - obj.position.z, dist = Math.hypot(dx, dz);
        // Follow A* waypoints directly for smooth, oscillation-free steering
        const targetYaw = Math.atan2(dx, dz);
        const diff = turnToward(targetYaw, dt, 4.8);
        const prevX = obj.position.x, prevZ = obj.position.z;

        // Strictly enforce "stop is idle": only play Walk when actually stepping forward
        if (Math.abs(diff) < 1.15) {
          const isFinalWp = wpIdx === path.length - 1;
          const slowDown = isFinalWp && dist < rs.x * 0.08 ? Math.max(0.45, dist / (rs.x * 0.08)) : 1;
          const step = Math.min(dist, speed * scale * dt * slowDown * Math.max(0.35, Math.cos(diff)));
          obj.position.x += Math.sin(obj.rotation.y) * step;
          obj.position.z += Math.cos(obj.rotation.y) * step;
          play('Walk', 0.22);
        } else {
          play('Idle', 0.22);
        }

        if (collideOn && this.walkBounds) {
          const peers = this.agents.filter((a) => a !== agentRec && !a.isSeated?.()).map((a) => ({ x: a.obj.position.x, z: a.obj.position.z, radius: a.radius }));
          const res = resolveCollision(obj.position.x, obj.position.z, colRadius, this.walkBounds, this.obstacles, peers);
          obj.position.x = res.x;
          obj.position.z = res.z;
          const moved = Math.hypot(obj.position.x - prevX, obj.position.z - prevZ);
          if (Math.abs(diff) < 1.15 && moved < 0.0008 * rs.x) {
            stuckTime += dt;
            if (stuckTime > 0.65) {
              // Gracefully abort stuck leg into calm Idle instead of jittering against furniture
              stuckTime = 0;
              if (state === 'approach_seat') targetSeat = null;
              if (state === 'walk_to_desk') {
                // Retry fresh path to desk or put scroll down safely
                if (!tryStartDeskDelivery()) { setHeldScroll(false); state = 'idle_decide'; timer = 1.0; play('Idle', 0.25); }
              } else {
                state = 'idle_decide';
                timer = 0.8;
                play('Idle', 0.25);
              }
              return;
            }
          } else {
            stuckTime = Math.max(0, stuckTime - dt);
          }
        }

        const arriveThresh = wpIdx < path.length - 1 ? Math.max(0.055 * scale, colRadius * 0.72) : Math.max(0.05 * scale, colRadius * 0.6);
        if (Math.hypot(tx - obj.position.x, tz - obj.position.z) < arriveThresh) {
          wpIdx++;
          if (wpIdx >= path.length) {
            if (state === 'walk_to_basket') {
              state = 'pickup_scroll';
              taskElapsed = 0;
              taskTaken = false;
              play('Idle', 0.22);
            } else if (state === 'walk_to_desk') {
              state = 'unfold_scroll';
              taskElapsed = 0;
              taskUnfolded = false;
              play('Idle', 0.22);
            } else if (state === 'approach_seat' && targetSeat) {
              transStart = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
              transT = 0;
              state = 'sit_enter';
              play('Idle', 0.2);
            } else if (--legs > 0 && pick()) {
              play('Walk', 0.22);
            } else {
              state = 'idle_decide';
              timer = 1.4 + Math.random() * 0.8;
              play('Idle', 0.25);
            }
          }
        }
        return;
      }

      // Stationary decision state: ALWAYS calm Idle (stop is idle)
      obj.position.y += (floorY - obj.position.y) * Math.min(1, dt * 10);
      play('Idle', 0.25);
      if ((timer -= dt) <= 0) {
        // Prioritize the architect-blue scroll pipeline: basket -> front table -> unfold & study
        const doPipeline = true; // 2 Dec: a waiting ticket always comes first (breaks only when the basket is empty)
        if (doPipeline && tryStartBasketJob()) return;
        // Every 3rd cycle, take a short sit in a lounge chair or calm stroll, then right back to the basket
        if (hasSit && this.seats.length && Math.random() < 0.55 && tryPickSeat()) return;
        if (tryStartBasketJob()) return;
        if (pick()) {
          state = 'move';
          legs = 1;
          speed = walk;
          boxedIn = 0;
        } else {
          timer = 1.2;
          // 2 Dec: boxed in (left a chair into furniture, or a model was moved onto him) - step to the nearest clear floor
          if (++boxedIn >= 2 && this.walkBounds) {
            boxedIn = 0;
            const wb = this.walkBounds;
            let best = null;
            for (let r = colRadius; r < rs.x * 0.4 && !best; r += colRadius * 0.5) {
              for (let k = 0; k < 16; k++) {
                const a = (k / 16) * Math.PI * 2;
                const x = obj.position.x + Math.sin(a) * r, z = obj.position.z + Math.cos(a) * r;
                if (isSpotClear(x, z, colRadius, wb, this.obstacles)) { best = { x, z }; break; }
              }
            }
            if (best) { obj.position.x = best.x; obj.position.z = best.z; timer = 0.3; }
          }
        }
      }
    });

    // Strict [0px, 1px] min/max foot-to-floor clearance lock (runs every frame right after mixer.update)
    const footBones = [];
    obj.traverse((o) => {
      if (o.isBone && /(?:left|right).*(?:foot|toe)/i.test(o.name)) footBones.push(o);
    });
    const _fv = new THREE.Vector3();
    let soleOffset = null;
    const measureRestSoleOffset = () => {
      if (!footBones.length) return 0;
      obj.updateMatrixWorld(true);
      const restBox = new THREE.Box3().setFromObject(obj);
      let minBoneY = Infinity;
      for (const b of footBones) {
        b.getWorldPosition(_fv);
        if (_fv.y < minBoneY) minBoneY = _fv.y;
      }
      return Number.isFinite(minBoneY) && Number.isFinite(restBox.min.y)
        ? Math.max(0, minBoneY - restBox.min.y)
        : 0;
    };
    this.postMix.push(() => {
      if (!footBones.length) return;
      if (soleOffset === null) soleOffset = measureRestSoleOffset();
      obj.updateMatrixWorld(true);
      let minBoneY = Infinity;
      for (const b of footBones) {
        b.getWorldPosition(_fv);
        if (_fv.y < minBoneY) minBoneY = _fv.y;
      }
      if (!Number.isFinite(minBoneY)) return;
      const targetFloorY = this.visibleFloorY ?? this.walkBounds?.floorY ?? floorY;
      const liveSoleY = minBoneY - soleOffset;
      const camDist = Math.max(0.05, this.camera.position.distanceTo(obj.position));
      const vh = Math.max(1, this.canvas.clientHeight || 600);
      const onePxWorld = (2 * camDist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5))) / vh;
      const maxGap = Math.min(onePxWorld, rs.y * 0.004); // strict <= 1px max gap from sole to floor
      const seated = state === 'sit' || state === 'sit_enter' || state === 'sit_exit';
      if (seated) {
        if (liveSoleY < targetFloorY) {
          obj.position.y += targetFloorY - liveSoleY;
          obj.updateMatrixWorld(true);
        }
        const finalGap = Math.max(0, (minBoneY - soleOffset) - targetFloorY);
        lastFootGapWorld = finalGap;
        lastFootGapPx = onePxWorld > 1e-8 ? finalGap / onePxWorld : 0;
      } else {
        const clampedSoleY = Math.min(targetFloorY + maxGap, Math.max(targetFloorY, liveSoleY));
        const delta = clampedSoleY - liveSoleY;
        if (Math.abs(delta) > 1e-7) {
          obj.position.y += delta;
          obj.updateMatrixWorld(true);
        }
        const finalGap = clampedSoleY - targetFloorY;
        lastFootGapWorld = finalGap;
        lastFootGapPx = onePxWorld > 1e-8 ? finalGap / onePxWorld : 0;
      }
    });
  }

  // ── 3D Move Mode (1 Dec, user: "allow me to move the models in the room. make sure doesnt glitch") ──
  setMoveMode(on) {
    this.moveMode = !!on;
    this.moveToolbar.hidden = !this.moveMode;
    this.moveToolbar.style.display = this.moveMode ? 'flex' : 'none';
    this.canvas.style.cursor = this.moveMode ? 'pointer' : 'grab';
    if (!this.moveMode) {
      this.dragState = null;
      this.controls.enabled = true;
      this.selectItem(null);
    }
  }

  selectItem(item) {
    this.selectedItem = item;
    if (this.selectBox) {
      this.scene.remove(this.selectBox);
      this.selectBox.geometry?.dispose?.();
      this.selectBox.material?.dispose?.();
      this.selectBox = null;
    }
    const labelEl = this.moveToolbar.querySelector('[data-mv-label]');
    const rotBtn = this.moveToolbar.querySelector('[data-mv-rot]');
    if (item) {
      this.selectBox = new THREE.BoxHelper(item.obj, 0x22d3ee);
      this.scene.add(this.selectBox);
      if (labelEl) labelEl.textContent = `Selected: ${item.id}${item.isWall ? ' (wall)' : ''}`;
      if (rotBtn) rotBtn.disabled = item.isWall;
    } else {
      if (labelEl) labelEl.textContent = 'Move 3D · Click & drag any model';
      if (rotBtn) rotBtn.disabled = true;
    }
  }

  rotateSelected(deltaRad = Math.PI / 4) {
    const item = this.selectedItem;
    if (!item || item.isWall) return;
    // Evict any bot seated on this chair before rotating
    for (const a of this.agents) a.evictFromSeat?.(item.obj);
    if (item.opts.frontDesk || item.id === 'workbench-2') this.clearDeskBlueprint();
    item.obj.rotation.y += deltaRad;
    item.obj.updateMatrixWorld(true);
    this.selectBox?.update();
    this.rebuildObstacles();
    this.recomputeArmRigs();
    this.saveLayout();
  }

  recomputeArmRigs() {
    for (const r of this.armRigs ?? []) r.recomputeTargets?.();
  }

  pointerNdc(e) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  hitMovableItem(e) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.pointerNdc(e), this.camera);
    const movables = this.placedItems.filter((it) => !it.isWander);
    const roots = movables.map((it) => it.obj);
    const hits = ray.intersectObjects(roots, true);
    if (!hits.length) return null;
    let cur = hits[0].object;
    while (cur) {
      const found = movables.find((it) => it.obj === cur);
      if (found) return { item: found, point: hits[0].point };
      cur = cur.parent;
    }
    return null;
  }

  handlePointerDown(e) {
    if (!this.moveMode) {
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.button !== 0) return; // right/middle drag still pans/orbits
    const hit = this.hitMovableItem(e);
    if (!hit) {
      this.selectItem(null);
      this.controls.enabled = true;
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    const { item } = hit;
    this.selectItem(item);
    this.controls.enabled = false;
    this.canvas.style.cursor = 'grabbing';

    // Evict any bot sitting on this chair while moving it
    for (const a of this.agents) a.evictFromSeat?.(item.obj);
    if (item.opts.frontDesk || item.id === 'workbench-2') this.clearDeskBlueprint();

    const floorY = this.walkBounds?.floorY ?? 0;
    const roomBox = new THREE.Box3().setFromObject(this.model);
    const rs = roomBox.getSize(new THREE.Vector3());
    const itemBox = new THREE.Box3().setFromObject(item.obj);
    const halfX = (itemBox.max.x - itemBox.min.x) / 2;
    const halfZ = (itemBox.max.z - itemBox.min.z) / 2;

    // Collect any onTop items currently resting on this surface so they ride smoothly along with it
    const riders = [];
    if (!item.isOnTop && !item.isWall) {
      for (const other of this.placedItems) {
        if (!other.isOnTop || other === item) continue;
        const ob = new THREE.Box3().setFromObject(other.obj);
        const oc = ob.getCenter(new THREE.Vector3());
        if (oc.x >= itemBox.min.x && oc.x <= itemBox.max.x && oc.z >= itemBox.min.z && oc.z <= itemBox.max.z && ob.min.y >= itemBox.min.y + 0.01) {
          riders.push({ item: other, startPos: other.obj.position.clone() });
        }
      }
    }

    // Build drag plane: horizontal floor plane for floor/onTop models, vertical wall plane for wall models
    let dragPlane;
    if (item.isWall) {
      const side = item.opts.wall?.side || '-z';
      const normal = side.endsWith('x') ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, item.obj.position);
    } else {
      dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(item.isOnTop ? itemBox.min.y : floorY));
    }

    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.pointerNdc(e), this.camera);
    const startHit = new THREE.Vector3();
    ray.ray.intersectPlane(dragPlane, startHit);

    this.dragState = {
      item,
      dragPlane,
      startHit,
      startPos: item.obj.position.clone(),
      riders,
      halfX,
      halfZ,
      roomBox,
      rs,
      floorY,
    };
  }

  handlePointerMove(e) {
    const ds = this.dragState;
    if (!ds || !this.moveMode) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.pointerNdc(e), this.camera);
    const curHit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(ds.dragPlane, curHit)) return;

    const dx = curHit.x - ds.startHit.x;
    const dy = curHit.y - ds.startHit.y;
    const dz = curHit.z - ds.startHit.z;
    const wb = this.walkBounds;
    const { item } = ds;

    if (item.isWall) {
      const side = item.opts.wall?.side || '-z';
      if (side.endsWith('x')) {
        const minZ = (wb ? wb.minZ : ds.roomBox.min.z) + ds.halfZ * 0.5;
        const maxZ = (wb ? wb.maxZ : ds.roomBox.max.z) - ds.halfZ * 0.5;
        item.obj.position.z = Math.min(maxZ, Math.max(minZ, ds.startPos.z + dz));
      } else {
        const minX = (wb ? wb.minX : ds.roomBox.min.x) + ds.halfX * 0.5;
        const maxX = (wb ? wb.maxX : ds.roomBox.max.x) - ds.halfX * 0.5;
        item.obj.position.x = Math.min(maxX, Math.max(minX, ds.startPos.x + dx));
      }
      // Allow vertical wall adjustment for hanging items (lift > 0.01) or when holding Shift
      if ((item.opts.wall?.lift ?? 0) > 0.015 || e.shiftKey) {
        const minY = ds.floorY + ds.rs.x * 0.01;
        const maxY = ds.roomBox.max.y - ds.rs.x * 0.06;
        item.obj.position.y = Math.min(maxY, Math.max(minY, ds.startPos.y + dy));
      }
    } else {
      const pad = ds.rs.x * 0.01;
      const minX = (wb ? wb.minX - ds.rs.x * 0.02 : ds.roomBox.min.x) + ds.halfX + pad;
      const maxX = (wb ? wb.maxX + ds.rs.x * 0.02 : ds.roomBox.max.x) - ds.halfX - pad;
      const minZ = (wb ? wb.minZ - ds.rs.x * 0.02 : ds.roomBox.min.z) + ds.halfZ + pad;
      const maxZ = (wb ? wb.maxZ + ds.rs.x * 0.02 : ds.roomBox.max.z) - ds.halfZ - pad;
      const nx = minX <= maxX ? Math.min(maxX, Math.max(minX, ds.startPos.x + dx)) : ds.startPos.x;
      const nz = minZ <= maxZ ? Math.min(maxZ, Math.max(minZ, ds.startPos.z + dz)) : ds.startPos.z;
      const adx = nx - ds.startPos.x;
      const adz = nz - ds.startPos.z;
      item.obj.position.x = nx;
      item.obj.position.z = nz;

      if (item.isOnTop) {
        // Snap height cleanly to whatever base surface (table, counter, or floor) lies underneath, ignoring other tabletop props
        const onTopObjs = new Set(this.placedItems.filter((p) => p.isOnTop).map((p) => p.obj));
        const others = [this.model, ...this.furniture.filter((f) => f !== item.obj && !onTopObjs.has(f))];
        const down = new THREE.Raycaster(new THREE.Vector3(nx, ds.roomBox.max.y + 1, nz), new THREE.Vector3(0, -1, 0));
        const hitY = down.intersectObjects(others, true)[0]?.point.y ?? ds.floorY;
        const curBox = new THREE.Box3().setFromObject(item.obj);
        item.obj.position.y += hitY - curBox.min.y;
      } else {
        for (const r of ds.riders) {
          r.item.obj.position.x = r.startPos.x + adx;
          r.item.obj.position.z = r.startPos.z + adz;
        }
      }
    }

    item.obj.updateMatrixWorld(true);
    this.selectBox?.update();
  }

  handlePointerUp() {
    this.canvas.style.cursor = this.moveMode ? 'pointer' : 'grab';
    if (!this.dragState) return;
    this.dragState = null;
    this.controls.enabled = true;
    this.rebuildObstacles();
    this.recomputeArmRigs();
    this.saveLayout();
  }

  loadSavedLayout() {
    let local = {};
    try { local = JSON.parse(localStorage.getItem(`habitat:live3d:${this.layoutKey}`) || '{}') || {}; }
    catch { local = {}; }
    if (this.initialSavedLayout && typeof this.initialSavedLayout === 'object') {
      return { ...local, ...this.initialSavedLayout };
    }
    return local;
  }

  saveLayout() {
    const data = {};
    for (const it of this.placedItems) {
      if (it.isWander) continue;
      data[it.id] = {
        x: +it.obj.position.x.toFixed(4),
        y: +it.obj.position.y.toFixed(4),
        z: +it.obj.position.z.toFixed(4),
        rotY: +it.obj.rotation.y.toFixed(4),
      };
    }
    try { localStorage.setItem(`habitat:live3d:${this.layoutKey}`, JSON.stringify(data)); } catch { /* ignore */ }
    this.initialSavedLayout = data;
    this.onSaveLayout?.(data);
    return data;
  }

  resetSavedLayout() {
    try { localStorage.removeItem(`habitat:live3d:${this.layoutKey}`); } catch { /* ignore */ }
    this.initialSavedLayout = null;
    this.clearDeskBlueprint();
    for (const a of this.agents) a.evictFromSeat?.(null);
    for (const it of this.placedItems) {
      if (it.isWander) continue;
      it.obj.position.copy(it.origPos);
      it.obj.rotation.y = it.origRotY;
      it.obj.updateMatrixWorld(true);
    }
    this.selectBox?.update();
    this.rebuildObstacles();
    this.recomputeArmRigs();
    this.onSaveLayout?.(null);
  }

  /**
   * 1 Dec (user: "try find high detail city to put him in HDR wise"): the HDR projected onto a ground dome
   * (three's GroundedSkybox), so the room stands on the photo's street instead of floating over a far-off picture.
   * hdrGround: { height, radius } in the room's own units - height = how high the HDR's camera was above the ground,
   * radius = the dome's size (keep it well beyond controls.maxDistance); yaw = degrees to turn the photo (e.g. to put
   * the photographer's own shadow under the default camera, out of view); sink = how far the room's floor slab goes
   * down into the photo's ground, 0 (stands on top) to 1 (slab hidden, inside floor level with the ground) - 1 Dec
   * (user: "room looks awkward sink the floor mostly to level into a HDR with same floor colour"). The room's shadow
   * moves down onto that ground too. Needs both the HDR and the room loaded.
   */
  groundSky() {
    if (!this.hdrGround || !this.skyMap || !this.model || this.skybox) return;
    const room = new THREE.Box3().setFromObject(this.model);
    const size = room.getSize(new THREE.Vector3());
    const { height = 0.32, radius = 40, yaw = 0, sink = 0 } = this.hdrGround;
    // the room's inside floor: cast down near a corner (the middle may have furniture in it)
    const probe = new THREE.Vector3(room.min.x + size.x * 0.12, room.max.y + 1, room.min.z + size.z * 0.88);
    const hit = new THREE.Raycaster(probe, new THREE.Vector3(0, -1, 0)).intersectObject(this.model, true)[0];
    const floorTop = hit ? hit.point.y : room.min.y;
    const groundY = sink > 0 ? room.min.y + (floorTop - room.min.y) * Math.min(1, sink) : room.min.y - size.y * 0.004;
    this.skybox = new GroundedSkybox(this.skyMap, height, radius);
    this.skybox.rotation.y = THREE.MathUtils.degToRad(yaw);
    this.skybox.position.y = groundY + height;
    this.scene.add(this.skybox);
    if (this.shadowGround) this.shadowGround.position.y = groundY + size.y * 0.001; // shadow on the photo's floor
  }

  /**
   * 1 Dec (user: "sink the floor mostly to level into a HDR with same floor colour like a large warehouse white floor"):
   * a big solid floor round the room in the room's own floor colour - a real floor, so nothing is stretched like a
   * ground-projected photo - fading out at its edge into the (blurred) HDR. floor: { color, size (room widths), sink }
   * where sink 0 = the room stands on it, 1 = the room's slab fully sunk, inside floor level with it. It takes the
   * room's shadow, so the shadow-only ground is hidden.
   */
  /**
   * 1 Dec 2026 (user: "make rooms floor more grey colour"): the floor is part of the room model's texture (shared with the
   * walls), so a thin layer over just the inside floor multiplies it by floorTint - darker tiles, same grout lines,
   * shadows and gloss. Bounds: the walls' inside faces where there are walls, the room's edge on the open sides.
   */
  tintFloor() {
    if (!this.floorTint || !this.model) return;
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    const c = room.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(c.x, room.max.y + 1, c.z), new THREE.Vector3(0, -1, 0));
    const floorY = ray.intersectObject(this.model, true)[0]?.point.y ?? room.min.y;
    const lift = rs.x * 0.004; // just above the tiles' top, below anything standing on them
    const reach = (axis, sign) => { // inside face of the wall that way, or the room's edge if that side is open
      const from = c.clone().setY(floorY + lift * 4);
      const dir = new THREE.Vector3(); dir[axis] = sign;
      ray.set(from, dir);
      const hit = ray.intersectObject(this.model, true)[0];
      return hit ? hit.point[axis] : (sign < 0 ? room.min[axis] : room.max[axis]);
    };
    const x0 = reach('x', -1), x1 = reach('x', 1), z0 = reach('z', -1), z1 = reach('z', 1);
    const mat = new THREE.MeshBasicMaterial({ color: this.floorTint, transparent: true, premultipliedAlpha: true, blending: THREE.MultiplyBlending, depthWrite: false, toneMapped: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((x0 + x1) / 2, floorY + lift, (z0 + z1) / 2);
    plane.renderOrder = 1; // after the room, before see-through things
    plane.name = 'floorTint';
    this.scene.add(plane);
  }

  /**
   * Repeating PBR floor panel overlay fitted to the inside walls of the room (e.g. Light Oak plank flooring).
   */
  applyFloorTexture() {
    if (!this.floorTexture || !this.model) return;
    const { map, normalMap = null, roughnessMap = null, repeat = [5, 4.5], roughness = 0.65, metalness = 0.02, normalScale = 0.65, color = '#ffffff', envMapIntensity = 1.0 } = this.floorTexture;
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    const c = room.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(c.x, room.max.y + 1, c.z), new THREE.Vector3(0, -1, 0));
    const floorY = ray.intersectObject(this.model, true)[0]?.point.y ?? room.min.y;
    const lift = rs.x * 0.006; // clears slight unevenness in the Meshy floor slab near the open front corner
    this.visibleFloorY = floorY + lift;
    const reach = (axis, sign) => {
      const from = c.clone().setY(floorY + lift * 4);
      const dir = new THREE.Vector3(); dir[axis] = sign;
      ray.set(from, dir);
      const hit = ray.intersectObject(this.model, true)[0];
      return hit ? hit.point[axis] : (sign < 0 ? room.min[axis] : room.max[axis]);
    };
    const x0 = reach('x', -1), x1 = reach('x', 1), z0 = reach('z', -1), z1 = reach('z', 1);
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const tl = new THREE.TextureLoader();
    const prep = (url, isColor = false) => {
      if (!url) return null;
      const tex = tl.load(url);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
      tex.anisotropy = aniso;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      map: prep(map, true),
      normalMap: prep(normalMap, false),
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: prep(roughnessMap, false),
      roughness,
      metalness,
      envMapIntensity,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((x0 + x1) / 2, floorY + lift, (z0 + z1) / 2);
    plane.receiveShadow = true;
    plane.name = 'floorTexture';
    this.scene.add(plane);
  }

  makeFloor() {
    if (!this.floorOptions || !this.model || this.floor) return;
    const { color = '#d8dbde', size = 14, sink = 0.85 } = this.floorOptions;
    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());
    const c = room.getCenter(new THREE.Vector3());
    const probe = new THREE.Vector3(room.min.x + rs.x * 0.12, room.max.y + 1, room.min.z + rs.z * 0.88);
    const hit = new THREE.Raycaster(probe, new THREE.Vector3(0, -1, 0)).intersectObject(this.model, true)[0];
    const floorTop = hit ? hit.point.y : room.min.y;
    const y = room.min.y + (floorTop - room.min.y) * Math.min(1, Math.max(0, sink));
    // fade: white middle -> black edge (alphaMap reads the green channel)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const g = cv.getContext('2d');
    const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    grad.addColorStop(0, '#fff'); grad.addColorStop(0.55, '#fff'); grad.addColorStop(0.85, '#555'); grad.addColorStop(1, '#000');
    g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
    const fade = new THREE.CanvasTexture(cv);
    const w = rs.x * size;
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, w),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.55, metalness: 0, alphaMap: fade, transparent: true, depthWrite: true }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(c.x, y, c.z);
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    if (this.shadowGround) this.shadowGround.visible = false;
    // the sun's shadow box only covers the room; that's all that casts shadows
  }

  /**
   * 1 Dec (user: "surround our workshop with these repeat terrain tiles make fit"):
   * tiles a 3D terrain GLB in a repeating grid around the workshop's exact (rs.x, rs.z) footprint,
   * skipping the centre (0, 0) slot where the room sits and aligning edge height flush with the room base.
   */
  async makeTerrain(loader) {
    if (!this.terrainOptions?.model || !this.model) return;
    const { model, grid = 7, scaleY = 0.55, overlap = 0.015, sink = 0.014, edgeTint = null } = this.terrainOptions;
    try {
      const gltf = await loader.loadAsync(model);
      if (this.disposed) return;
      const proto = gltf.scene;
      const aniso = this.renderer.capabilities.getMaxAnisotropy();
      proto.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = true;
        for (const m of [].concat(o.material ?? [])) {
          if (edgeTint && m.color) m.color.multiply(new THREE.Color(edgeTint));
          for (const v of Object.values(m)) if (v?.isTexture) v.anisotropy = aniso;
        }
      });

      const room = new THREE.Box3().setFromObject(this.model);
      const rs = room.getSize(new THREE.Vector3());
      const c = room.getCenter(new THREE.Vector3());
      const probe = new THREE.Vector3(room.min.x + rs.x * 0.12, room.max.y + 1, room.min.z + rs.z * 0.88);
      const hit = new THREE.Raycaster(probe, new THREE.Vector3(0, -1, 0)).intersectObject(this.model, true)[0];
      const floorTop = hit ? hit.point.y : room.min.y;

      const tb = new THREE.Box3().setFromObject(proto);
      const ts = tb.getSize(new THREE.Vector3());
      const tc = tb.getCenter(new THREE.Vector3());

      // Scale tile X/Z to match the room's exact footprint (+tiny overlap so seams kiss cleanly)
      const sx = (rs.x * (1 + overlap)) / (ts.x || 1);
      const sz = (rs.z * (1 + overlap)) / (ts.z || 1);
      const sy = sx * scaleY;
      const baseY = floorTop - rs.x * sink;

      // Build 4 positive-winding mirror variants (00, X, Z, XZ) so adjacent tiles always meet matching edge heights seamlessly
      const mirrorAxis = (src, flipX, flipZ) => {
        const clone = src.clone(true);
        if (!flipX && !flipZ) return clone;
        const flipWinding = Boolean(flipX) !== Boolean(flipZ);
        clone.traverse((o) => {
          if (!o.isMesh || !o.geometry) return;
          const g = o.geometry.clone();
          o.geometry = g;
          const pos = g.getAttribute('position');
          if (pos) {
            for (let i = 0; i < pos.count; i++) {
              if (flipX) pos.setX(i, -pos.getX(i));
              if (flipZ) pos.setZ(i, -pos.getZ(i));
            }
            pos.needsUpdate = true;
          }
          const nrm = g.getAttribute('normal');
          if (nrm) {
            for (let i = 0; i < nrm.count; i++) {
              if (flipX) nrm.setX(i, -nrm.getX(i));
              if (flipZ) nrm.setZ(i, -nrm.getZ(i));
            }
            nrm.needsUpdate = true;
          }
          if (flipWinding && g.index) {
            const idx = g.index.array;
            for (let i = 0; i + 2 < idx.length; i += 3) { const tmp = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = tmp; }
            g.index.needsUpdate = true;
          }
          g.computeBoundingBox();
          g.computeBoundingSphere();
        });
        return clone;
      };
      const variants = [
        mirrorAxis(proto, false, false),
        mirrorAxis(proto, true, false),
        mirrorAxis(proto, false, true),
        mirrorAxis(proto, true, true),
      ];

      const group = new THREE.Group();
      group.name = 'surroundingTerrain';
      const half = Math.floor(grid / 2);
      for (let gz = -half; gz <= half; gz++) {
        for (let gx = -half; gx <= half; gx++) {
          if (gx === 0 && gz === 0) continue; // workshop stands in the centre slot
          const fx = (Math.abs(gx) % 2) === 1;
          const fz = (Math.abs(gz) % 2) === 1;
          const tile = variants[(fx ? 1 : 0) + (fz ? 2 : 0)].clone(true);
          tile.scale.set(sx, sy, sz);
          const ox = (fx ? tc.x : -tc.x) * sx;
          const oz = (fz ? tc.z : -tc.z) * sz;
          tile.position.set(c.x + gx * rs.x + ox, baseY, c.z + gz * rs.z + oz);
          group.add(tile);
        }
      }
      this.terrainGroup = group;
      this.scene.add(group);
      // Lower plain fallback floor slightly under the terrain so terrain takes visual priority without gaps at far horizon
      if (this.floor) this.floor.position.y = Math.min(this.floor.position.y, baseY - rs.x * 0.12);
    } catch (e) {
      console.warn('[live room] terrain tile load failed:', e.message);
    }
  }

  /** Sun over the open corner, shadow box fitted to the room, and a soft shadow on the white "ground" under it. */
  lightRoom() {
    const room = new THREE.Box3().setFromObject(this.model);
    const size = room.getSize(new THREE.Vector3());
    const c = room.getCenter(new THREE.Vector3());
    const r = size.length();
    this.sun.position.set(c.x + r * 0.55, c.y + r * 1.1, c.z + r * 0.75);
    this.sun.target.position.copy(c);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -r * 0.75; sc.right = sc.top = r * 0.75;
    sc.near = r * 0.1; sc.far = r * 3;
    sc.updateProjectionMatrix();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(r * 8, r * 8), new THREE.ShadowMaterial({ opacity: 0.5 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(c.x, room.min.y - r * 0.001, c.z);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.shadowGround = ground;
  }

  /**
   * 1 Dec (user: "treat the grey extended cylinders top of the wall, on the tv wall, as lights multi colour theme"):
   * attaches glowing LED bulb heads, soft volumetric light cones, and real SpotLights onto the 4 extended spotlight
   * cylinders along the top of the TV wall, gently cycling through a harmonious multi-colour nebula palette.
   */
  makeWallLights() {
    if (!this.wallLightsOptions || !this.model) return;
    const {
      spots = [-0.262, -0.095, 0.064, 0.231],
      zOffset = 0.125, // fraction of room width out from -z wall to cylinder tip
      yFrac = 0.918,   // fraction of room height from room.min.y to cylinder tip
      colors = ['#22d3ee', '#e879f9', '#818cf8', '#fbbf24'],
      intensity = 2.6,
      cycleSpeed = 0.16,
      coneOpacity = 0.17,
    } = this.wallLightsOptions;

    const room = new THREE.Box3().setFromObject(this.model);
    const rs = room.getSize(new THREE.Vector3());

    // Soft vertical gradient alpha texture for the volumetric light cone (opaque near bulb -> 0 at base)
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 128;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(0.8, 'rgba(255,255,255,0.10)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 128);
    const coneAlpha = new THREE.CanvasTexture(cv);

    const palette = colors.map((c) => new THREE.Color(c));
    const bulbRadius = rs.x * 0.0085;
    const coneLen = rs.y * 0.72;
    const coneRadius = rs.x * 0.125;

    this.wallLightPhase = 0;
    this.wallLightPalette = palette;
    this.wallLightCycleSpeed = cycleSpeed;
    this.wallLightItems = [];

    const group = new THREE.Group();
    group.name = 'tvWallLights';

    spots.forEach((atX, idx) => {
      const lx = room.min.x + rs.x * (0.5 + atX);
      const ly = room.min.y + rs.y * yFrac;
      const lz = room.min.z + rs.x * zOffset;
      const col = palette[idx % palette.length].clone();

      // 1. Glowing LED lens cap at the tip of the extended grey cylinder
      const bulbMat = new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(bulbRadius, 14, 12), bulbMat);
      bulb.scale.set(1.2, 0.72, 1.2);
      bulb.position.set(lx, ly - bulbRadius * 0.45, lz);
      group.add(bulb);

      // 2. Soft halo ring right around the cylinder tip
      const haloMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const halo = new THREE.Mesh(new THREE.SphereGeometry(bulbRadius * 2.2, 12, 10), haloMat);
      halo.position.copy(bulb.position);
      group.add(halo);

      // 3. Soft translucent volumetric beam angled slightly back toward the pegboards / TV wall
      const coneGeo = new THREE.ConeGeometry(coneRadius, coneLen, 20, 1, true);
      coneGeo.translate(0, -coneLen / 2, 0);
      const coneMat = new THREE.MeshBasicMaterial({
        color: col,
        alphaMap: coneAlpha,
        transparent: true,
        opacity: coneOpacity,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(lx, ly - bulbRadius * 0.5, lz);
      cone.rotation.x = -0.22; // tilts gently toward the -z TV wall so beam washes the pegboards & TV
      group.add(cone);

      // 4. Real SpotLight casting vivid coloured light onto the wall, pegboards, TV frame & oak floor
      const spot = new THREE.SpotLight(col, intensity, rs.x * 1.45, Math.PI * 0.34, 0.82, 1.35);
      spot.position.set(lx, ly - bulbRadius * 0.6, lz + rs.x * 0.01);
      spot.target.position.set(lx, room.min.y + rs.y * 0.28, room.min.z + rs.x * 0.04);
      group.add(spot, spot.target);

      this.wallLightItems.push({ idx, spot, bulbMat, haloMat, coneMat });
    });

    this.scene.add(group);
  }

  updateWallLights(dt) {
    if (!this.wallLightItems.length || !this.wallLightPalette?.length || !this.wallLightCycleSpeed) return;
    this.wallLightPhase = (this.wallLightPhase + dt * this.wallLightCycleSpeed) % this.wallLightPalette.length;
    const pal = this.wallLightPalette;
    const n = pal.length;
    const tmp = new THREE.Color();
    for (const item of this.wallLightItems) {
      const pos = (this.wallLightPhase + item.idx) % n;
      const i0 = Math.floor(pos) % n;
      const i1 = (i0 + 1) % n;
      const t = pos - Math.floor(pos);
      tmp.copy(pal[i0]).lerp(pal[i1], t);
      item.spot.color.copy(tmp);
      item.bulbMat.color.copy(tmp);
      item.haloMat.color.copy(tmp);
      item.coneMat.color.copy(tmp);
    }
  }

  /** Camera back to the starting view: the room's angle (elevation / yaw), whole room in shot. */
  frame() {
    if (!this.model) return;
    const box = new THREE.Box3().setFromObject(this.model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const radius = size.length() / 2;
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 0.80;
    const el = THREE.MathUtils.degToRad(this.view.elevation);
    const yaw = THREE.MathUtils.degToRad(this.view.yaw);
    this.camera.near = radius / 200;
    this.camera.far = radius * 60;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(centre.x + dist * Math.cos(el) * Math.sin(yaw), centre.y + dist * Math.sin(el), centre.z + dist * Math.cos(el) * Math.cos(yaw));
    this.controls.target.copy(centre);
    this.controls.minDistance = radius * 0.15;
    this.controls.maxDistance = radius * this.maxZoomOut;
    this.controls.update();
  }

  /** Pause/resume WebGL rendering (e.g. when scrolled offscreen on the Shop page). */
  setPaused(flag) {
    this.paused = Boolean(flag);
    if (!this.paused) this.clock.getDelta();
  }

  /** Smoothly fly the camera & orbit target to a destination preset. */
  flyTo(pos, target, duration = 0.85) {
    this.followBot = false;
    this._followPrev = null;
    this.camFlight = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos: pos.clone(),
      toTarget: target.clone(),
      t: 0,
      dur: Math.max(0.15, duration),
    };
  }

  /** Toggle dynamic 3rd-person camera tracking BenchBot as he walks & works around the room. */
  setFollowBot(on) {
    this.followBot = Boolean(on);
    this.camFlight = null;
    this._followPrev = null;
    if (this.followBot && this.agents[0]?.obj) {
      const bp = this.agents[0].obj.position.clone();
      const box = this.model ? new THREE.Box3().setFromObject(this.model) : null;
      const r = box ? box.getSize(new THREE.Vector3()).length() * 0.5 : 1;
      this.flyTo(
        new THREE.Vector3(bp.x + r * 0.42, bp.y + r * 0.34, bp.z + r * 0.46),
        new THREE.Vector3(bp.x, bp.y + r * 0.11, bp.z),
        0.65,
      );
      this.followBot = true;
    }
  }

  updateCameraGame(dt) {
    if (this.camFlight) {
      const f = this.camFlight;
      f.t += dt;
      const p = Math.min(1, f.t / f.dur);
      const ease = 1 - Math.pow(1 - p, 3);
      this.camera.position.lerpVectors(f.fromPos, f.toPos, ease);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, ease);
      if (p >= 1) this.camFlight = null;
      return;
    }
    if (this.followBot && this.agents[0]?.obj) {
      const bp = this.agents[0].obj.position;
      const desiredTarget = new THREE.Vector3(bp.x, bp.y + 0.14, bp.z);
      if (this._followPrev) {
        const delta = desiredTarget.clone().sub(this._followPrev);
        this.camera.position.addScaledVector(delta, Math.min(1, dt * 6));
      }
      this.controls.target.lerp(desiredTarget, Math.min(1, dt * 6));
      this._followPrev = desiredTarget;
    }
  }

  /** Live-switch the 4 ceiling wall-spotlight colours, cycle speed, and intensity. */
  setWallLightMood({ colors, cycleSpeed = 0.18, intensity = 2.2, coneOpacity = 0.14 } = {}) {
    if (!this.wallLightItems?.length) return;
    if (Array.isArray(colors) && colors.length) {
      this.wallLightPalette = colors.map((c) => new THREE.Color(c));
    }
    this.wallLightCycleSpeed = cycleSpeed;
    const pal = this.wallLightPalette;
    for (const item of this.wallLightItems) {
      const col = pal[item.idx % pal.length];
      item.spot.color.copy(col);
      item.spot.intensity = intensity;
      item.bulbMat.color.copy(col);
      item.haloMat.color.copy(col);
      item.coneMat.color.copy(col);
      item.coneMat.opacity = coneOpacity;
    }
  }

  /** Send a playful command to BenchBot ('sit' | 'study' | 'wave' | 'patrol'). */
  commandBot(cmd) {
    const bot = this.agents[0];
    if (!bot) return false;
    if (cmd === 'sit') return bot.walkToSeat?.() ?? bot.sitNow?.(0) ?? false;
    if (cmd === 'study') return bot.studyNow?.() ?? false;
    if (cmd === 'wave') return bot.emote?.(['Wave', 'Agree', 'Victory', 'Dance']) ?? false;
    if (cmd === 'patrol') return bot.patrolNow?.() ?? false;
    return false;
  }

  /** World bounding box + center for any placed workshop item by id. */
  getStationBounds(id) {
    const found = this.placedItems.find((p) => p.id === id);
    if (!found?.obj) return null;
    found.obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(found.obj);
    return {
      id: found.id,
      box,
      center: box.getCenter(new THREE.Vector3()),
      size: box.getSize(new THREE.Vector3()),
    };
  }

  /** Raycast a screen point against all placed workshop items & return the hit item id (or null). */
  pickStation(clientX, clientY) {
    if (!this.placedItems.length || !this.camera) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const roots = this.placedItems.map((p) => p.obj).filter(Boolean);
    const hits = ray.intersectObjects(roots, true);
    if (!hits.length) return null;
    for (const h of hits) {
      let cur = h.object;
      while (cur) {
        const match = this.placedItems.find((p) => p.obj === cur);
        if (match) return match.id;
        cur = cur.parent;
      }
    }
    return null;
  }

  /** Live telemetry snapshot for the browser-game HUD. */
  getTelemetry() {
    const bot = this.agents[0]?.getDebugState?.() ?? null;
    const arms = (this.armRigs ?? []).map((r) => ({
      id: r.id,
      ...(r.getDebugState?.() ?? {}),
    }));
    return {
      bot,
      arms,
      basketScrolls: this.countBasketScrolls(),
      printing: Boolean(this.ticketMachine?.job),
      queuedJobs: this.ticketMachine?.queue?.length ?? 0,
    };
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.jobTimer);
    this.clearDeskBlueprint();
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onCanvasDown, { capture: true });
    window.removeEventListener('pointermove', this.onWinMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    this.controls.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      for (const m of [].concat(o.material ?? [])) { for (const v of Object.values(m)) v?.isTexture && v.dispose(); m.dispose?.(); }
    });
    this.board?.dispose?.();
    this.envMap?.dispose();
    this.skyMap?.dispose();
    this.renderer.dispose();
    this.el.remove();
  }
}
