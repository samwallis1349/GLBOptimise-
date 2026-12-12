/**
 * On-demand animated 3D viewer for AssetBench Shop / Vault models.
 *
 * Performance & GPU rules:
 *  - Shows a static WebP poster (~600px) with a "View in 3D" button by default.
 *  - Dynamically imports Three.js, GLTFLoader, DRACOLoader and MeshoptDecoder ONLY
 *    when the visitor activates 3D viewing (never in the initial bundle).
 *  - Loads compressed /vault/models/opt/*.glb copies first and falls back to the
 *    original URL if a live listing has no /opt/ file yet.
 *  - Enforces a strict single-active-viewer limit: opening a new viewer completely
 *    disposes the previous WebGLRenderer, geometries, materials, and textures.
 *  - Pauses the render loop (cancels rAF) whenever off-screen or the tab is hidden.
 */

import {
  disposeActiveViewer as disposeGlobalViewer,
  registerActiveViewer,
  unregisterActiveViewer,
  disposeObject3D,
} from '../../shared/utils/webglRegistry.js';

export const VAULT_ASSET_VERSION = '20261211';

export { disposeGlobalViewer as disposeActiveViewer };

/** Append a ?v= version tag to /vault/* assets for immutable long-term caching. */
export function versionedUrl(rawUrl, version = VAULT_ASSET_VERSION) {
  if (!rawUrl) return '';
  const url = String(rawUrl);
  if (/[?&]v=/.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(String(version || VAULT_ASSET_VERSION))}`;
}

/** Resolve the compressed viewer GLB path under /vault/models/opt/ when available. */
export function optimizedModelUrl(rawUrl, version = VAULT_ASSET_VERSION) {
  if (!rawUrl) return '';
  const str = String(rawUrl);
  const [pathOnly, query = ''] = str.split('?');
  const m = /^(\/vault\/models\/)(?!opt\/)([^/]+\.glb)$/i.exec(pathOnly);
  if (!m) return versionedUrl(str, version);
  const optPath = `${m[1]}opt/${m[2]}`;
  const full = query ? `${optPath}?${query}` : optPath;
  return versionedUrl(full, version);
}

// Single active WebGL viewer slot is enforced globally via webglRegistry.js.

function supportsWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Mount a poster-first, click-to-3D viewer inside `stage`.
 *
 * Returns a `cleanup()` function with `cleanup.start(initialClip?)` attached so
 * external controls (like animation buttons on /shop/[slug]) can boot 3D on demand.
 */
export function mountViewer(stage, posterUrl, modelUrl, onReady, opts = {}) {
  if (!stage) {
    const noop = () => {};
    noop.start = () => Promise.resolve(null);
    return noop;
  }

  const version = opts.version || VAULT_ASSET_VERSION;
  const posterSrc = versionedUrl(posterUrl, version);
  const label = opts.launchLabel || 'View in 3D';
  const showLaunchButton = opts.showLaunchButton !== false;

  stage.dataset.mode = 'poster';
  stage.classList.remove('is-live', 'is-loading');

  let poster = stage.querySelector(':scope > .vmp-viewer__poster');
  if (!poster) {
    poster = document.createElement('img');
    poster.className = 'vmp-viewer__poster';
    poster.alt = opts.alt || '';
    poster.loading = opts.eagerPoster ? 'eager' : 'lazy';
    poster.decoding = 'async';
    stage.prepend(poster);
  }
  if (posterSrc) poster.src = posterSrc;

  let launchBtn = null;
  if (showLaunchButton && modelUrl) {
    launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'vmp-viewer__launch';
    launchBtn.setAttribute('data-start-3d', '');
    launchBtn.innerHTML = `<span class="vmp-viewer__launch-ico" aria-hidden="true">⟳</span><span>${label}</span>`;
    stage.append(launchBtn);
  }

  let unmounted = false;
  let booting = false;
  let liveApi = null;
  let liveDispose = null;
  let pendingClip = null;

  const restorePoster = () => {
    if (unmounted) return;
    stage.classList.remove('is-live', 'is-loading');
    stage.dataset.mode = 'poster';
    if (poster) poster.hidden = false;
    if (launchBtn) {
      launchBtn.hidden = false;
      launchBtn.disabled = false;
      launchBtn.innerHTML = `<span class="vmp-viewer__launch-ico" aria-hidden="true">⟳</span><span>${label}</span>`;
    }
    opts.onDispose?.();
  };

  const stopLive = () => {
    if (liveDispose) {
      const fn = liveDispose;
      liveDispose = null;
      fn();
    }
    liveApi = null;
  };

  const start = async (initialClip = null) => {
    if (unmounted || !modelUrl) return null;
    if (initialClip) pendingClip = initialClip;
    if (liveApi) {
      if (pendingClip) {
        liveApi.play(pendingClip);
        pendingClip = null;
      }
      return liveApi;
    }
    if (booting) return null;

    if (!supportsWebGL()) {
      stage.dataset.mode = 'still';
      if (launchBtn) launchBtn.textContent = 'WebGL unavailable';
      return null;
    }

    // Only one live WebGL viewer at a time across the entire site.
    disposeGlobalViewer();

    booting = true;
    stage.classList.add('is-loading');
    stage.dataset.mode = 'loading';
    if (launchBtn) {
      launchBtn.disabled = true;
      launchBtn.innerHTML = `<span class="vmp-viewer__launch-ico is-spin" aria-hidden="true">⟳</span><span>Loading 3D…</span>`;
    }

    let thisDisposed = false;
    let renderer = null;
    let scene = null;
    let dracoLoader = null;
    let frameId = 0;
    let visObserver = null;
    let resizeObserver = null;
    let onVisChange = null;
    let dragCleanups = [];

    const teardown = () => {
      if (thisDisposed) return;
      thisDisposed = true;
      booting = false;
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
      visObserver?.disconnect();
      resizeObserver?.disconnect();
      if (onVisChange) document.removeEventListener('visibilitychange', onVisChange);
      dragCleanups.forEach((fn) => fn());
      dragCleanups = [];
      dracoLoader?.dispose();
      dracoLoader = null;
      if (scene) {
        disposeObject3D(scene);
        scene = null;
      }
      if (renderer) {
        try {
          renderer.renderLists?.dispose();
          renderer.dispose();
        } catch {
          /* ignore */
        }
        renderer.domElement?.remove();
        renderer = null;
      }
      unregisterActiveViewer(teardown);
      if (liveDispose === teardown) liveDispose = null;
      liveApi = null;
      restorePoster();
    };

    liveDispose = teardown;
    registerActiveViewer(teardown);

    try {
      const [THREE, { GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/loaders/DRACOLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js'),
      ]);
      if (thisDisposed || unmounted) {
        teardown();
        return null;
      }

      if (MeshoptDecoder?.ready) await MeshoptDecoder.ready;
      if (thisDisposed || unmounted) {
        teardown();
        return null;
      }

      scene = new THREE.Scene();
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

      const loader = new GLTFLoader();
      dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('/draco/');
      loader.setDRACOLoader(dracoLoader);
      loader.setMeshoptDecoder(MeshoptDecoder);

      const primaryUrl = optimizedModelUrl(modelUrl, version);
      const fallbackUrl = versionedUrl(modelUrl, version);

      let gltf;
      try {
        gltf = await loader.loadAsync(primaryUrl);
      } catch (primaryErr) {
        if (primaryUrl !== fallbackUrl) {
          gltf = await loader.loadAsync(fallbackUrl);
        } else {
          throw primaryErr;
        }
      }
      if (thisDisposed || unmounted) {
        disposeObject3D(gltf?.scene);
        teardown();
        return null;
      }

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.domElement.className = 'vmp-viewer__canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      stage.append(renderer.domElement);

      const model = gltf.scene;
      model.traverse((n) => {
        if (n.isMesh && n.material) {
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          for (const m of mats) {
            if (m.metalness !== undefined && m.metalness > 0.65) m.metalness = 0.62;
            if (m.roughness !== undefined && m.roughness < 0.25) m.roughness = 0.32;
            m.needsUpdate = true;
          }
        }
      });

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = 2.6 / Math.max(size.x, size.y, size.z, 0.001);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

      const pivot = new THREE.Group();
      scene.add(pivot);
      model.rotation.y = 0;
      pivot.add(model);
      pivot.rotation.y = 0.22;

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
      const started = (pendingClip && clips.find((c) => c.name.toLowerCase() === String(pendingClip).toLowerCase()))
        ?? clips.find((c) => /idle/i.test(c.name))
        ?? clips[0];
      if (started) play(started.name, Boolean(pendingClip));
      pendingClip = null;

      let spinning = opts.autoSpin !== false && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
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
      const onDown = (e) => {
        dragging = true;
        lastX = e.clientX;
        canvasEl.setPointerCapture?.(e.pointerId);
      };
      const onMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        pivot.rotation.y += dx * 0.012;
        if (!frameId && renderer && scene) renderer.render(scene, camera);
      };
      const onUp = () => { dragging = false; };
      canvasEl.addEventListener('pointerdown', onDown);
      canvasEl.addEventListener('pointermove', onMove);
      canvasEl.addEventListener('pointerup', onUp);
      canvasEl.addEventListener('pointercancel', onUp);
      dragCleanups.push(
        () => canvasEl.removeEventListener('pointerdown', onDown),
        () => canvasEl.removeEventListener('pointermove', onMove),
        () => canvasEl.removeEventListener('pointerup', onUp),
        () => canvasEl.removeEventListener('pointercancel', onUp),
      );

      camera.position.set(0, size.y * scale * (opts.lift ?? 0.28), opts.distance ?? 4.4);
      camera.lookAt(0, 0, 0);

      const resize = () => {
        if (thisDisposed || !renderer) return;
        const { width, height } = stage.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      };

      let inViewport = true;
      let prev = 0;
      const canRun = () => !thisDisposed && inViewport && !document.hidden;

      const tick = (t) => {
        if (!canRun()) {
          frameId = 0;
          prev = 0;
          return;
        }
        frameId = requestAnimationFrame(tick);
        const delta = prev ? Math.min((t - prev) / 1000, 0.05) : 0;
        prev = t;
        if (spinning || clipForcedWhilePaused) mixer?.update(delta);
        if (spinning && !dragging) pivot.rotation.y += delta * 0.6;
        renderer.render(scene, camera);
      };

      const syncLoop = () => {
        if (canRun()) {
          if (!frameId) {
            prev = 0;
            frameId = requestAnimationFrame(tick);
          }
        } else if (frameId) {
          cancelAnimationFrame(frameId);
          frameId = 0;
          prev = 0;
        }
      };

      visObserver = 'IntersectionObserver' in window
        ? new IntersectionObserver(([entry]) => {
            inViewport = Boolean(entry?.isIntersecting);
            syncLoop();
          }, { threshold: 0.01 })
        : null;
      visObserver?.observe(stage);

      resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(resize) : null;
      resizeObserver?.observe(stage);

      onVisChange = () => syncLoop();
      document.addEventListener('visibilitychange', onVisChange);

      liveApi = {
        play: (name) => {
          const ok = play(name, true);
          if (ok && renderer && scene) renderer.render(scene, camera);
          return ok;
        },
        get activeClip() { return activeClip; },
        clipNames: clips.map((c) => c.name),
        get spinning() { return spinning; },
        set spinning(v) { spinning = Boolean(v); if (!spinning) clipForcedWhilePaused = false; },
        setSpinning: (v) => { spinning = Boolean(v); if (!spinning) clipForcedWhilePaused = false; },
        get wireframe() { return wireframeOn; },
        setWireframe: (v) => {
          wireframeOn = Boolean(v);
          wireMeshes.forEach((m) => { m.visible = wireframeOn; });
          if (renderer && scene) renderer.render(scene, camera);
        },
        get grid() { return gridGroup.visible; },
        setGrid: (v) => {
          gridGroup.visible = Boolean(v);
          if (renderer && scene) renderer.render(scene, camera);
        },
        dispose: teardown,
      };

      booting = false;
      stage.classList.remove('is-loading');
      stage.classList.add('is-live');
      stage.dataset.mode = 'live';
      if (poster) poster.hidden = true;
      if (launchBtn) launchBtn.hidden = true;

      resize();
      syncLoop();
      onReady?.(liveApi);
      return liveApi;
    } catch (err) {
      if (!thisDisposed) {
        console.warn('Vault 3D viewer fallback to poster:', err);
        teardown();
      }
      return null;
    }
  };

  launchBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    start();
  });

  const cleanup = () => {
    unmounted = true;
    stopLive();
    launchBtn?.remove();
  };
  cleanup.start = start;
  cleanup.isLive = () => Boolean(liveApi);
  return cleanup;
}
