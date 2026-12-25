import { iconSvg } from '../../shared/utils/icons.js';
import {
  registerActiveViewer,
  unregisterActiveViewer,
  disposeObject3D,
} from '../../shared/utils/webglRegistry.js';
import { optimizedModelUrl, versionedUrl, VAULT_ASSET_VERSION } from './modelViewer.js';

/**
 * Free 3D file viewer (used on Homepage 3D Model Viewer card and /3d-model-viewer / /glb-viewer).
 *
 * Performance & memory rules:
 *  - Shows a static WebP poster + "View in 3D" button + drag/drop zone first:
 *    ZERO GLB or Three.js downloads on initial page load.
 *  - Dynamically imports Three.js + OrbitControls ONLY on click or file drop.
 *  - Uses compressed /vault/models/opt/ files for built-in models.
 *  - Enforces a single active WebGL viewer site-wide via webglRegistry.js.
 *  - Never autoplays animations (including BenchBot's dance): starts paused on
 *    frame 0, plays on click or hover, pauses off-screen or when tab is hidden,
 *    and stays stopped for prefers-reduced-motion users.
 *  - Client-side preview compression for large uploaded GLBs (downscales >1024px
 *    embedded textures to WebP) and fully disposes GPU geometry/materials/textures
 *    whenever a new file is opened.
 */
const ACCEPT = '.glb,.gltf,.fbx,.obj,.mtl,.stl,.zip,.bin,.png,.jpg,.jpeg,.webp,.tga';
const MAX_PREVIEW_TEX = 1024;
const CLIENT_COMPRESS_MIN_BYTES = 1.5 * 1024 * 1024;

/** Client-side GLB texture downscale/WebP preview optimiser (safe fallback to original file). */
async function compressGlbForPreview(file) {
  if (!file || !/\.glb$/i.test(file.name) || file.size < CLIENT_COMPRESS_MIN_BYTES) {
    return { file, note: '' };
  }
  try {
    const [{ WebIO }, { ALL_EXTENSIONS, EXTTextureWebP }, { dedup, prune }] = await Promise.all([
      import('@gltf-transform/core'),
      import('@gltf-transform/extensions'),
      import('@gltf-transform/functions'),
    ]);
    const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await io.readBinary(bytes);
    await doc.transform(dedup(), prune());

    let touched = false;
    for (const tex of doc.getRoot().listTextures()) {
      const imgBytes = tex.getImage();
      if (!imgBytes || !imgBytes.byteLength) continue;
      const mime = tex.getMimeType() || 'image/png';
      const blob = new Blob([imgBytes], { type: mime });
      let bmp = null;
      try {
        bmp = await createImageBitmap(blob);
      } catch {
        continue;
      }
      const maxDim = Math.max(bmp.width, bmp.height);
      if (maxDim <= MAX_PREVIEW_TEX && mime === 'image/webp') {
        bmp.close();
        continue;
      }
      const scale = Math.min(1, MAX_PREVIEW_TEX / maxDim);
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close();
      const webpBlob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.82));
      if (!webpBlob) continue;
      const outBytes = new Uint8Array(await webpBlob.arrayBuffer());
      if (outBytes.byteLength > 0 && (maxDim > MAX_PREVIEW_TEX || outBytes.byteLength < imgBytes.byteLength)) {
        tex.setImage(outBytes);
        tex.setMimeType('image/webp');
        touched = true;
      }
    }

    if (!touched) return { file, note: '' };
    doc.createExtension(EXTTextureWebP).setRequired(false);
    const outBinary = await io.writeBinary(doc);
    if (outBinary.byteLength >= file.size) return { file, note: '' };

    const compressed = new File([outBinary], file.name, { type: 'model/gltf-binary' });
    const beforeMb = (file.size / (1024 * 1024)).toFixed(1);
    const afterMb = (compressed.size / (1024 * 1024)).toFixed(1);
    return { file: compressed, note: `Preview optimised locally (${beforeMb} MB → ${afterMb} MB)` };
  } catch {
    return { file, note: '' };
  }
}

export function mountFileViewer(slot, {
  title = 'Drop a 3D model here, or click to choose',
  initialModel = null,
  compactInfo = false,
  spin = false,
  front = false,
  physics = false,
} = {}) {
  if (!slot) return () => {};
  let startClip = initialModel?.clip ?? null;
  const posterSrc = initialModel?.poster
    ? versionedUrl(initialModel.poster, VAULT_ASSET_VERSION)
    : (initialModel?.url ? versionedUrl('/vault/benchbot-mascot-sm.webp', VAULT_ASSET_VERSION) : '');
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  slot.innerHTML = `
    <div class="vfv${compactInfo ? ' vfv--compact' : ''}" data-mode="empty">
      ${initialModel?.url ? `
        <div class="vfv__poster-shell" data-poster-shell>
          <img class="vfv__poster-img" src="${posterSrc}" alt="${String(initialModel.name || '3D Model Preview').replace(/"/g, '&quot;')}" loading="lazy" decoding="async" width="600" height="450" />
          <div class="vfv__poster-overlay">
            <button type="button" class="vfv__launch-btn" data-launch-initial>▶ Load 3D Preview</button>
            <label class="vfv__drop-pill" title="${String(title).replace(/"/g, '&quot;')}">
              <input type="file" accept="${ACCEPT}" multiple data-file hidden>
              <span>⬆ Drop or open your GLB / FBX / OBJ</span>
            </label>
          </div>
        </div>
      ` : ''}
      <label class="vfv__drop" data-drop${initialModel?.url ? ' hidden' : ''}>
        <input type="file" accept="${ACCEPT}" multiple data-file hidden>
        <span class="vfv__icon" aria-hidden="true">${iconSvg('layers-3')}</span>
        <b>${title}</b>
        <small>GLB · glTF · FBX · OBJ · STL · or a ZIP with its textures. It stays on your device.</small>
      </label>
      <div class="vfv__stage" data-stage hidden>
        <canvas class="vfv__canvas" data-canvas></canvas>
        <div class="vfv__bar">
          <span class="vfv__name" data-name></span>
          <span class="vfv__tools">
            <button type="button" class="vfv__btn" data-toggle="play" aria-pressed="false" hidden>▶ Play</button>
            <button type="button" class="vfv__btn" data-toggle="wire" aria-pressed="false">Wireframe</button>
            <button type="button" class="vfv__btn is-on" data-toggle="grid" aria-pressed="true">Grid</button>
            <button type="button" class="vfv__btn${spin && !reduceMotion ? ' is-on' : ''}" data-toggle="spin" aria-pressed="${spin && !reduceMotion}">Spin</button>
            <button type="button" class="vfv__btn" data-toggle="bones" aria-pressed="false" hidden>Bones</button>
            ${physics ? '<button type="button" class="vfv__btn" data-toggle="gravity" aria-pressed="false" title="Drop the model under gravity. Click again to put it back.">⤓ Gravity</button>' : ''}
            <select class="vfv__clips" data-clips hidden aria-label="Animation"></select>
            <label class="vfv__btn vfv__btn--load">Open another<input type="file" accept="${ACCEPT}" multiple data-file hidden></label>
          </span>
        </div>
        <div class="vfv__zoom" role="group" aria-label="Zoom">
          <button type="button" class="vfv__zbtn" data-zoom="in" aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" class="vfv__zbtn" data-zoom="out" aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" class="vfv__zbtn" data-zoom="reset" aria-label="Reset view" title="Reset view">⟲</button>
        </div>
        <p class="vfv__hint">Drag to rotate · Hover or click Play to animate · Scroll to zoom</p>
        <p class="vfv__busy" data-busy hidden>Loading…</p>
      </div>
      <aside class="vfv__info-card" data-info-card ${compactInfo ? '' : 'hidden'}><b data-info-title>MODEL INFO</b><dl class="vfv__stats" data-stats hidden></dl></aside>
      <p class="vfv__note" data-note hidden></p>
    </div>`;

  const root = slot.querySelector('.vfv');
  const $ = (s) => root.querySelector(s);
  let view = null;
  let unmounted = false;

  const setNote = (text, bad = false) => {
    const n = $('[data-note]');
    if (!n) return;
    n.hidden = !text;
    n.textContent = text || '';
    n.classList.toggle('is-bad', bad);
  };

  function setGravityUi(on) {
    const btn = $('[data-toggle="gravity"]');
    if (!btn) return;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? '↺ Put back' : '⤓ Gravity';
  }

  // Shared GravityDrop (src/shared/physics/gravityDrop.js). Rapier only downloads on the first press.
  async function toggleGravity(v) {
    if (!v?.model || v.gravityBusy) return;
    if (v.gravity?.active) {
      v.gravity.reset();
      setGravityUi(false);
      v.requestRender();
      return;
    }
    v.gravityBusy = true;
    const btn = $('[data-toggle="gravity"]');
    if (btn) btn.textContent = 'Loading physics…';
    try {
      if (!v.gravity) {
        const { GravityDrop } = await import('../../shared/physics/gravityDrop.js');
        v.gravity = new GravityDrop({ floorY: 0 });
      }
      if (view !== v || !v.model) return;
      const res = await v.gravity.drop([v.model]);
      if (view !== v) return;
      setGravityUi(res.started);
      if (!res.started) setNote("Couldn't build a collider for this model.", true);
      v.requestRender();
    } catch (e) {
      setGravityUi(false);
      setNote(`Physics couldn't start: ${e.message}`, true);
    } finally {
      v.gravityBusy = false;
    }
  }

  function disposeCurrentModel(v, revokeUrlsFn) {
    if (!v) return;
    if (v.gravity) {
      v.gravity.dispose();
      v.gravity = null;
      setGravityUi(false);
    }
    if (v.bones) {
      v.scene.remove(v.bones);
      v.bones.geometry?.dispose?.();
      v.bones.material?.dispose?.();
      v.bones = null;
    }
    if (v.mixer && v.model) {
      v.mixer.stopAllAction();
      v.mixer.uncacheRoot(v.model);
      v.mixer = null;
    }
    if (v.model) {
      v.scene.remove(v.model);
      disposeObject3D(v.model);
      v.model = null;
    }
    if (v.urls?.length && revokeUrlsFn) {
      revokeUrlsFn(v.urls);
      v.urls = [];
    }
    v.renderer?.renderLists?.dispose?.();
  }

  function teardownView() {
    if (!view) return;
    const v = view;
    view = null;
    unregisterActiveViewer(teardownView);
    if (v.raf) cancelAnimationFrame(v.raf);
    v.ro?.disconnect();
    v.io?.disconnect();
    if (v.onVis) document.removeEventListener('visibilitychange', v.onVis);
    if (v.onEnter) v.stage?.removeEventListener('pointerenter', v.onEnter);
    if (v.onLeave) v.stage?.removeEventListener('pointerleave', v.onLeave);
    disposeCurrentModel(v, v.revokeUrls);
    disposeObject3D(v.scene);
    v.controls?.dispose?.();
    try {
      v.renderer?.renderLists?.dispose?.();
      v.renderer?.dispose?.();
    } catch { /* ignore */ }
    if (!unmounted && root.isConnected) {
      const stage = $('[data-stage]');
      const posterShell = $('[data-poster-shell]');
      const dropEl = $('[data-drop]');
      if (stage) stage.hidden = true;
      if (posterShell) posterShell.hidden = false;
      else if (dropEl) dropEl.hidden = false;
      root.dataset.mode = 'empty';
    }
  }

  function syncPlayUi(v) {
    const btn = $('[data-toggle="play"]');
    if (!btn) return;
    const playing = Boolean(v?.animPlaying);
    btn.classList.toggle('is-on', playing);
    btn.setAttribute('aria-pressed', String(playing));
    btn.textContent = playing ? '⏸ Pause' : '▶ Play';
  }

  async function ensureView() {
    if (view) return view;
    registerActiveViewer(teardownView);

    const [THREE, { OrbitControls }] = await Promise.all([
      import('three'),
      import('three/examples/jsm/controls/OrbitControls.js'),
    ]);
    if (unmounted) return null;

    const stage = $('[data-stage]');
    const canvas = $('[data-canvas]');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a2333, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(4, 8, 6);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 0.8);
    rim.position.set(-6, 3, -5);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 5000);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.autoRotate = Boolean(spin && !reduceMotion);
    controls.autoRotateSpeed = 1.2;
    controls.screenSpacePanning = true;
    controls.zoomToCursor = true;
    controls.addEventListener('start', () => {
      if (!controls.autoRotate) return;
      controls.autoRotate = false;
      const spinBtn = $('[data-toggle="spin"]');
      spinBtn?.classList.remove('is-on');
      spinBtn?.setAttribute('aria-pressed', 'false');
    });
    canvas.addEventListener('dragstart', (e) => e.preventDefault());
    canvas.draggable = false;

    const grid = new THREE.GridHelper(10, 20, 0x3b4b66, 0x1e293b);
    scene.add(grid);

    const clock = new THREE.Clock();
    let inViewport = true;
    let interacting = false;

    const v = {
      THREE,
      renderer,
      scene,
      camera,
      controls,
      grid,
      clock,
      stage,
      mixer: null,
      model: null,
      bones: null,
      urls: [],
      revokeUrls: null,
      raf: 0,
      animPlaying: false,
      animPinned: false,
      ro: null,
      io: null,
      onVis: null,
      onEnter: null,
      onLeave: null,
      requestRender: () => {},
      syncLoop: () => {},
      gravity: null,
      gravityBusy: false,
    };
    view = v;

    const canRun = () => Boolean(view === v && !unmounted && root.isConnected && inViewport && !document.hidden);
    const needsLoop = () => Boolean(v.animPlaying || controls.autoRotate || interacting || v.gravity?.running);

    const loop = () => {
      if (!canRun()) {
        v.raf = 0;
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      if (v.animPlaying) v.mixer?.update(dt);
      if (v.gravity?.running) v.gravity.step(dt);
      const changed = controls.update();
      renderer.render(scene, camera);
      if (needsLoop() || changed) {
        v.raf = requestAnimationFrame(loop);
      } else {
        v.raf = 0;
      }
    };

    v.syncLoop = () => {
      if (canRun() && needsLoop()) {
        if (!v.raf) {
          clock.getDelta();
          v.raf = requestAnimationFrame(loop);
        }
      } else if (v.raf && !canRun()) {
        cancelAnimationFrame(v.raf);
        v.raf = 0;
      }
    };

    v.requestRender = () => {
      if (view !== v || unmounted) return;
      renderer.render(scene, camera);
      v.syncLoop();
    };

    controls.addEventListener('start', () => { interacting = true; v.syncLoop(); });
    controls.addEventListener('change', () => { if (!v.raf && canRun()) renderer.render(scene, camera); });
    controls.addEventListener('end', () => { interacting = false; v.syncLoop(); });

    const resize = () => {
      if (view !== v || unmounted) return;
      const w = canvas.clientWidth || 600;
      const h = canvas.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    v.ro = new ResizeObserver(resize);
    v.ro.observe(canvas);
    resize();

    if ('IntersectionObserver' in window) {
      v.io = new IntersectionObserver(([entry]) => {
        inViewport = Boolean(entry?.isIntersecting);
        v.syncLoop();
      }, { threshold: 0.01 });
      v.io.observe(stage);
    }

    v.onVis = () => v.syncLoop();
    document.addEventListener('visibilitychange', v.onVis);

    // Animations do not autoplay: start on hover (unless reduced motion) or explicit click on Play.
    v.onEnter = () => {
      if (reduceMotion || !v.mixer || v.animPinned) return;
      v.animPlaying = true;
      syncPlayUi(v);
      v.syncLoop();
    };
    v.onLeave = () => {
      if (!v.mixer || v.animPinned) return;
      v.animPlaying = false;
      syncPlayUi(v);
      v.syncLoop();
    };
    stage.addEventListener('pointerenter', v.onEnter);
    stage.addEventListener('pointerleave', v.onLeave);

    return v;
  }

  function frame(v) {
    const { THREE, camera, controls, grid, model } = v;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
    const r = Math.max(size.x, size.y, size.z) || 1;
    grid.scale.setScalar(r / 4);
    const target = new THREE.Vector3(0, size.y / 2, 0);
    camera.near = r / 200;
    camera.far = r * 100;
    camera.updateProjectionMatrix();
    controls.minDistance = r * 0.15;
    controls.maxDistance = r * 8;
    const fit = Math.max(1.06, 1.2 / (camera.aspect || 1));
    if (front) camera.position.set(0, size.y * 0.52, r * 2.05 * fit);
    else camera.position.set(r * 1.25 * fit, r * 0.85 * fit, r * 1.55 * fit);
    if (compactInfo) {
      const right = new THREE.Vector3().subVectors(target, camera.position).cross(new THREE.Vector3(0, 1, 0)).normalize();
      const shift = (camera.aspect || 1) < 1.35 ? 0.24 : 0.34;
      target.addScaledVector(right, r * shift);
    }
    controls.target.copy(target);
    controls.update();
    return size;
  }

  function applyBones(v) {
    if (v.bones) {
      v.scene.remove(v.bones);
      v.bones.geometry?.dispose?.();
      v.bones.material?.dispose?.();
      v.bones = null;
    }
    const on = $('[data-toggle="bones"]')?.classList.contains('is-on');
    if (!on || !v.model) return;
    v.bones = new v.THREE.SkeletonHelper(v.model);
    v.bones.material.vertexColors = false;
    v.bones.material.color = new v.THREE.Color(0xf87171);
    v.bones.material.depthTest = false;
    v.bones.material.transparent = true;
    v.bones.renderOrder = 999;
    v.scene.add(v.bones);
  }

  function stats(v, size, clips) {
    let tris = 0;
    let meshes = 0;
    const joints = new Set();
    v.model.traverse((o) => { if (o.isSkinnedMesh) for (const b of o.skeleton.bones) joints.add(b); });
    const mats = new Set();
    v.model.traverse((o) => {
      if (!o.isMesh) return;
      meshes += 1;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
      for (const m of [].concat(o.material)) if (m) mats.add(m);
    });
    const unit = (n) => (n >= 10 ? n.toFixed(1) : n >= 1 ? n.toFixed(2) : n.toFixed(3));
    const rows = [
      ['Triangles', Math.round(tris).toLocaleString('en-GB')],
      ['Meshes', meshes],
      ['Materials', mats.size],
      ['Size', `${unit(size.x)} × ${unit(size.y)} × ${unit(size.z)}`],
      ['Rig', joints.size ? `${joints.size} bones` : 'none'],
      ['Animations', clips.length || 'none'],
    ];
    const dl = $('[data-stats]');
    dl.innerHTML = rows.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('');
    dl.hidden = false;
    const bonesBtn = $('[data-toggle="bones"]');
    bonesBtn.hidden = !joints.size;
    if (!joints.size) {
      bonesBtn.classList.remove('is-on');
      bonesBtn.setAttribute('aria-pressed', 'false');
    }
  }

  function applyWire(v) {
    const on = $('[data-toggle="wire"]')?.classList.contains('is-on');
    v.model?.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m) m.wireframe = on; });
  }

  async function open(files, label = '', { skipCompress = false } = {}) {
    if (!files?.length || unmounted) return;
    const posterShell = $('[data-poster-shell]');
    if (posterShell) posterShell.hidden = true;
    $('[data-stage]').hidden = false;
    $('[data-drop]').hidden = true;
    root.dataset.mode = 'loading';
    $('[data-busy]').hidden = false;
    setNote('');

    try {
      let preparedFiles = [...files];
      let compressNote = '';
      if (!skipCompress && preparedFiles.length === 1 && /\.glb$/i.test(preparedFiles[0].name)) {
        const res = await compressGlbForPreview(preparedFiles[0]);
        preparedFiles = [res.file];
        compressNote = res.note;
      }

      const v = await ensureView();
      if (!v || unmounted) return;
      const { loadModelFiles, revokeUrls } = await import('../../tools/convert-files/processing/loadModel.js');
      v.revokeUrls = revokeUrls;

      // Fully free previous model's GPU geometries, materials, textures, mixer & URLs before loading new file.
      disposeCurrentModel(v, revokeUrls);

      const got = await loadModelFiles(preparedFiles);
      if (unmounted || view !== v) {
        disposeObject3D(got.model);
        revokeUrls(got.urls);
        return;
      }

      v.model = got.model;
      v.urls = got.urls;
      v.scene.add(v.model);
      const size = frame(v);

      const clips = got.clips ?? [];
      v.mixer = clips.length ? new v.THREE.AnimationMixer(v.model) : null;
      v.animPlaying = false;
      v.animPinned = false;

      const sel = $('[data-clips]');
      const playBtn = $('[data-toggle="play"]');
      sel.hidden = !clips.length;
      if (playBtn) playBtn.hidden = !clips.length;

      sel.innerHTML = clips.map((c, i) => `<option value="${i}">${String(c.name || `Clip ${i + 1}`).replace(/[<>&"]/g, '')}</option>`).join('');
      let first = startClip ? clips.findIndex((c) => c.name === startClip) : -1;
      startClip = null;
      if (first < 0) first = 0;
      sel.value = String(first);

      if (clips.length) {
        // Pose at frame 0 without autoplaying (respects no-autoplay & prefers-reduced-motion).
        const action = v.mixer.clipAction(clips[first]);
        action.reset().play();
        v.mixer.update(0);
      }
      syncPlayUi(v);

      sel.onchange = () => {
        if (!v.mixer) return;
        v.mixer.stopAllAction();
        const act = v.mixer.clipAction(clips[Number(sel.value)]);
        act.reset().play();
        v.mixer.update(0);
        if (!reduceMotion) {
          v.animPlaying = true;
          v.animPinned = true;
        }
        syncPlayUi(v);
        v.requestRender();
      };

      applyWire(v);
      $('[data-name]').textContent = label || got.name;
      stats(v, size, clips);
      applyBones(v);
      const notes = [compressNote, ...(got.notes ?? []).map((n) => n.text ?? n)].filter(Boolean);
      if (notes.length) setNote(notes.join(' · '));
      root.dataset.mode = 'ready';
      v.requestRender();
    } catch (e) {
      root.dataset.mode = view?.model ? 'ready' : 'empty';
      if (!view?.model) {
        $('[data-stage]').hidden = true;
        if (posterShell) posterShell.hidden = false;
        else $('[data-drop]').hidden = false;
      }
      setNote(`Couldn't open that: ${e.message}`, true);
    } finally {
      $('[data-busy]').hidden = true;
    }
  }

  async function loadInitialModel() {
    if (!initialModel?.url) return;
    const primary = optimizedModelUrl(initialModel.url, VAULT_ASSET_VERSION);
    const fallback = versionedUrl(initialModel.url, VAULT_ASSET_VERSION);
    const launchBtn = $('[data-launch-initial]');
    if (launchBtn) {
      launchBtn.disabled = true;
      launchBtn.textContent = 'Loading 3D…';
    }
    try {
      let res = await fetch(primary);
      if (!res.ok && primary !== fallback) res = await fetch(fallback);
      if (!res.ok) throw new Error(`Couldn't load ${initialModel.name || 'the default model'} (${res.status})`);
      const buffer = await res.arrayBuffer();
      const fileName = primary.split(/[?#]/)[0].split('/').pop() || 'model.glb';
      await open([new File([buffer], fileName, { type: 'model/gltf-binary' })], initialModel.name, { skipCompress: true });
    } catch (error) {
      if (launchBtn) {
        launchBtn.disabled = false;
        launchBtn.textContent = '▶ Load 3D Preview';
      }
      setNote(error.message, true);
    }
  }

  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-file]')) {
      const files = [...e.target.files];
      e.target.value = '';
      open(files);
    }
  });

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-launch-initial]')) {
      e.preventDefault();
      e.stopPropagation();
      loadInitialModel();
      return;
    }
    const z = e.target.closest('[data-zoom]');
    if (z && view?.model) {
      const { camera, controls } = view;
      if (z.dataset.zoom === 'reset') {
        if (view.gravity?.active) {
          view.gravity.reset();
          setGravityUi(false);
        }
        frame(view);
        view.requestRender();
        return;
      }
      const offset = camera.position.clone().sub(controls.target);
      const dist = offset.length() * (z.dataset.zoom === 'in' ? 0.8 : 1.25);
      offset.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, dist)));
      camera.position.copy(controls.target).add(offset);
      controls.update();
      view.requestRender();
      return;
    }
    const b = e.target.closest('[data-toggle]');
    if (!b || !view) return;
    if (b.dataset.toggle === 'gravity') {
      toggleGravity(view);
      return;
    }
    if (b.dataset.toggle === 'play') {
      view.animPlaying = !view.animPlaying;
      view.animPinned = view.animPlaying;
      syncPlayUi(view);
      view.requestRender();
      return;
    }
    const on = !b.classList.contains('is-on');
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    if (b.dataset.toggle === 'wire') applyWire(view);
    if (b.dataset.toggle === 'grid') view.grid.visible = on;
    if (b.dataset.toggle === 'spin') view.controls.autoRotate = on;
    if (b.dataset.toggle === 'bones') applyBones(view);
    view.requestRender();
  });

  root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
  root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('is-over'); });
  root.addEventListener('drop', (e) => {
    e.preventDefault();
    root.classList.remove('is-over');
    open([...(e.dataTransfer?.files ?? [])]);
  });

  return () => {
    unmounted = true;
    teardownView();
  };
}
