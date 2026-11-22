import { iconSvg } from '../../shared/utils/icons.js';

/**
 * 🧊 The Vault's free 3D file viewer (21 Nov, user: "the plan your free iso tool, replace that with a .glb, .fbx, .obj,
 * .stl viewer"). Drop or pick a model - GLB, glTF, FBX, OBJ (+MTL), STL, or a ZIP with its textures - and turn it
 * round in 3D: orbit, zoom, wireframe, grid, auto-spin, its animations, and its numbers (triangles, meshes,
 * materials, size). It reads files with Convert Files' loader (tools/convert-files/processing/loadModel.js), so the
 * same formats and FBX unit handling apply. three.js loads only when the first file arrives; nothing is uploaded.
 */
const ACCEPT = '.glb,.gltf,.fbx,.obj,.mtl,.stl,.zip,.bin,.png,.jpg,.jpeg,.webp,.tga';

export function mountFileViewer(slot) {
  if (!slot) return;
  slot.innerHTML = `
    <div class="vfv" data-mode="empty">
      <label class="vfv__drop" data-drop>
        <input type="file" accept="${ACCEPT}" multiple data-file hidden>
        <span class="vfv__icon" aria-hidden="true">${iconSvg('layers-3')}</span>
        <b>Drop a 3D model here, or click to choose</b>
        <small>GLB · glTF · FBX · OBJ · STL · or a ZIP with its textures. It stays on your device.</small>
      </label>
      <div class="vfv__stage" data-stage hidden>
        <canvas class="vfv__canvas" data-canvas></canvas>
        <div class="vfv__bar">
          <span class="vfv__name" data-name></span>
          <span class="vfv__tools">
            <button type="button" class="vfv__btn" data-toggle="wire" aria-pressed="false">Wireframe</button>
            <button type="button" class="vfv__btn is-on" data-toggle="grid" aria-pressed="true">Grid</button>
            <button type="button" class="vfv__btn is-on" data-toggle="spin" aria-pressed="true">Spin</button>
            <select class="vfv__clips" data-clips hidden aria-label="Animation"></select>
            <label class="vfv__btn vfv__btn--load">Open another<input type="file" accept="${ACCEPT}" multiple data-file hidden></label>
          </span>
        </div>
        <p class="vfv__busy" data-busy hidden>Loading…</p>
      </div>
      <dl class="vfv__stats" data-stats hidden></dl>
      <p class="vfv__note" data-note hidden></p>
    </div>`;
  const root = slot.querySelector('.vfv');
  const $ = (s) => root.querySelector(s);
  let view = null; // { THREE, renderer, scene, camera, controls, grid, mixer, model, clock, raf, urls }

  const setNote = (text, bad = false) => { const n = $('[data-note]'); n.hidden = !text; n.textContent = text || ''; n.classList.toggle('is-bad', bad); };

  async function ensureView() {
    if (view) return view;
    const [THREE, { OrbitControls }] = await Promise.all([import('three'), import('three/examples/jsm/controls/OrbitControls.js')]);
    const canvas = $('[data-canvas]');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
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
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.2;
    const grid = new THREE.GridHelper(10, 20, 0x3b4b66, 0x1e293b);
    scene.add(grid);
    const clock = new THREE.Clock();
    view = { THREE, renderer, scene, camera, controls, grid, clock, mixer: null, model: null, urls: [], raf: 0 };
    const resize = () => {
      const w = canvas.clientWidth || 600, h = canvas.clientHeight || 400;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(canvas);
    resize();
    const loop = () => {
      view.raf = requestAnimationFrame(loop);
      if (!root.isConnected) { cancelAnimationFrame(view.raf); renderer.dispose(); return; }
      const dt = clock.getDelta();
      view.mixer?.update(dt);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();
    return view;
  }

  function frame(v) {
    const { THREE, camera, controls, grid, model } = v;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z)); // centred, standing on the grid
    const r = Math.max(size.x, size.y, size.z) || 1;
    grid.scale.setScalar(r / 4);
    const target = new THREE.Vector3(0, size.y / 2, 0);
    camera.near = r / 200; camera.far = r * 100; camera.updateProjectionMatrix();
    camera.position.set(r * 1.25, r * 0.85, r * 1.55);
    controls.target.copy(target);
    controls.update();
    return size;
  }

  function stats(v, size, clips) {
    let tris = 0, meshes = 0;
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
      ['Animations', clips.length || 'none'],
    ];
    const dl = $('[data-stats]');
    dl.innerHTML = rows.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('');
    dl.hidden = false;
  }

  async function open(files) {
    if (!files?.length) return;
    $('[data-stage]').hidden = false;
    $('[data-drop]').hidden = true;
    root.dataset.mode = 'loading';
    $('[data-busy]').hidden = false;
    setNote('');
    try {
      const v = await ensureView();
      const { loadModelFiles, revokeUrls } = await import('../../tools/convert-files/processing/loadModel.js');
      const got = await loadModelFiles(files);
      if (v.model) { v.scene.remove(v.model); revokeUrls(v.urls); }
      v.mixer?.stopAllAction();
      v.model = got.model;
      v.urls = got.urls;
      v.scene.add(v.model);
      const size = frame(v);
      const clips = got.clips ?? [];
      v.mixer = clips.length ? new v.THREE.AnimationMixer(v.model) : null;
      const sel = $('[data-clips]');
      sel.hidden = !clips.length;
      sel.innerHTML = clips.map((c, i) => `<option value="${i}">${String(c.name || `Clip ${i + 1}`).replace(/[<>&"]/g, '')}</option>`).join('');
      if (clips.length) v.mixer.clipAction(clips[0]).play();
      sel.onchange = () => { v.mixer.stopAllAction(); v.mixer.clipAction(clips[Number(sel.value)]).play(); };
      applyWire(v);
      $('[data-name]').textContent = got.name;
      stats(v, size, clips);
      const notes = (got.notes ?? []).map((n) => n.text ?? n).filter(Boolean);
      if (notes.length) setNote(notes.join(' '));
      root.dataset.mode = 'ready';
    } catch (e) {
      root.dataset.mode = view?.model ? 'ready' : 'empty';
      if (!view?.model) { $('[data-stage]').hidden = true; $('[data-drop]').hidden = false; }
      setNote(`Couldn't open that: ${e.message}`, true);
    } finally {
      $('[data-busy]').hidden = true;
    }
  }

  function applyWire(v) {
    const on = $('[data-toggle="wire"]').classList.contains('is-on');
    v.model?.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m) m.wireframe = on; });
  }

  root.addEventListener('change', (e) => { if (e.target.matches('[data-file]')) { const files = [...e.target.files]; e.target.value = ''; open(files); } }); // copied first: clearing the picker empties its FileList
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-toggle]');
    if (!b || !view) return;
    const on = !b.classList.contains('is-on');
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    if (b.dataset.toggle === 'wire') applyWire(view);
    if (b.dataset.toggle === 'grid') view.grid.visible = on;
    if (b.dataset.toggle === 'spin') view.controls.autoRotate = on;
  });
  root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
  root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('is-over'); });
  root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); open([...(e.dataTransfer?.files ?? [])]); });
}
