import { ASSETS, PACKS, isModel } from './vaultCatalog.js';
import { buyLink, PACK_PRICE } from './liveListings.js'; // 💷 £3 packs (21 Nov)
import { mountViewer, versionedUrl, VAULT_ASSET_VERSION } from './modelViewer.js';
import { addToBasket, mountBasketDrawer } from './shopBasket.js';
import './vault.css';

/**
 * Vault / Shop 3D model product page (/shop/:slug and /vault/models/:id).
 * Shows a static WebP poster first and loads the compressed /opt/ GLB on demand
 * when the visitor clicks "View in 3D" or any animation clip.
 */

const MODELS = () => ASSETS.filter(isModel);
const find = (id) => MODELS().find((a) => a.id === id);
const packOf = (id) => PACKS.find((p) => p.id === id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const img = (id, small = false, ver = VAULT_ASSET_VERSION) => versionedUrl(`/vault/${id}${small ? '-sm' : ''}.webp`, ver);
const POSE = (id, clip, small = false) => versionedUrl(`/vault/${id}-${clip.toLowerCase()}-pose${small ? '-sm' : ''}.webp`);

function modelHeroBannerHtml(src, alt, zoomAttr) {
  return `
    <div class="container">
      <figure class="shp-hero-banner shp-hero-banner--auto" data-hero-banner ${zoomAttr} role="button" tabindex="0">
        <img class="shp-hero-banner__bg" src="${esc(src)}" alt="" aria-hidden="true" loading="eager" decoding="async" />
        <img class="shp-hero-banner__img" src="${esc(src)}" alt="${esc(alt)}" loading="eager" decoding="sync" fetchpriority="high" />
      </figure>
    </div>
  `;
}

function wireModelHeroBanner(root) {
  const fig = root.querySelector('[data-hero-banner]');
  const im = fig?.querySelector('.shp-hero-banner__img');
  if (!fig || !im) return;
  const sync = () => {
    if (!im.naturalWidth || !im.naturalHeight) return;
    const isWide = im.naturalWidth / im.naturalHeight >= 1.18;
    fig.classList.toggle('shp-hero-banner--wide', isWide);
    fig.classList.toggle('shp-hero-banner--auto', !isWide);
  };
  if (im.complete) sync();
  else im.addEventListener('load', sync, { once: true });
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
            <img src="${img(id, true)}" alt="${esc(a.name)} — ${esc(viewLabels[id] || 'product art')}" loading="lazy" decoding="async" width="560" height="560" />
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

/** Someone else's CC0 model: credited, never called ours or AI generated. Live listings carry it as a credit line. */
function sourceOf(a) {
  if (a.source) return a.source;
  const m = /^"[^"]+" by (.+) on (Poly Haven) \(CC0\)$/.exec(a.credit ?? '');
  if (!m) return null;
  const url = /https:\/\/polyhaven\.com\/a\/\w+/.exec(a.description ?? '')?.[0] ?? 'https://polyhaven.com';
  return { by: m[1], site: m[2], url, licence: 'CC0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', listed: true };
}
/** "1.27,1.00,1.83" (width, height, depth) in a live listing, or already written out. */
const sizeLabel = (v) => { const d = String(v ?? '').split(',').map(Number); return d.length === 3 && d.every(Number.isFinite) ? `${d[0].toFixed(2)} × ${d[2].toFixed(2)} × ${d[1].toFixed(2)} m (W × D × H)` : v; };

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
  const price = PACK_PRICE;
  const isFree = (a.price ?? 0) === 0;
  const buy = buyLink(a);
  const views = (a.views ?? []).filter((id) => VIEW_FILES.has(id));
  const viewName = (id) => ({ front: 'Front', side: 'Side', back: 'Back', 'three-quarter': 'Three-quarter' })[id.slice(a.id.length + 1)] ?? 'View';
  const heroSrc = img(a.id, false, a.live);
  const src = sourceOf(a);
  document.title = `${a.name} — ${isFree ? 'free 3D model' : `3D model (£${price})`} (GLB) · Asset Bench`;
  root.innerHTML = `
    <nav class="container vsm-crumbs" aria-label="Breadcrumb">${src && !src.listed ? '<a href="/free-assets">← Assets</a> › <a href="/free-assets">3D models</a>' : '<a href="/shop">← Shop</a> › <a href="/shop?tab=models">3D models</a>'} › <span>${esc(a.name)}</span></nav>
    ${modelHeroBannerHtml(heroSrc, a.name, `data-zoom="${esc(heroSrc)}"`)}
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
        <div class="shp-tag-row">
          <p class="vsm__eyebrow" style="margin:0">${esc(p?.name ?? '3D Models')} · Un-rigged</p>
          <span class="shp-ai-badge">${src ? `${esc(src.licence)} · by ${esc(src.by)}` : 'AI generated'}</span>
        </div>
        <h1 class="vsm__title">${esc(a.name)}</h1>
        <div class="vsm__price${isFree ? ' is-free' : ''}">${isFree ? 'Free' : `£${price} <small>one-off · commercial use</small>`}</div>
        <p class="vsm__tagline">${esc(a.tagline ?? '')}</p>
        <dl class="vsm__specs">
          <div><dt>Triangles</dt><dd>${tris ? tris.toLocaleString('en-GB') : '—'}</dd></div>
          <div><dt>Textures</dt><dd>${esc(s.textures ?? 'PBR, up to 2048 px (WebP)')}</dd></div>
          <div><dt>Format</dt><dd>${esc(s.formats ?? 'GLB (Meshopt compressed)')}</dd></div>
          <div><dt>Rig</dt><dd>None - a static model</dd></div>
          ${src ? `${s.size ? `<div><dt>Size</dt><dd>${esc(sizeLabel(s.size))}</dd></div>` : ''}
          <div><dt>Made by</dt><dd>${esc(src.by)}</dd></div>
          <div><dt>Source</dt><dd><a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.site)}</a></dd></div>
          <div><dt>Licence</dt><dd><a href="${esc(src.licenceUrl)}" target="_blank" rel="noopener noreferrer">${esc(src.licence)}, free for any use</a></dd></div>` : `<div><dt>Engines</dt><dd>Unity, Unreal 5, Godot 4, Blender, Visual Studio</dd></div>
          <div><dt>Licence</dt><dd>${esc(s.licenceTerms ?? 'Commercial use, royalty-free')}</dd></div>
          <div><dt>Content</dt><dd>AI generated content · studio cleaned</dd></div>`}
        </dl>
        <div class="vsm__actions">
          ${isFree
            ? `<a class="vmp-paladin-cta vsm__cta" href="${esc(a.download ?? a.model)}" download="${esc(a.id)}.glb">⬇ Download Free GLB</a>`
            : buy
              ? `<a class="vmp-paladin-cta vsm__cta" href="${esc(buy)}" rel="noopener">£${price} — Buy the model</a>`
              : `<button type="button" class="vmp-paladin-cta vsm__cta" data-add-basket-buy>🛒 Add to basket · £${price}</button>`}
          ${(isFree || buy) && !(src && !src.listed) ? `<button type="button" class="vsm__basket-btn" data-add-basket>Add to basket</button>` : ''}
        </div>
        <p class="vsm__small">${src ? `Asset Bench didn’t make this model. ${src.listed ? 'We made this smaller web version of the original.' : `We converted the original from ${esc(src.format ?? 'FBX')} to GLB, with its textures inside the file. It opens in Blender, Godot, Unreal and three.js; Unity needs a glTF importer.`}` : 'Game-ready: drops into Unity, Unreal, Godot, Blender, Visual Studio and three.js.'} Need an FBX? <a href="/convert-files">3D Model Converter</a> turns the GLB into one.</p>
      </aside>
    </section>
    ${views.length ? `<section class="container vsm-views"><h2>Turnaround</h2><div class="vsm-views__grid">${views.map((id) => `
      <figure class="vsm-views__item" data-zoom="${img(id)}" role="button" tabindex="0"><img src="${img(id, true)}" alt="${esc(a.name)} - ${viewName(id)}" loading="lazy" /><figcaption>${viewName(id)}</figcaption></figure>`).join('')}</div></section>` : ''}
    <dialog class="vmp-lightbox" data-zoom-box aria-label="Preview"><div class="vmp-lightbox__inner"><div class="vmp-lightbox__bar"><strong data-zoom-cap></strong><button type="button" class="vmp-lightbox__close" data-zoom-close>× Close</button></div><div class="vmp-lightbox__stage"><img data-zoom-img alt="" /></div></div></dialog>`;
  container.appendChild(root);
  wireModelHeroBanner(root);

  const basket = mountBasketDrawer(root);
  const basketItem = {
    id: a.id,
    slug: a.id,
    name: a.name,
    category: '3D Props & Models',
    priceLabel: isFree ? 'Free' : `£${price}`,
    priceNum: isFree ? 0 : Number(price),
    image: img(a.id, true, a.live),
    actionHref: isFree ? (a.download ?? a.model) : (buy || `/shop/${encodeURIComponent(a.id)}`),
    actionLabel: isFree ? 'Download GLB' : `Buy · £${price}`,
    download: isFree ? `${a.id}.glb` : '',
  };
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    addToBasket(basketItem);
    e.currentTarget.textContent = '✓ Added to basket';
  });
  root.querySelector('[data-add-basket-buy]')?.addEventListener('click', () => {
    addToBasket(basketItem);
    basket.open();
  });

  const stage = root.querySelector('[data-viewer]');
  const statusEl = root.querySelector('[data-viewer-status]');
  if (statusEl) statusEl.textContent = 'Click "View in 3D" to inspect & orbit';
  const badge = root.querySelector('[data-badge]');
  let apiRef = null;
  const stop = mountViewer(stage, img(a.id, true, a.live), a.model, (api) => {
    apiRef = api;
    badge.disabled = false;
    badge.textContent = api.spinning ? 'Turntable' : 'Paused';
    if (statusEl) statusEl.textContent = 'Drag to rotate';
  }, { distance: 6.2, lift: 0.05, version: a.live || VAULT_ASSET_VERSION, launchLabel: 'View in 3D', alt: a.name, eagerPoster: true });

  badge?.addEventListener('click', () => {
    if (!apiRef) { stop.start(); return; }
    apiRef.setSpinning(!apiRef.spinning);
    badge.textContent = apiRef.spinning ? 'Turntable' : 'Paused';
  });
  for (const [sel, prop, setter] of [
    ['[data-toggle-wire]', 'wireframe', 'setWireframe'],
    ['[data-toggle-grid]', 'grid', 'setGrid'],
  ]) {
    const b = root.querySelector(sel);
    b?.addEventListener('click', async () => {
      const api = apiRef || await stop.start();
      if (!api) return;
      api[setter](!api[prop]);
      b.setAttribute('aria-pressed', String(api[prop]));
      b.classList.toggle('is-on', api[prop]);
    });
  }
  const box = root.querySelector('[data-zoom-box]');
  root.querySelectorAll('[data-zoom]').forEach((f) => {
    const cap = f.querySelector('figcaption')?.textContent;
    const open = () => { box.querySelector('[data-zoom-img]').src = f.dataset.zoom; box.querySelector('[data-zoom-cap]').textContent = cap ? `${a.name} - ${cap}` : a.name; box.showModal(); };
    f.addEventListener('click', open);
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  root.querySelector('[data-zoom-close]')?.addEventListener('click', () => box.close());
  box?.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  return () => { stop?.(); basket.destroy(); };
}

export function render(container, params = {}) {
  const a = params.asset ?? find(params.id); // asset: a model from the Assets pages, not a Shop listing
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
  const s = a.specs ?? {};
  const tris = Number(s.triangles) || 0;
  const price = PACK_PRICE;
  const buy = buyLink(a); // the Stripe link with this model's id, once its pack is stored
  const clipCount = a.clips?.length ?? 0;
  const isFree = (a.price ?? 2.5) === 0;
  const views = (a.views ?? []).filter((id) => ASSETS.some((x) => x.id === id) || VIEW_FILES.has(id));
  const viewLabels = {
    [`${a.id}-front`]: 'Front (0°)',
    [`${a.id}-side`]: 'Side (90°)',
    [`${a.id}-back`]: 'Back (180°)',
    [`${a.id}-three-quarter`]: 'Three-Quarter (45°)',
  };
  const art = Array.isArray(a.art) ? a.art : [];
  const teeHref = art.length ? `/merch-studio?${new URLSearchParams({ art: art[0].src, name: String(a.name).slice(0, 40) })}` : '';
  const pkg = a.downloadPackage ?? [
    { category: 'Model files', folder: '01_3D_Models/ & 02_Animations/', items: ['Character_Ready.glb (all clips)', 'Character_Rigged.glb & .fbx', 'Character_Static.glb', `${clipCount || 10} individual clip GLB/FBX files`] },
    { category: 'Texture maps', folder: '03_Textures/', items: ['BaseColour.png (1024×1024)', 'Normal.png (1024×1024)', 'Metallic.png (1024×1024)', 'Roughness.png (1024×1024)'] },
    { category: 'Documentation & guides', folder: '05_Documentation/', items: ['Import_Instructions.md (Unity, Unreal, Godot, Blender)', 'Model_Specifications.md & Specifications.json', 'Animation_List.md & Licence.txt'] },
    { category: 'README & renders', folder: '04_Product_Artwork/', items: ['README.pdf (manual & QC report)', 'README.txt (plain-text manifest)', 'Promotional renders & turnaround views'] },
  ];
  const tags = Array.isArray(a.tags) ? a.tags : [];

  const heroSrc = img(a.id, false, a.live);
  document.title = `${a.name} — ${isFree ? 'free rigged 3D character' : `rigged 3D character (£${price})`} · Asset Bench`;

  root.innerHTML = `
    <nav class="container vsm-crumbs" aria-label="Breadcrumb">
      <a href="/shop">← Shop</a> › <a href="/shop?tab=characters">3D Characters</a> › <span>${esc(a.name)}</span>
    </nav>

    ${modelHeroBannerHtml(heroSrc, a.name, `data-lightbox-src="${esc(heroSrc)}" data-lightbox-title="${esc(a.name)}"`)}

    <section class="container vsm">
      <div class="vsm__view">
        <div class="vmp-viewer" data-viewer data-mode="loading">
          <button type="button" class="vmp-viewer__badge" data-badge disabled>Turntable</button>
          <div class="vmp-viewer__tools">
            <button type="button" class="vmp-viewer__tool" data-toggle-wire aria-pressed="false" title="Toggle 3D wireframe topology overlay">Wireframe</button>
            <button type="button" class="vmp-viewer__tool" data-toggle-grid aria-pressed="false" title="Toggle scale grid">Grid</button>
            <span class="vmp-viewer__flag" aria-hidden="true">Live 3D</span>
          </div>
          <div class="vmp-viewer__status" data-viewer-status>Click "View in 3D" or any animation below</div>
        </div>
        <p class="vmp-caption">Drag to orbit the live 3D character, toggle Wireframe or Grid, or pick an animation clip below.</p>
        ${clipCount ? `
          <div class="vsm-clips" aria-label="Included animation clips">
            <div class="vsm-clips__head">
              <strong>Animations (${clipCount})</strong>
              <span>Click any clip to play live in 3D</span>
            </div>
            <div class="vsm-clips__list">
              ${(a.clips ?? []).map((c) => `<button type="button" class="vsm-clip" data-clip="${esc(c)}"><span aria-hidden="true">▶</span> ${esc(c)}</button>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>

      <aside class="vsm__info">
        <div class="shp-tag-row">
          <p class="vsm__eyebrow" style="margin:0">${esc(p?.name ?? '3D Characters')} · ${clipCount ? `Rigged &amp; Animated (${clipCount} clips)` : 'Rigged'}</p>
          <span class="shp-ai-badge">AI generated</span>
        </div>
        <h1 class="vsm__title">${esc(a.name)}</h1>
        <div class="vsm__price${isFree ? ' is-free' : ''}">${isFree ? 'Free' : `£${price} <small>one-off · commercial use</small>`}</div>
        <p class="vsm__tagline">${esc(a.tagline ?? a.description ?? '')}</p>
        <dl class="vsm__specs">
          <div><dt>Triangles</dt><dd>${tris ? tris.toLocaleString('en-GB') : '—'}</dd></div>
          <div><dt>Rig</dt><dd>${esc(s.rigDetails ?? (s.bones ? `${s.bones} bones · humanoid` : 'Humanoid rig'))}</dd></div>
          <div><dt>Animations</dt><dd>${clipCount ? `${clipCount} game-ready clips` : 'Rigged (bring your own clips)'}</dd></div>
          <div><dt>Textures</dt><dd>${esc(s.textures ?? '1024 px PBR (4 maps)')}</dd></div>
          <div><dt>Formats</dt><dd>${esc(s.formats ?? 'GLB (all clips) · FBX · PNG')}</dd></div>
          <div><dt>Engines</dt><dd>${esc(s.compatibility ?? 'Unity, Unreal 5, Godot 4, Blender, Three.js')}</dd></div>
          <div><dt>Licence</dt><dd>${esc(s.licenceTerms ?? 'Commercial use, royalty-free')}</dd></div>
          <div><dt>Content</dt><dd>AI generated content · studio cleaned</dd></div>
        </dl>
        <div class="vsm__actions">
          ${isFree
            ? `<a class="vmp-paladin-cta vsm__cta" href="${esc(a.model ?? `/vault/models/${a.id}.glb`)}" download="${esc(a.id)}.glb">⬇ Download Free GLB</a>`
            : buy
              ? `<a class="vmp-paladin-cta vsm__cta" href="${esc(buy)}" rel="noopener">£${price} — Buy the full pack</a>`
              : `<button type="button" class="vmp-paladin-cta vsm__cta" data-add-basket-buy>🛒 Add to basket · £${price}</button>`}
          ${(isFree || buy) ? `<button type="button" class="vsm__basket-btn" data-add-basket>Add to basket</button>` : ''}
        </div>
        <p class="vsm__small">
          ${isFree
            ? 'Free game-ready GLB with all animations included.'
            : buy
              ? 'One-off payment via Stripe — the complete ZIP downloads straight after checkout.'
              : 'One-off payment via Stripe basket checkout — instant ZIP download after payment.'}
          Need an FBX or extra motions? Try <a href="/convert-files">3D Model Converter</a> or <a href="/fbx-retarget-animation">FBX Retarget Animation</a>.
        </p>
      </aside>
    </section>

    ${views.length ? `
      <section class="container vsm-views">
        <h2>Turnaround</h2>
        <div class="vsm-views__grid">
          ${views.map((id) => `
            <figure class="vsm-views__item" data-lightbox-src="${img(id)}" data-lightbox-title="${esc(`${a.name} — ${viewLabels[id] || 'Product view'}`)}" role="button" tabindex="0">
              <img src="${img(id, true)}" alt="${esc(a.name)} — ${esc(viewLabels[id] || 'turnaround')}" loading="lazy" />
              <figcaption>${esc(viewLabels[id] || id)}</figcaption>
            </figure>
          `).join('')}
        </div>
      </section>
    ` : ''}

    ${art.length ? `
      <section class="container vsm-views">
        <div class="vsm-views__head">
          <h2>Character Art</h2>
          <a class="vsm__small-link" href="${esc(teeHref)}">👕 Put it on a tee →</a>
        </div>
        <div class="vsm-views__grid">
          ${art.map((x) => `
            <figure class="vsm-views__item" data-lightbox-src="${esc(x.src)}" data-lightbox-title="${esc(`${a.name} — ${x.label || 'Character art'}`)}" role="button" tabindex="0">
              <img src="${esc(x.src)}" alt="${esc(a.name)} — ${esc(x.label || 'Character art')}" loading="lazy" />
              <figcaption>${esc(x.label || 'Character art')}</figcaption>
            </figure>
          `).join('')}
        </div>
      </section>
    ` : ''}

    <section class="container vsm-views" id="vmp-download">
      <h2>What's in the Download</h2>
      <div class="vsm-dl-grid">
        ${pkg.map((g) => `
          <div class="vsm-dl-card">
            <h3>${esc(g.category)}</h3>
            <code>${esc(g.folder)}</code>
            <ul>
              ${g.items.map((item) => `<li><span aria-hidden="true">✓</span> ${esc(item)}</li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>
    </section>

    ${tags.length ? `
      <section class="container vsm-views" id="vmp-tags">
        <h2>Tags</h2>
        <div class="vsm-tags">
          ${tags.map((t) => `<button type="button" class="vsm-tag" data-copy-tag="${esc(t)}" title="Click to copy #${esc(t)}">#${esc(t)}</button>`).join('')}
        </div>
      </section>
    ` : ''}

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
  wireModelHeroBanner(root);

  const basket = mountBasketDrawer(root);
  const basketItem = {
    id: a.id,
    slug: a.id,
    name: a.name,
    category: '3D Characters',
    priceLabel: isFree ? 'Free' : `£${price}`,
    priceNum: isFree ? 0 : Number(price),
    image: img(a.id, true, a.live),
    actionHref: isFree ? (a.model ?? `/vault/models/${a.id}.glb`) : (buy || `/shop/${encodeURIComponent(a.id)}`),
    actionLabel: isFree ? 'Download GLB' : `Buy · £${price}`,
    download: isFree ? `${a.id}.glb` : '',
  };
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    addToBasket(basketItem);
    e.currentTarget.textContent = '✓ Added to basket';
  });
  root.querySelector('[data-add-basket-buy]')?.addEventListener('click', () => {
    addToBasket(basketItem);
    basket.open();
  });

  const stage = root.querySelector('[data-viewer]');
  const statusEl = root.querySelector('[data-viewer-status]');
  const wireBtn = root.querySelector('[data-toggle-wire]');
  const gridBtn = root.querySelector('[data-toggle-grid]');

  // The turntable badge enables once 3D boots (matching renderStatic so only one "View in 3D" button appears initially).
  const badge = root.querySelector('[data-badge]');
  if (statusEl) statusEl.innerHTML = 'Click <strong>View in 3D</strong> or any animation clip below to load the interactive model';

  let viewer = null;
  const setBadge = () => {
    if (!viewer) {
      badge.textContent = 'Turntable';
      badge.disabled = true;
      badge.classList.remove('is-paused');
      return;
    }
    badge.disabled = false;
    badge.textContent = viewer.spinning ? 'Turntable · spinning' : 'Turntable · paused';
    badge.classList.toggle('is-paused', !viewer.spinning);
  };
  const updateStatus = () => {
    if (!viewer || !statusEl) return;
    const extras = [viewer.wireframe && 'Wireframe ON', viewer.grid && '1.8m Grid ON'].filter(Boolean).join(' · ');
    statusEl.innerHTML = `Playing: <strong>${esc(viewer.activeClip || 'Idle')}</strong>${extras ? ` · <span>${esc(extras)}</span>` : ' · Drag to rotate'}`;
  };

  const stopViewer = mountViewer(stage, img(a.id, true, a.live), a.model, (api) => {
    viewer = api;
    setBadge();
    root.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('is-playing', x.dataset.clip === (viewer.activeClip || 'Idle')));
    updateStatus();
  }, {
    version: a.live || VAULT_ASSET_VERSION,
    launchLabel: 'View in 3D',
    alt: a.name,
    onDispose: () => {
      viewer = null;
      setBadge();
      if (statusEl) statusEl.innerHTML = 'Click <strong>View in 3D</strong> or any animation clip below to load the interactive model';
    },
  });

  badge.addEventListener('click', async () => {
    if (!viewer) {
      await stopViewer.start();
      return;
    }
    viewer.spinning = !viewer.spinning;
    viewer.setSpinning(viewer.spinning);
    setBadge();
  });

  wireBtn?.addEventListener('click', async () => {
    const api = viewer || await stopViewer.start();
    if (!api) return;
    api.setWireframe(!api.wireframe);
    wireBtn.classList.toggle('is-active', api.wireframe);
    wireBtn.setAttribute('aria-pressed', String(api.wireframe));
    updateStatus();
  });

  gridBtn?.addEventListener('click', async () => {
    const api = viewer || await stopViewer.start();
    if (!api) return;
    api.setGrid(!api.grid);
    gridBtn.classList.toggle('is-active', api.grid);
    gridBtn.setAttribute('aria-pressed', String(api.grid));
    updateStatus();
  });

  // Any clip chip or action thumbnail boots 3D on demand if needed, plays that clip, and scrolls it into view.
  root.querySelectorAll('[data-clip]').forEach((b) => b.addEventListener('click', async () => {
    const name = b.dataset.clip;
    if (b.hasAttribute('data-view')) stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const api = viewer || await stopViewer.start(name);
    if (api && api.play(name)) {
      root.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('is-playing', x.dataset.clip === name));
      updateStatus();
    }
  }));

  // Media Gallery "Try in 3D" & stage strip quick actions
  root.querySelectorAll('[data-viewer-action]').forEach((btn) => btn.addEventListener('click', async () => {
    const act = btn.dataset.viewerAction;
    stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const clipInit = act?.startsWith('clip:') ? act.slice(5) : null;
    const api = viewer || await stopViewer.start(clipInit);
    if (!api) return;
    if (act === 'turntable') {
      api.spinning = true;
      api.setSpinning(true);
      setBadge();
    } else if (act === 'wireframe') {
      api.setWireframe(!api.wireframe);
      wireBtn?.classList.toggle('is-active', api.wireframe);
      wireBtn?.setAttribute('aria-pressed', String(api.wireframe));
    } else if (act === 'grid') {
      api.setGrid(!api.grid);
      gridBtn?.classList.toggle('is-active', api.grid);
      gridBtn?.setAttribute('aria-pressed', String(api.grid));
    } else if (clipInit && api.play(clipInit)) {
      root.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('is-playing', x.dataset.clip === clipInit));
    }
    updateStatus();
  }));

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

  return () => { stopViewer?.(); basket.destroy(); }; // router cleanup: stops the render loop on navigation
}
