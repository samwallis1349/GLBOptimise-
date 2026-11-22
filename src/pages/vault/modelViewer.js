/**
 * Lightweight animated 3D viewer for Vault character models:
 * loads the model's GLB on a slow turntable, plays its animation clips,
 * and exposes Wireframe, Engine/Scale Grid, Spin, and drag-to-orbit controls.
 */
export function mountViewer(stage, posterUrl, modelUrl, onReady) {
  const poster = document.createElement('img');
  poster.className = 'vmp-viewer__poster';
  poster.src = posterUrl;
  poster.alt = '';
  stage.append(poster);

  const can3d = (() => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch { return false; }
  })();
  if (!can3d || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    stage.dataset.mode = 'still';
    return () => {};
  }

  let disposed = false;
  let cleanup = () => {};
  (async () => {
    try {
      const [THREE, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js'),
      ]);
      if (disposed) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
      scene.add(new THREE.AmbientLight(0xffffff, 0.35));
      scene.add(new THREE.HemisphereLight(0xeef2f7, 0x2c3340, 0.75));
      const topLeftKey = new THREE.DirectionalLight(0xfff1dc, 1.7);
      topLeftKey.position.set(-3.8, 5.5, 4.5);
      scene.add(topLeftKey);
      const rightLight = new THREE.DirectionalLight(0xcbdcf5, 0.9);
      rightLight.position.set(4.2, 3.8, 3.8);
      scene.add(rightLight);
      const frontFill = new THREE.DirectionalLight(0xf1f5f9, 0.55);
      frontFill.position.set(0, 1.2, 5.0);
      scene.add(frontFill);
      const backRim = new THREE.DirectionalLight(0x94a3b8, 0.95);
      backRim.position.set(0, 4.5, -4.5);
      scene.add(backRim);

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.domElement.className = 'vmp-viewer__canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      stage.append(renderer.domElement);

      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(modelUrl);
      if (disposed) return;
      const model = gltf.scene;

      model.traverse((n) => {
        if (n.isMesh && n.material) {
          const m = n.material;
          if (m.metalness !== undefined && m.metalness > 0.65) m.metalness = 0.62;
          if (m.roughness !== undefined && m.roughness < 0.25) m.roughness = 0.32;
          m.needsUpdate = true;
        }
      });

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = 2.6 / Math.max(size.x, size.y, size.z, 0.001);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      scene.add(model);

      const clips = gltf.animations ?? [];
      const mixer = new THREE.AnimationMixer(model);
      const actions = new Map(clips.map((c) => [c.name, mixer.clipAction(c)]));
      let activeClip = '';
      let clipForcedWhilePaused = false;
      const play = (name, forced = false) => {
        const byName = actions.get(name)?.getClip().name
          ?? clips.find((c) => c.name.toLowerCase().startsWith(String(name).toLowerCase()))?.name;
        if (!byName) return false;
        actions.forEach((a) => a.stop());
        actions.get(byName).reset().play();
        activeClip = byName;
        if (forced) clipForcedWhilePaused = true;
        return true;
      };
      const started = clips.find((c) => /idle/i.test(c.name)) ?? clips[0];
      if (started) play(started.name, false);

      const pivot = new THREE.Group();
      scene.add(pivot);
      model.rotation.y = 0;
      pivot.add(model);
      pivot.rotation.y = 0.22;
      let spinning = true;

      let wireframeOn = false;
      const wireMeshes = [];
      model.traverse((n) => {
        if (n.isMesh) {
          const wfMat = new THREE.MeshBasicMaterial({
            color: 0x38f2d8,
            wireframe: true,
            transparent: true,
            opacity: 0.42,
          });
          const wf = n.isSkinnedMesh
            ? new THREE.SkinnedMesh(n.geometry, wfMat)
            : new THREE.Mesh(n.geometry, wfMat);
          if (n.isSkinnedMesh && wf.bind) wf.bind(n.skeleton, n.bindMatrix);
          wf.position.copy(n.position);
          wf.rotation.copy(n.rotation);
          wf.scale.copy(n.scale);
          wf.visible = false;
          n.parent.add(wf);
          wireMeshes.push(wf);
        }
      });

      const floorY = (-size.y * scale) / 2;
      const gridGroup = new THREE.Group();
      const gridHelper = new THREE.GridHelper(4.2, 12, 0x38f2d8, 0x3a362e);
      gridHelper.position.y = floorY;
      gridGroup.add(gridHelper);
      const boundsBox = new THREE.Box3(
        new THREE.Vector3((-size.x * scale) / 2, floorY, (-size.z * scale) / 2),
        new THREE.Vector3((size.x * scale) / 2, (size.y * scale) / 2, (size.z * scale) / 2),
      );
      const boxHelper = new THREE.Box3Helper(boundsBox, 0xd8a95f);
      gridGroup.add(boxHelper);
      gridGroup.visible = false;
      scene.add(gridGroup);

      let dragging = false;
      let lastX = 0;
      const canvasEl = renderer.domElement;
      canvasEl.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        canvasEl.setPointerCapture?.(e.pointerId);
      });
      canvasEl.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        pivot.rotation.y += dx * 0.012;
      });
      const stopDrag = () => { dragging = false; };
      canvasEl.addEventListener('pointerup', stopDrag);
      canvasEl.addEventListener('pointercancel', stopDrag);

      camera.position.set(0, size.y * scale * 0.28, 4.4);
      camera.lookAt(0, 0, 0);
      const api = {
        play: (name) => play(name, true),
        get activeClip() { return activeClip; },
        clipNames: clips.map((c) => c.name),
        get spinning() { return spinning; },
        set spinning(v) { spinning = Boolean(v); if (!spinning) clipForcedWhilePaused = false; },
        setSpinning: (v) => { spinning = Boolean(v); if (!spinning) clipForcedWhilePaused = false; },
        get wireframe() { return wireframeOn; },
        setWireframe: (v) => {
          wireframeOn = Boolean(v);
          wireMeshes.forEach((m) => { m.visible = wireframeOn; });
        },
        get grid() { return gridGroup.visible; },
        setGrid: (v) => {
          gridGroup.visible = Boolean(v);
        },
      };
      onReady?.(api);

      let visible = true;
      const vis = 'IntersectionObserver' in window ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; }) : null;
      if (vis) vis.observe(stage);
      const ro = 'ResizeObserver' in window ? new ResizeObserver(() => resize()) : null;
      if (ro) ro.observe(stage);

      const resize = () => {
        const { width, height } = stage.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };
      resize();

      let prev = 0;
      let frameId = 0;
      const tick = (t) => {
        if (disposed) return;
        frameId = requestAnimationFrame(tick);
        const delta = prev ? Math.min((t - prev) / 1000, 0.05) : 0;
        prev = t;
        if (!visible) return;
        if (spinning || clipForcedWhilePaused) mixer?.update(delta);
        if (spinning && !dragging) pivot.rotation.y += delta * 0.6;
        renderer.render(scene, camera);
      };
      frameId = requestAnimationFrame(tick);
      stage.classList.add('is-live');
      stage.dataset.mode = 'live';
      setTimeout(() => { if (!disposed) poster.remove(); }, 600);

      cleanup = () => {
        cancelAnimationFrame(frameId);
        vis?.disconnect();
        ro?.disconnect();
        renderer.dispose();
        renderer.domElement.remove();
      };
    } catch (e) {
      if (disposed) return;
      console.warn('Vault model preview stays still:', e);
      stage.dataset.mode = 'still';
    }
  })();

  return () => { disposed = true; cleanup(); };
}
