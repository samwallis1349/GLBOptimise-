import { ASSETS, PACKS, angleLabel, typeLabel, isModel } from './vaultCatalog.js';
import { buyLink, PACK_PRICE } from './liveListings.js'; // 💷 £3 packs (21 Nov)
import './vault.css';

/**
 * Vault model item page (/vault/models/:id) — the complete 10-section product sheet:
 *  1. Header (Name, Tagline, Price, Commercial Use • Royalty-Free • Instant Download badges)
 *  2. Media Gallery (1. Hero shot, 2. 360° turntable GIF, 3. Animation preview, 4. Wireframe + textures, 5. Engine preview, 6. Scale reference)
 *  3. Quick Facts (Formats, Textures, Geometry, Rigging, Animations, Compatibility, Licence)
 *  4. Overview (1-sentence hook, bulleted key features, use cases)
 *  5. Animations Included (Movement, Combat, Expressive + interactive 3D pose cards)
 *  6. What's in the Download (Model files, Texture maps, Documentation / import guides, README)
 *  7. Full Specifications (Polygons, UV mapping, Textures, Rig details, Animations, File formats, Scale/units, Compatibility, Licence terms, Price)
 *  8. Why Buy From AssetBench (Royalty-free forever, Free updates, Clean editable files, Full documentation, Direct support)
 *  9. Tags & Keywords (8–12 relevant search terms)
 * 10. Pre-Publish Checklist (Hero image, Turntable GIF, Animation preview, Specs table, Price, Tags, Mobile preview)
 */

const MODELS = () => ASSETS.filter(isModel);
const find = (id) => MODELS().find((a) => a.id === id);
const packOf = (id) => PACKS.find((p) => p.id === id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const img = (id, small = false) => `/vault/${id}${small ? '-sm' : ''}.webp`;
const POSE = (id, clip, small = false) => `/vault/${id}-${clip.toLowerCase()}-pose${small ? '-sm' : ''}.webp`;

/** Lightweight animated 3D viewer: the model's own GLB on a slow turntable, playing its clips,
 *  with interactive Wireframe and Engine/Scale Grid toggles plus drag-to-orbit. */
function mountViewer(stage, posterUrl, modelUrl, onReady, { distance = 4.4, lift = 0.28 } = {}) { // un-rigged models sit further back (21 Nov)
  let poster = null;
  if (posterUrl) {
    poster = document.createElement('img');
    poster.className = 'vmp-viewer__poster';
    poster.src = posterUrl;
    poster.alt = '';
    stage.append(poster);
  }

  const can3d = (() => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch { return false; }
  })();
  if (!can3d || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    stage.dataset.mode = 'still';
    return () => { };
  }

  let disposed = false;
  let cleanup = () => { };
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
      // Balanced studio lighting without harsh white blowout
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

      // Soften overly high metalness so white studio lights illuminate every detail of the brass armour without dark crush
      model.traverse((n) => {
        if (n.isMesh && n.material) {
          const m = n.material;
          if (m.metalness !== undefined && m.metalness > 0.65) m.metalness = 0.62;
          if (m.roughness !== undefined && m.roughness < 0.25) m.roughness = 0.32;
          m.needsUpdate = true;
        }
      });

      // Rigged characters: measure from where the bones actually place the mesh.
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

      // Turntable pivot — character faces +Z towards camera, slightly angled for a heroic three-quarter opening view
      const pivot = new THREE.Group();
      scene.add(pivot);
      model.rotation.y = 0;
      pivot.add(model);
      pivot.rotation.y = 0.22;
      let spinning = true;

      // Optional wireframe overlay & engine grid helpers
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

      // Pointer drag to orbit horizontally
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

      camera.position.set(0, size.y * scale * lift, distance);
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
      if (poster) setTimeout(() => { if (!disposed) poster.remove(); }, 600);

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

/** Technical Vector Schematics (Humanoid Rig, PBR Stack, Metric & Iso View) */
function vectorSchematicsBox() {
  return `
    <div class="vmp-vec-schematics vmp-vec-schematics--stack" aria-label="Technical vector illustrations">
      <div class="vmp-vec-panel">
        <svg viewBox="0 0 320 120" class="vmp-vec-svg" aria-hidden="true">
          <g stroke="#b88228" stroke-width="1" opacity="0.35" stroke-dasharray="4 4">
            <line x1="20" y1="20" x2="300" y2="20"/><line x1="20" y1="60" x2="300" y2="60"/><line x1="20" y1="100" x2="300" y2="100"/>
            <line x1="160" y1="8" x2="160" y2="112"/>
          </g>
          <circle cx="160" cy="60" r="46" fill="none" stroke="#0c575b" stroke-width="1.5" stroke-dasharray="8 5"/>
          <g stroke="#0c575b" stroke-width="2.8" stroke-linecap="round">
            <line x1="160" y1="24" x2="160" y2="72"/>
            <line x1="126" y1="38" x2="194" y2="38"/>
            <line x1="126" y1="38" x2="108" y2="66"/><line x1="194" y1="38" x2="212" y2="66"/>
            <line x1="144" y1="72" x2="176" y2="72"/>
            <line x1="144" y1="72" x2="138" y2="106"/><line x1="176" y1="72" x2="182" y2="106"/>
          </g>
          <circle cx="160" cy="17" r="7" fill="#f3efe6" stroke="#b88228" stroke-width="2.5"/>
          ${[[160, 38], [126, 38], [194, 38], [108, 66], [212, 66], [160, 55], [160, 72], [144, 72], [176, 72], [138, 106], [182, 106]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#14b8a6" stroke="#0f191e" stroke-width="1.2"/>`).join('')}
          <text x="14" y="16" font-size="8.5" font-weight="800" fill="#0c575b" letter-spacing="1.4">FIG 01 · HUMANOID RIG</text>
          <text x="306" y="110" text-anchor="end" font-size="8.5" font-weight="800" fill="#b88228" letter-spacing="1">24 BONES · A-POSE</text>
        </svg>
        <div class="vmp-vec-panel__meta">
          <strong>24-Bone Humanoid Skeleton</strong>
          <span>Unity Mecanim &amp; UE5 retarget-ready hierarchy</span>
        </div>
      </div>

      <div class="vmp-vec-panel">
        <svg viewBox="0 0 320 120" class="vmp-vec-svg" aria-hidden="true">
          <g stroke-linejoin="round" stroke-width="1.8">
            <polygon points="150,78 225,96 150,114 75,96" fill="rgba(12,87,91,0.12)" stroke="#0c575b"/>
            <polygon points="150,58 225,76 150,94 75,76" fill="rgba(184,130,40,0.16)" stroke="#b88228"/>
            <polygon points="150,38 225,56 150,74 75,56" fill="rgba(56,189,248,0.16)" stroke="#0284c7"/>
            <polygon points="150,18 225,36 150,54 75,36" fill="rgba(212,154,53,0.28)" stroke="#0f191e"/>
          </g>
          <text x="14" y="16" font-size="8.5" font-weight="800" fill="#0c575b" letter-spacing="1.4">FIG 02 · PBR SHADER STACK</text>
          <text x="234" y="39" font-size="8" font-weight="800" fill="#0f191e">ALBEDO</text>
          <text x="234" y="59" font-size="8" font-weight="800" fill="#0284c7">NORMAL</text>
          <text x="234" y="79" font-size="8" font-weight="800" fill="#b88228">METALLIC</text>
          <text x="234" y="99" font-size="8" font-weight="800" fill="#0c575b">ROUGHNESS</text>
        </svg>
        <div class="vmp-vec-panel__meta">
          <strong>4 × 1024 px Unpacked + Embedded PBR</strong>
          <span>Single contiguous mesh · 1 draw call</span>
        </div>
      </div>

      <div class="vmp-vec-panel">
        <svg viewBox="0 0 320 120" class="vmp-vec-svg" aria-hidden="true">
          <g stroke="#0c575b" stroke-width="1.4" fill="none">
            <polygon points="160,42 225,70 160,98 95,70" fill="rgba(12,87,91,0.08)"/>
            <line x1="95" y1="70" x2="225" y2="70" stroke-dasharray="4 4"/>
            <line x1="160" y1="16" x2="160" y2="108" stroke="#b88228" stroke-width="2"/>
          </g>
          <polygon points="160,26 188,38 188,76 160,88 132,76 132,38" fill="rgba(212,154,53,0.22)" stroke="#b88228" stroke-width="1.8"/>
          <text x="14" y="16" font-size="8.5" font-weight="800" fill="#0c575b" letter-spacing="1.4">FIG 03 · METRIC &amp; ISO VIEW</text>
          <text x="306" y="110" text-anchor="end" font-size="8.5" font-weight="800" fill="#b88228" letter-spacing="1">1.80 M · 25–30° ISO</text>
        </svg>
        <div class="vmp-vec-panel__meta">
          <strong>1.80 m Metric Scale · 25–30° Iso Ready</strong>
          <span>Reads cleanly in isometric &amp; 3rd-person cameras</span>
        </div>
      </div>
    </div>
  `;
}

/** Compact 4-Up Orthographic Turnarounds strip */
function turnaroundsStrip(a) {
  const views = (a.views ?? []).filter((id) => ASSETS.some((x) => x.id === id) || VIEW_FILES.has(id));
  if (!views.length) return '';
  const viewLabels = { [`${a.id}-front`]: 'Front (0°)', [`${a.id}-side`]: 'Side (90°)', [`${a.id}-back`]: 'Back (180°)', [`${a.id}-three-quarter`]: 'Three-Quarter (45°)' };
  return `
    <div class="vmp-turnarounds">
      <div class="vmp-turnarounds__head">
        <h3>Orthographic Studio Turnarounds</h3>
        <span>Rendered at the pack's ${esc(angleLabel(a.angle))} camera elevation</span>
      </div>
      <div class="vmp-art">
        ${views.map((id) => `
          <figure class="vmp-art__item" data-lightbox-src="${img(id)}" data-lightbox-title="${esc(`${a.name} — ${viewLabels[id] || 'Product view'}`)}" role="button" tabindex="0">
            <img src="${img(id)}" alt="${esc(a.name)} — ${esc(viewLabels[id] || 'product art')}" />
            <figcaption>${esc(viewLabels[id] || id)}</figcaption>
          </figure>
        `).join('')}
      </div>
    </div>
  `;
}

/**
 * 🖼 Character art (21 Nov, user: "on our 3D character listing ... i need the character art we make for the model on
 * show as well"): the Character Factory's artwork - the splash, the front / side / back concept art and any art you
 * added - sent by the Vault Artist (worker/vault.js vault_art, merged in by liveListings.js). The first one large;
 * click any to see it full size.
 */
function characterArt(a) {
  const art = Array.isArray(a.art) ? a.art : [];
  if (!art.length) return '';
  // 👕 21 Nov: the key art straight onto a tee in Merch Studio (/merch-studio passes ?art / ?name to the app).
  const tee = `/merch-studio?${new URLSearchParams({ art: art[0].src, name: String(a.name).slice(0, 40) })}`;
  return `
    <div class="vmp-turnarounds__head">
      <h3>Character Art</h3>
      <span>The artwork made with this model · click to enlarge</span>
      <a class="vmp-tee-btn" href="${esc(tee)}">👕 Put it on a tee</a>
    </div>
    <div class="vmp-charart${art.length === 1 ? ' is-single' : ''}">
      ${art.map((x, i) => {
        const isCol = /colou?ring/i.test(x.label || '');
        return `
        <figure class="vmp-charart__item${i === 0 ? ' is-lead' : ''}${isCol ? ' is-colouring' : ''}" data-lightbox-src="${esc(x.src)}" data-lightbox-title="${esc(`${a.name} — ${x.label || 'Character art'}`)}" role="button" tabindex="0">
          <img src="${esc(x.src)}" alt="${esc(a.name)} — ${esc(x.label || 'character art')}" loading="${i === 0 ? 'eager' : 'lazy'}" />
          <figcaption>${isCol ? '🖍 ' : ''}${esc(x.label || 'Character art')}${isCol ? ` · <a href="${esc(x.src)}" download="${esc(a.id)}-colouring-page.webp" onclick="event.stopPropagation()">⬇ Download</a>` : ''}</figcaption>
        </figure>`;
      }).join('')}
    </div>`;
}

/** 5. Animations Included (Compact Movement, Combat & Expressive lists + single-row pose strip) */
function animationsSection(a) {
  const clipCount = a.clips?.length ?? 0;
  const thumbs = (a.clips ?? []).filter((c) => /^(idle|walk|run|attack|jump|death|hitreaction|victory)$/i.test(c));
  const groups = a.clipGroups ?? {
    movement: (a.clips ?? []).filter((c) => /idle|walk|run|jump/i.test(c)).map((c) => ({ id: c, label: c, duration: 'Loop', loop: true, note: 'Locomotion' })),
    combat: (a.clips ?? []).filter((c) => /attack|hit|death|special/i.test(c)).map((c) => ({ id: c, label: c, duration: 'Action', loop: false, note: 'Combat' })),
    expressive: (a.clips ?? []).filter((c) => /victory|talk/i.test(c)).map((c) => ({ id: c, label: c, duration: 'Emote', loop: false, note: 'Expressive' })),
  };
  // 2 Dec 2026 (user: vault artist must accept models with any number of animations): clips that fit no group are listed too, so every clip shows.
  const grouped = new Set([...(groups.movement ?? []), ...(groups.combat ?? []), ...(groups.expressive ?? []), ...(groups.other ?? [])].map((c) => c.id));
  const other = (a.clips ?? []).filter((c) => !grouped.has(c)).map((c) => ({ id: c, label: c, duration: 'Clip', loop: false, note: 'Other' }));

  const renderGroup = (title, badge, list) => `
    <div class="vmp-anim-group">
      <div class="vmp-anim-group__head">
        <h3>${esc(title)}</h3>
        <span>${list.length} · ${esc(badge)}</span>
      </div>
      <ul class="vmp-clips vmp-clips--compact">
        ${list.map((c) => `
          <li>
            <button type="button" class="vmp-clip" data-clip="${esc(c.id)}" data-view title="${esc(c.note)}">
              <span class="vmp-clip__play" aria-hidden="true">▶</span>
              <strong class="vmp-clip__title">${esc(c.label)}</strong>
              <small class="vmp-clip__note">${esc(c.note)}</small>
              <span class="vmp-clip__pill">${esc(c.duration)} · ${c.loop ? 'Loop' : '1×'}</span>
            </button>
          </li>
        `).join('')}
      </ul>
    </div>
  `;

  // 2 Dec 2026 (user: vault artist must accept models with any number of animations): a rigged model with no clips.
  if (!clipCount && !a.clipGroups) return `
    <div class="vmp-sec-head vmp-sec-head--compact">
      <div>
        <span class="vmp-sec-num">05 · Animations Included (0)</span>
        <h2 class="vmp-h2">Rigged, no animation clips</h2>
        <p class="vmp-hint">The skeleton and skin weights are ready for your own or library animations (Mixamo, Unity, Unreal).</p>
      </div>
    </div>`;

  return `
    <div class="vmp-sec-head vmp-sec-head--compact">
      <div>
        <span class="vmp-sec-num">05 · Animations Included (${clipCount})</span>
        <h2 class="vmp-h2">Movement, Combat &amp; Expressive Clips</h2>
        <p class="vmp-hint">Click any clip or pose below to play it live on the 3D character.</p>
      </div>
      <span class="vmp-anim-StatBadge">⚡ 30 fps · Keyframes −73% compressed (76k → 20.5k)</span>
    </div>
    <div class="vmp-anim-groups">
      ${renderGroup('Movement', 'Locomotion', groups.movement ?? [])}
      ${renderGroup('Combat', 'Action & Damage', groups.combat ?? [])}
      ${renderGroup('Expressive', 'Dialogue & Emotes', groups.expressive ?? [])}
      ${other.length || groups.other?.length ? renderGroup('Other', 'More clips', [...(groups.other ?? []), ...other]) : ''}
    </div>
    ${thumbs.length ? `
      <div class="vmp-action-wrap">
        <div class="vmp-action">
          ${thumbs.map((c) => `
            <button type="button" class="vmp-action__card" data-clip="${esc(c)}" data-view aria-label="Play ${esc(c)} in the 3D preview">
              <img src="${POSE(a.id, c, true)}" alt="${esc(a.name)} — ${esc(c)}" loading="lazy" width="240" height="240" />
              <span class="vmp-action__name"><span aria-hidden="true">▶</span> ${esc(c === 'HitReaction' ? 'Hit' : c)}</span>
            </button>`).join('')}
        </div>
      </div>
    ` : ''}
  `;
}

/** 6. What's in the Download (Model files, Texture maps, Documentation / import guides, README) */
function downloadSection(a) {
  const pkg = a.downloadPackage ?? [
    { category: 'Model files', folder: '01_3D_Models/ & 02_Animations/', items: ['Character_Ready.glb (all clips)', 'Character_Rigged.glb & .fbx', 'Character_Static.glb', '10 individual clip GLB/FBX files'] },
    { category: 'Texture maps', folder: '03_Textures/', items: ['BaseColour.png (1024×1024)', 'Normal.png (1024×1024)', 'Metallic.png (1024×1024)', 'Roughness.png (1024×1024)'] },
    { category: 'Documentation / import guides', folder: '05_Documentation/', items: ['Import_Instructions.md (Unity, Unreal, Godot, Blender)', 'Model_Specifications.md & Specifications.json', 'Animation_List.md & Licence.txt'] },
    { category: 'README', folder: '05_Documentation/ & 04_Product_Artwork/', items: ['README.pdf (illustrated manual & QC report)', 'README.txt (plain-text manifest)', 'Promotional renders & turnaround views'] },
  ];

  return `
    <div class="vmp-sec-head">
      <div>
        <span class="vmp-sec-num">06 · What's in the Download</span>
        <h2 class="vmp-h2">Complete Package Contents</h2>
        <p class="vmp-hint">Cleanly organised folders with zero proprietary lock-in — ready to unzip straight into your project.</p>
      </div>
    </div>
    <div class="vmp-download-grid">
      ${pkg.map((g, i) => `
        <div class="vmp-dl-card">
          <div class="vmp-dl-card__top">
            <span class="vmp-dl-card__num">0${i + 1}</span>
            <div>
              <h3>${esc(g.category)}</h3>
              <code>${esc(g.folder)}</code>
            </div>
          </div>
          <ul class="vmp-dl-card__list">
            ${g.items.map((item) => `<li><span class="vmp-includes__tick" aria-hidden="true">✓</span><span>${esc(item)}</span></li>`).join('')}
          </ul>
        </div>
      `).join('')}
    </div>
  `;
}

/** 7. Full Specifications (All 10 required rows) */
function fullSpecsSection(a) {
  const s = a.specs ?? {};
  const price = PACK_PRICE; // every paid pack is £3 (the one Stripe payment link)
  const rows = [
    ['Polygons', s.polygons ?? `${(s.triangles ?? 30000).toLocaleString('en-GB')} triangles`],
    ['UV mapping', s.uvMapping ?? 'Yes — non-overlapping 0–1 UV channel (TEXCOORD_0)'],
    ['Textures (resolution & maps)', s.textures ?? '1024 × 1024 px PBR (Base Colour, Normal, Metallic, Roughness)'],
    ['Rig details', s.rigDetails ?? (s.bones ? `${s.bones} bones, humanoid rig, full skin weights` : 'Humanoid rig')],
    ['Animations', s.animationsSpec ?? (a.clips?.length ? `${a.clips.length} skeletal animation${a.clips.length === 1 ? '' : 's'} (${a.clips.join(', ')})` : 'None (rigged, no clips)')],
    ['File formats', s.fileFormatsSpec ?? (s.formats ?? 'GLB, FBX, PNG, PDF, JSON')],
    ['Scale / units', s.scaleUnits ?? `${s.height ?? '1.80 m tall'} · Metres (1 unit = 1 m) · +Y up`],
    ['Software compatibility', s.compatibility ?? 'Unity, Unreal Engine 5, Godot 4, Blender, Visual Studio, Three.js'],
    ['Licence terms', s.licenceTerms ?? (s.licence ?? 'Commercial & non-commercial use, royalty-free forever, no attribution required')],
    ['Price', s.priceSpec ?? ((a.price ?? 2.5) === 0 ? 'Free download' : (buyLink(a) ? `£${price} GBP · one-off payment · the full ZIP downloads straight after paying` : `£${price} GBP (one-off payment · full pack coming soon)`))],
  ];

  return `
    <div class="vmp-sec-head">
      <div>
        <span class="vmp-sec-num">07 · Full Specifications</span>
        <h2 class="vmp-h2">Technical Specifications Sheet</h2>
        <p class="vmp-hint">Specifications are based on the listed source model and available file details.</p>
      </div>
    </div>
    <dl class="vmp-specs">
      ${rows.map(([k, v]) => `
        <div class="vmp-spec">
          <dt>${esc(k)}</dt>
          <dd>${esc(v)}</dd>
        </div>
      `).join('')}
    </dl>
  `;
}

/** Compact Search Tags Bar */
function tagsSection(a) {
  const tags = a.tags ?? [
    'brass-knight', 'clockwork-knight', 'steampunk-character', 'fantasy-warrior',
    'rigged-3d-character', 'humanoid-rig', 'animated-glb', 'fbx-character',
    'low-poly-pbr', 'isometric-rpg', 'unity-humanoid', 'godot-ready',
  ];
  return `
    <div class="vmp-meta-box" id="vmp-tags">
      <span class="vmp-sec-num">Tags &amp; Keywords (${tags.length})</span>
      <div class="vmp-tags-list">
        ${tags.map((t) => `<button type="button" class="vmp-kw-tag" data-copy-tag="${esc(t)}" title="Click to copy #${esc(t)}">#${esc(t)}</button>`).join('')}
      </div>
    </div>
  `;
}

// Views published beside the listing are plain files under /vault
const VIEW_FILES = new Set(ASSETS.flatMap((x) => x.views ?? []));

/**
 * 🧊 An un-rigged model's page (21 Nov, user: "put those in unrigged models"): the same live 3D viewer, its four
 * turnaround renders, honest specs (no rig, no animations) and the download - none of a character pack's rig
 * diagrams, clip lists or "Fully Rigged" claims.
 */
function renderStatic(container, root, a) {
  const p = packOf(a.pack);
  const s = a.specs ?? {};
  const tris = Number(s.triangles) || 0;
  const isFree = (a.price ?? 0) === 0;
  const buy = buyLink(a);
  const views = (a.views ?? []).filter((id) => VIEW_FILES.has(id));
  const viewName = (id) => ({ front: 'Front', side: 'Side', back: 'Back', 'three-quarter': 'Three-quarter' })[id.slice(a.id.length + 1)] ?? 'View';
  document.title = `${a.name} — free 3D model (GLB) · Asset Bench`;
  root.innerHTML = `
    <nav class="container vsm-crumbs" aria-label="Breadcrumb"><a href="/shop">← Shop</a> › <a href="/shop#vlt-characters">3D models</a> › <span>${esc(a.name)}</span></nav>
    <section class="container vsm">
      <div class="vsm__view">
        <div class="vmp-viewer" data-viewer data-mode="loading">
          <button type="button" class="vmp-viewer__badge" data-badge disabled>Turntable</button>
          <div class="vmp-viewer__tools">
            <button type="button" class="vmp-viewer__tool" data-toggle-wire aria-pressed="false">Wireframe</button>
            <button type="button" class="vmp-viewer__tool" data-toggle-grid aria-pressed="false">Grid</button>
            <span class="vmp-viewer__flag" aria-hidden="true">Live 3D</span>
          </div>
          <div class="vmp-viewer__status" data-viewer-status>Drag to rotate</div>
        </div>
        <p class="vmp-caption">Drag to orbit the live model, or toggle Wireframe and Grid.</p>
      </div>
      <aside class="vsm__info">
        <p class="vsm__eyebrow">${esc(p?.name ?? '3D Models')} · Un-rigged</p>
        <h1 class="vsm__title">${esc(a.name)}</h1>
        <p class="vsm__tagline">${esc(a.tagline ?? '')}</p>
        <dl class="vsm__specs">
          <div><dt>Triangles</dt><dd>${tris ? tris.toLocaleString('en-GB') : '—'}</dd></div>
          <div><dt>Textures</dt><dd>${esc(s.textures ?? 'PBR, up to 2048 px (WebP)')}</dd></div>
          <div><dt>Format</dt><dd>${esc(s.formats ?? 'GLB (Meshopt compressed)')}</dd></div>
          <div><dt>Rig</dt><dd>None - a static model</dd></div>
          <div><dt>Engines</dt><dd>Unity, Unreal 5, Godot 4, Blender, Visual Studio</dd></div>
          <div><dt>Licence</dt><dd>${esc(s.licenceTerms ?? 'Commercial use, royalty-free')}</dd></div>
        </dl>
        ${isFree
          ? `<a class="vmp-paladin-cta vsm__cta" href="${esc(a.model)}" download="${esc(a.id)}.glb">⬇ Download Free GLB</a>`
          : buy
            ? `<a class="vmp-paladin-cta vsm__cta" href="${esc(buy)}" rel="noopener">£${PACK_PRICE} — Buy the model</a>`
            : `<button type="button" class="vmp-paladin-cta vsm__cta" disabled>Coming soon</button>`}
        <p class="vsm__small">Game-ready: drops into Unity, Unreal, Godot, Blender, Visual Studio and three.js. Need an FBX? <a href="/convert-files">Convert Files</a> turns the GLB into one.</p>
      </aside>
    </section>
    ${views.length ? `<section class="container vsm-views"><h2>Turnaround</h2><div class="vsm-views__grid">${views.map((id) => `
      <figure class="vsm-views__item" data-zoom="${img(id)}" role="button" tabindex="0"><img src="${img(id, true)}" alt="${esc(a.name)} - ${viewName(id)}" loading="lazy" /><figcaption>${viewName(id)}</figcaption></figure>`).join('')}</div></section>` : ''}
    <dialog class="vmp-lightbox" data-zoom-box aria-label="Preview"><div class="vmp-lightbox__inner"><div class="vmp-lightbox__bar"><strong data-zoom-cap></strong><button type="button" class="vmp-lightbox__close" data-zoom-close>× Close</button></div><div class="vmp-lightbox__stage"><img data-zoom-img alt="" /></div></div></dialog>`;
  container.appendChild(root);

  const stage = root.querySelector('[data-viewer]');
  const statusEl = root.querySelector('[data-viewer-status]');
  const stop = mountViewer(stage, img(a.id), a.model, (api) => {
    stage.dataset.mode = 'live';
    const badge = root.querySelector('[data-badge]');
    badge.disabled = false;
    badge.addEventListener('click', () => { api.setSpinning(!api.spinning); badge.textContent = api.spinning ? 'Turntable' : 'Paused'; });
    for (const [sel, get, set] of [['[data-toggle-wire]', () => api.wireframe, api.setWireframe], ['[data-toggle-grid]', () => api.grid, api.setGrid]]) {
      const b = root.querySelector(sel);
      b?.addEventListener('click', () => { if (!set) return; set(!get()); b.setAttribute('aria-pressed', String(get())); b.classList.toggle('is-on', get()); });
    }
    if (statusEl) statusEl.textContent = 'Drag to rotate';
    }, { distance: 6.2, lift: 0.05 });
  const box = root.querySelector('[data-zoom-box]');
  root.querySelectorAll('[data-zoom]').forEach((f) => {
    const open = () => { box.querySelector('[data-zoom-img]').src = f.dataset.zoom; box.querySelector('[data-zoom-cap]').textContent = `${a.name} - ${f.querySelector('figcaption').textContent}`; box.showModal(); };
    f.addEventListener('click', open);
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  root.querySelector('[data-zoom-close]')?.addEventListener('click', () => box.close());
  box?.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  return () => stop?.();
}

export function render(container, params = {}) {
  const a = find(params.id);
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'vmp';

  if (!a) {
    root.innerHTML = `
      <section class="container vmp-missing">
        <h1>Model not found</h1>
        <p>This listing isn't in the Shop (or isn't a 3D model). <a href="/shop">Back to the Shop</a>.</p>
      </section>`;
    container.appendChild(root);
    document.title = 'Model not found — Asset Bench';
    return;
  }
  // 🧊 Un-rigged models (no clips, not a rigged listing) get their own lean page.
  if (!(a.clips?.length) && a.sub !== 'rigged') return renderStatic(container, root, a);

  const p = packOf(a.pack);
  document.title = `${a.name} — 3D character pack · Asset Bench`;
  const price = PACK_PRICE;
  const buy = buyLink(a); // the Stripe link with this model's id, once its pack is stored
  const clipCount = a.clips?.length ?? 0;
  // 20 Nov: free listings download now; priced ones (the Vault Artist's, £2.50) aren't on sale yet - say so.
  const isFree = (a.price ?? 2.5) === 0;
  const badges = a.badges ?? ['Commercial Use', 'Royalty-Free', isFree ? 'Free Download' : buy ? 'Instant Download' : 'Full pack coming soon'];

  root.innerHTML = `
    <header class="vmp-top">
      <div class="container vmp-top__inner">
        <a class="vmp-crumb" href="/shop">← Shop</a>
        <nav class="vmp-crumb" aria-label="Breadcrumb">
          <a href="/shop">Libraries</a><span aria-hidden="true">›</span><a href="/shop">${esc(p.name)}</a><span aria-hidden="true">›</span><span aria-current="page">${esc(a.name)}</span>
        </nav>
        <nav class="vmp-jump" aria-label="Listing sections">
          <a href="#vmp-3d-stage">3D Turntable</a>
          <a href="#vmp-animations">Animations (${clipCount})</a>
          <a href="#vmp-download">Download</a>
          <a href="#vmp-specs">Specs</a>
          <a href="#vmp-tags">Tags</a>
        </nav>
        <span class="vmp-tag">3D character pack</span>
      </div>
    </header>

    <article class="container vmp-unified-card">
      <section class="vmp-paladin-hero" id="vmp-header">
        <div class="vmp-paladin-hero__grid">
        <div class="vmp-paladin-stage">
          <!-- Intricate Clockwork & Astrolabe Vector Halo behind the unboxed character -->
          <svg class="vmp-paladin-vector" viewBox="0 0 700 840" aria-hidden="true">
            <defs>
              <radialGradient id="vmpHalo" cx="50%" cy="46%" r="48%">
                <stop offset="0%" stop-color="#e3dac6" stop-opacity="0.9"/>
                <stop offset="65%" stop-color="#eae3d3" stop-opacity="0.35"/>
                <stop offset="100%" stop-color="#f3efe6" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <circle cx="350" cy="390" r="320" fill="url(#vmpHalo)"/>
            <circle cx="350" cy="390" r="285" fill="none" stroke="#b88228" stroke-width="1.5" opacity="0.45" stroke-dasharray="12 8"/>
            <circle cx="350" cy="390" r="250" fill="none" stroke="#0c575b" stroke-width="1.2" opacity="0.32"/>
            <circle cx="350" cy="390" r="205" fill="none" stroke="#b88228" stroke-width="1" opacity="0.35" stroke-dasharray="4 6"/>
            <line x1="35" y1="390" x2="665" y2="390" stroke="#0c575b" stroke-width="1" opacity="0.22" stroke-dasharray="6 6"/>
            <line x1="350" y1="50" x2="350" y2="750" stroke="#0c575b" stroke-width="1" opacity="0.22" stroke-dasharray="6 6"/>
            <!-- Precision Vector Corner Crosshairs -->
            <path d="M40,60 L75,60 M40,60 L40,95 M660,60 L625,60 M660,60 L660,95 M40,770 L75,770 M40,770 L40,735 M660,770 L625,770 M660,770 L660,735" stroke="#0c575b" stroke-width="2" fill="none" opacity="0.45"/>
            <text x="52" y="50" font-size="10" font-weight="800" fill="#0c575b" letter-spacing="2.5" opacity="0.7">FIG. 00 // CLOCKWORK AUTOMATON</text>
            <text x="648" y="50" text-anchor="end" font-size="10" font-weight="800" fill="#b88228" letter-spacing="2" opacity="0.8">SCALE 1:1 · 1.80M</text>
          </svg>
          <figure class="vmp-paladin-figure" data-lightbox-src="/vault/${a.id}-paladin.webp" data-lightbox-title="${esc(`${a.name} — Animated Clockwork Character for Games`)}" role="button" tabindex="0" aria-label="Enlarge ${esc(a.name)} studio illustration">
            <img src="/vault/${a.id}-paladin-cutout.webp" onerror="this.onerror=null;this.src='${img(a.id)}'" alt="${esc(a.name)} — Animated Clockwork Character for Games" fetchpriority="high" />
          </figure>
        </div>

        <div class="vmp-paladin-info">
          <div class="vmp-paladin-topbar">
            <span class="vmp-paladin-eyebrow">Product</span>
            <div class="vmp-paladin-tools">
              <button type="button" class="vmp-paladin-iconbtn" data-lightbox-src="/vault/${a.id}-paladin.webp" data-lightbox-title="${esc(`${a.name} — High-Resolution Character Sheet`)}" title="Inspect full-resolution artwork">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <span>−</span>
              </button>
              <a href="#vmp-3d-stage" class="vmp-paladin-iconbtn vmp-paladin-iconbtn--3d" title="Jump to interactive 3D turntable">⟳ 3D</a>
              <button type="button" class="vmp-paladin-iconbtn vmp-paladin-iconbtn--sq" data-copy-tag="${esc(a.id)}" title="Save / copy listing link">♡</button>
            </div>
          </div>

          <div class="vmp-header-block">
            <p class="vmp-kicker">01 · Header · ${esc(p.name)} · ${esc(typeLabel(a))}</p>
            <h1>${esc(a.name)}</h1>
            <p class="vmp-paladin-sub">Animated Clockwork<br/>Character for Games</p>
            <p class="vmp-tagline">${esc(a.tagline ?? '')}</p>
          </div>

          <ul class="vmp-paladin-checks" aria-label="Key product highlights">
            <li><span class="vmp-paladin-check" aria-hidden="true">✓</span> Fully Rigged</li>
            <li><span class="vmp-paladin-check" aria-hidden="true">✓</span> ${clipCount || 10} Game-Ready Animations</li>
            <li><span class="vmp-paladin-check" aria-hidden="true">✓</span> PBR Brass Textures</li>
            <li><span class="vmp-paladin-check" aria-hidden="true">✓</span> Unity, Unreal, Godot, Blender</li>
          </ul>

          <ul class="vmp-trust-badges" aria-label="Licence and delivery badges">
            ${badges.map((b) => `<li><span class="vmp-trust-badges__dot" aria-hidden="true">✓</span> ${esc(b)}</li>`).join('')}
          </ul>

          <div class="vmp-paladin-specbox">
            <div class="vmp-paladin-specbox__head">
              <strong>Specifications</strong>
              <span>Clean</span>
            </div>
            <dl class="vmp-paladin-specbox__rows">
              <div><dt>Triangles</dt><dd>~30k <small>(${(a.specs?.triangles ?? 29999).toLocaleString('en-GB')})</small></dd></div>
              <div><dt>Rig ${a.specs?.bones ?? 24}</dt><dd>${a.specs?.bones ?? 24} Bones</dd></div>
              <div><dt>Textures</dt><dd>1024px <small>(4 PBR)</small></dd></div>
            </dl>
            <p class="vmp-paladin-specbox__lic">Licence Commercial, No Royalties</p>
            ${isFree
              ? `<a class="vmp-paladin-cta" href="${a.model ?? `/vault/models/${a.id}.glb`}" download="${a.id}.glb">⬇ Download Free GLB</a>`
              : buy
                ? `<a class="vmp-paladin-cta" href="${esc(buy)}" rel="noopener">£${price} — Buy the full pack</a>`
                : `<button type="button" class="vmp-paladin-cta" disabled>£${price} — Add to Cart <small>· Coming Soon</small></button>`}
            <div class="vmp-paladin-specbox__foot">
              <span>${isFree ? 'Free · the game-ready GLB with every clip' : buy ? 'One-off payment · secure Stripe checkout · the ZIP downloads straight after' : 'One-off payment · full ZIP when sales open'}</span>
              <a href="#vmp-download">What's in the ZIP ↓</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="vmp-3d-deck" id="vmp-3d-stage">
      <div class="vmp-stage-col">
        <div class="vmp-deck-head">
          <span class="vmp-sec-num">Interactive WebGL Inspection</span>
          <h2>Live 3D Turntable &amp; Real-Time Bone Playback</h2>
        </div>
        <div class="vmp-viewer" data-viewer data-mode="loading">
          <button type="button" class="vmp-viewer__badge" data-badge disabled>Turntable</button>
          <div class="vmp-viewer__tools">
            <button type="button" class="vmp-viewer__tool" data-toggle-wire aria-pressed="false" title="Toggle 3D wireframe topology overlay">Wireframe</button>
            <button type="button" class="vmp-viewer__tool" data-toggle-grid aria-pressed="false" title="Toggle 1.80 m scale bounds and ground grid">1.8m Grid</button>
            <span class="vmp-viewer__flag" aria-hidden="true">Live 3D</span>
          </div>
          <div class="vmp-viewer__status" data-viewer-status>Playing: <strong>Idle</strong> · Drag to rotate</div>
        </div>
        <p class="vmp-caption">Drag horizontally to orbit the live 3D model, toggle Wireframe or 1.8m Grid, or pick any animation below.</p>
        ${turnaroundsStrip(a)}
      </div>
      <div class="vmp-deck-facts">
        ${vectorSchematicsBox()}
      </div>
    </section>

    ${Array.isArray(a.art) && a.art.length ? `<section class="vmp-band" id="vmp-art">${characterArt(a)}</section>` : ''}

    <section class="vmp-band" id="vmp-animations">
      ${animationsSection(a)}
    </section>

    <section class="vmp-band" id="vmp-download">
      ${downloadSection(a)}
    </section>

    <section class="vmp-band" id="vmp-specs">
      ${fullSpecsSection(a)}
    </section>

    <section class="vmp-band" id="vmp-footer-meta">
      ${tagsSection(a)}
    </section>
    </article>

    <dialog class="vmp-lightbox" data-lightbox aria-label="Media preview">
      <div class="vmp-lightbox__inner">
        <div class="vmp-lightbox__bar">
          <strong data-lightbox-caption></strong>
          <button type="button" class="vmp-lightbox__close" data-lightbox-close aria-label="Close preview">× Close</button>
        </div>
        <div class="vmp-lightbox__stage">
          <img data-lightbox-img alt="" />
        </div>
      </div>
    </dialog>
  `;
  container.appendChild(root);

  const stage = root.querySelector('[data-viewer]');
  const statusEl = root.querySelector('[data-viewer-status]');
  const wireBtn = root.querySelector('[data-toggle-wire]');
  const gridBtn = root.querySelector('[data-toggle-grid]');

  // The turntable badge doubles as its pause/resume control.
  const badge = root.querySelector('[data-badge]');
  badge.textContent = 'Turntable · spinning';
  badge.removeAttribute('disabled');

  let viewer = null;
  const updateStatus = () => {
    if (!viewer || !statusEl) return;
    const extras = [viewer.wireframe && 'Wireframe ON', viewer.grid && '1.8m Grid ON'].filter(Boolean).join(' · ');
    statusEl.innerHTML = `Playing: <strong>${esc(viewer.activeClip || 'Idle')}</strong>${extras ? ` · <span>${esc(extras)}</span>` : ' · Drag to rotate'}`;
  };

  const stopViewer = mountViewer(stage, img(a.id), a.model, (api) => {
    viewer = api;
    const setBadge = () => {
      badge.textContent = viewer.spinning ? 'Turntable · spinning' : 'Turntable · paused';
      badge.classList.toggle('is-paused', !viewer.spinning);
    };
    badge.addEventListener('click', () => {
      viewer.spinning = !viewer.spinning;
      viewer.setSpinning(viewer.spinning);
      setBadge();
    });
    setBadge();

    wireBtn?.addEventListener('click', () => {
      viewer.setWireframe(!viewer.wireframe);
      wireBtn.classList.toggle('is-active', viewer.wireframe);
      wireBtn.setAttribute('aria-pressed', String(viewer.wireframe));
      updateStatus();
    });

    gridBtn?.addEventListener('click', () => {
      viewer.setGrid(!viewer.grid);
      gridBtn.classList.toggle('is-active', viewer.grid);
      gridBtn.setAttribute('aria-pressed', String(viewer.grid));
      updateStatus();
    });

    // Highlight Idle initially
    root.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('is-playing', x.dataset.clip === (viewer.activeClip || 'Idle')));

    // Any clip chip or action thumbnail plays that clip on the viewer and scrolls it into view.
    root.querySelectorAll('[data-clip]').forEach((b) => b.addEventListener('click', () => {
      const name = b.dataset.clip;
      if (viewer.play(name)) {
        root.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('is-playing', x.dataset.clip === name));
        updateStatus();
        if (b.hasAttribute('data-view')) stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }));

    // Media Gallery "Try in 3D" & stage strip quick actions
    root.querySelectorAll('[data-viewer-action]').forEach((btn) => btn.addEventListener('click', () => {
      const act = btn.dataset.viewerAction;
      if (act === 'turntable') {
        viewer.spinning = true;
        viewer.setSpinning(true);
        setBadge();
      } else if (act === 'wireframe') {
        viewer.setWireframe(!viewer.wireframe);
        wireBtn?.classList.toggle('is-active', viewer.wireframe);
        wireBtn?.setAttribute('aria-pressed', String(viewer.wireframe));
      } else if (act === 'grid') {
        viewer.setGrid(!viewer.grid);
        gridBtn?.classList.toggle('is-active', viewer.grid);
        gridBtn?.setAttribute('aria-pressed', String(viewer.grid));
      } else if (act?.startsWith('clip:')) {
        const clip = act.slice(5);
        if (viewer.play(clip)) {
          root.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('is-playing', x.dataset.clip === clip));
        }
      }
      updateStatus();
      stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  });

  // Lightbox inspection for Media Gallery & Turnarounds
  const lightbox = root.querySelector('[data-lightbox]');
  const lbImg = root.querySelector('[data-lightbox-img]');
  const lbCap = root.querySelector('[data-lightbox-caption]');
  const openLightbox = (src, title) => {
    if (!lightbox || !lbImg) return;
    lbImg.src = src;
    lbImg.alt = title || '';
    if (lbCap) lbCap.textContent = title || '';
    if (!lightbox.open) lightbox.showModal();
  };
  root.querySelectorAll('[data-lightbox-src]').forEach((el) => {
    el.addEventListener('click', () => openLightbox(el.dataset.lightboxSrc, el.dataset.lightboxTitle));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openLightbox(el.dataset.lightboxSrc, el.dataset.lightboxTitle);
      }
    });
  });
  root.querySelector('[data-lightbox-close]')?.addEventListener('click', () => lightbox?.close());
  lightbox?.addEventListener('click', (e) => { if (e.target === lightbox) lightbox.close(); });

  // Copy keyword tag on click
  root.querySelectorAll('[data-copy-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.copyTag;
      navigator.clipboard?.writeText(tag).catch(() => {});
      const prevText = btn.textContent;
      btn.textContent = `✓ Copied #${tag}`;
      btn.classList.add('is-copied');
      setTimeout(() => {
        btn.textContent = prevText;
        btn.classList.remove('is-copied');
      }, 1400);
    });
  });

  return stopViewer; // router cleanup: stops the render loop on navigation
}
