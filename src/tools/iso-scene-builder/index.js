import JSZip from 'jszip';
import { deleteObject, listObjects, loadScene, putObject, saveScene } from './bank.js';
import {
  ANIM_PRESETS, DEFAULT_VIEW, LAYER_MAX, LAYER_MIN, SCALE_MAX, SCALE_MIN, TILE_SIZES, TILT_MAX, TILT_MIN, VIEW_PRESETS, ZOOM_MAX, ZOOM_MIN,
  anchorFromAlpha, clamp, drawOrder, evalItemMotion, gridFromWorld, itemRect, layoutJson,
  makeCamera, normaliseView, pixelAt, sceneBounds, screenStep, snapWorld, stepOnGrid, viewItem, worldFromGrid,
} from './scene.js';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import isoSceneCssUrl from './iso-scene.css?url';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';
import { fetchSample2DImageFile } from '../../shared/config/sampleImage.js';
import { formatMapAngle, measureImageAngle } from '../../shared/image/mapAngle.js';
import '../../shared/components/mapAnglePill.css';
import { getToolHost } from '../../shared/platform/toolHost.js';

const DRAG_TYPE = 'application/x-isb-object';
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_SIDE = 4096;
const MAX_OBJECTS = 500;
const MAX_EXPORT_SIDE = 8192;
const HISTORY_LIMIT = 100;
const ALPHA_HIT = 16;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

/**
 * Iso Scene Builder — a bank of the user's isometric PNGs that they drag onto
 * a 2:1 grid, move, snap, flip, scale and layer, then export as one PNG plus
 * a layout JSON. The maths lives in scene.js, the storage in bank.js.
 */
export function mount(container) {
  const host = getToolHost('iso-scene-builder');
  const isDesktop = host.isDesktop;
  const stylesheets = [studioWorkbenchCssUrl, isoSceneCssUrl].map(injectStylesheet);

  const page = document.createElement('div');
  page.className = 'isb-page ab-wb';
  page.id = 'isb-workbench';
  page.innerHTML = `
  ${wbHeader({
    title: isDesktop ? 'ISOMETRIC WORLD ANIMATOR · WINDOWS EDITION' : 'ISO SCENE BUILDER',
    subtitle: isDesktop
      ? 'LOCAL OFFLINE DESKTOP ENGINE · 2:1 DIMETRIC GRID · WORLD MOTION · NATIVE PROJECTS'
      : 'ASSETBENCH.CO.UK · 2:1 DIMETRIC GRID · AUTO DEPTH · LAYERS · PNG / ZIP',
    actionId: 'isb-header-export',
    actionLabel: isDesktop ? 'Save PNG As…' : 'Download PNG',
    statusId: 'isb-header-status',
    statusText: isDesktop ? '● Local Windows library' : '● Saved on this device',
    disabled: true,
  })}

  ${wbPipeline(
    [
      { num: 1, label: 'Object Bank', active: true, attrs: 'data-isb-step="bank"', countAttr: 'data-isb-bank-count' },
      { num: 2, label: 'Place & Snap', attrs: 'data-isb-step="place"' },
      { num: 3, label: 'Depth & Layers', attrs: 'data-isb-step="depth"' },
      { num: 4, label: 'Export Scene', attrs: 'data-isb-step="export"' },
    ],
    'Isometric Map Builder workflow'
  )}

  <div class="ab-wb__body isb-workspace">
    <!-- ======================== LEFT RAIL: OBJECT BANK ======================== -->
    <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll isb-panel isb-bank" aria-label="Object bank">
      <div class="ab-wb__card ab-wb__card--amber">
        <div class="ab-wb__card-head">
          <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.image)} Object Bank</span>
          <span class="ab-wb__val-badge" data-count>0</span>
        </div>
        <div class="isb-bank-add">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg" data-add>
            ${wbIcon(WB_ICONS.upload)} Add PNGs / WebP
          </button>
          ${isDesktop ? `<button type="button" class="ab-wb__btn ab-wb__btn--block" style="margin-top:6px" data-add-folder>📂 Import Folder (Batch)</button>` : ''}
          <input type="file" accept="image/png,image/webp" multiple hidden data-file>
        </div>
        <input class="isb-search" type="search" placeholder="Search objects…" aria-label="Search objects" data-search>
      </div>

      <div class="ab-wb__card isb-bank-card">
        <div class="isb-bank-list ab-wb__scroll" data-bank></div>
        <p class="ab-wb__note isb-tip">Drag an object onto the grid, or click it to drop in the middle. Transparent PNG or WebP, up to ${MAX_SIDE} px.</p>
      </div>
    </aside>

    <!-- ======================== CENTER STAGE: 2:1 ISO CANVAS ======================== -->
    <main class="ab-wb__stage isb-panel isb-stage-panel">
      <div class="ab-wb__vbar isb-view-tools" role="toolbar" aria-label="Viewport controls">
        <button type="button" class="ab-wb__vbtn" data-zoom-out aria-label="Zoom out">−</button>
        <output class="ab-wb__val-badge" data-zoom>100%</output>
        <button type="button" class="ab-wb__vbtn" data-zoom-in aria-label="Zoom in">+</button>
        <button type="button" class="ab-wb__vbtn" data-fit>Fit</button>
        <span class="ab-wb__vsep"></span>
        <button type="button" class="ab-wb__vbtn" data-turn="-90" aria-label="Rotate view 90° anticlockwise" title="Rotate view 90° anticlockwise (Q)">⟲</button>
        <output class="ab-wb__val-badge" data-view-badge title="View rotation and tilt">0° / 30°</output>
        <button type="button" class="ab-wb__vbtn" data-turn="90" aria-label="Rotate view 90° clockwise" title="Rotate view 90° clockwise (E)">⟳</button>
        <span class="ab-wb__vsep"></span>
        <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald" id="isb-vbar-grid" aria-pressed="true" title="Toggle isometric grid">
          ${wbIcon(WB_ICONS.grid)} Grid
        </button>
        <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald" id="isb-vbar-depth" aria-pressed="true" title="Toggle auto depth sorting">
          ${wbIcon(WB_ICONS.layers)} Auto Depth
        </button>
        <button type="button" class="ab-wb__vbtn" id="isb-vbar-play" aria-pressed="false" title="Play or pause world object animations">
          ▶ Animate
        </button>
        <span class="ab-wb__vsep"></span>
        <button type="button" class="ab-wb__vbtn" id="isb-vbar-open-proj" title="Open local .isoworld.json project (Ctrl+O)">Open</button>
        <button type="button" class="ab-wb__vbtn" id="isb-vbar-save-proj" title="Save local .isoworld.json project (Ctrl+S)">Save</button>
        <span class="ab-wb__vsep"></span>
        <button type="button" class="ab-wb__vbtn" id="isb-vbar-undo" disabled title="Undo (Ctrl+Z)">${wbIcon(WB_ICONS.reset)} Undo</button>
        <button type="button" class="ab-wb__vbtn" id="isb-vbar-redo" disabled title="Redo (Ctrl+Y)">Redo</button>
      </div>

      <div class="isb-stage" data-stage tabindex="0" aria-label="Isometric scene. Drag objects to move them.">
        <canvas data-canvas></canvas>
        <button type="button" class="ab-angle-pill isb-angle-pill" data-angle-pill></button>
        <div class="isb-empty" data-empty>
          <span>◇</span>
          <p>Add isometric PNGs to your bank, then drag them onto the 2:1 grid.</p>
        </div>
      </div>

      <div class="ab-wb__vfoot">
        <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
        <span class="ab-wb__val-badge" data-scene-info>0 objects</span>
        <span class="ab-wb__vfoot-hint isb-status" role="status" aria-live="polite">Loading your object bank…</span>
      </div>
    </main>

    <!-- ======================== RIGHT INSPECTOR: OBJECT, GRID, EXPORT ======================== -->
    <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll isb-panel isb-side">
      <section class="ab-wb__card ab-wb__card--amber isb-section" data-inspector hidden>
        <div class="ab-wb__card-head">
          <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Selected Object</span>
          <span class="ab-wb__val-badge isb-selected-name" data-sel-name></span>
        </div>

        <label class="isb-slider-field">
          <div class="ab-wb__slider-head">
            <span>Scale</span>
            <output class="ab-wb__val-badge" data-scale-value>100%</output>
          </div>
          <input type="range" min="${SCALE_MIN * 100}" max="400" step="1" value="100" data-scale>
        </label>

        <div class="isb-row">
          <button type="button" class="ab-wb__btn" data-flip>Flip ⇋</button>
          <button type="button" class="ab-wb__btn" data-dup>Duplicate</button>
          <button type="button" class="ab-wb__btn isb-danger" data-delete>Remove</button>
        </div>

        <div class="isb-row isb-layer">
          <span>Layer</span>
          <button type="button" class="ab-wb__btn" data-layer-down aria-label="Layer down">▼</button>
          <output class="ab-wb__val-badge" data-layer>0</output>
          <button type="button" class="ab-wb__btn" data-layer-up aria-label="Layer up">▲</button>
        </div>

        <div class="ab-wb__btn-row" data-order-row hidden>
          <button type="button" class="ab-wb__btn" data-back>Send back</button>
          <button type="button" class="ab-wb__btn" data-front>Bring forward</button>
        </div>

        <label class="isb-field" style="margin-top:8px">
          <span>World Motion</span>
          <select data-anim>
            <option value="none">Static (None)</option>
            <option value="float">Float (Hover)</option>
            <option value="bob">Bob (Bounce)</option>
            <option value="sway">Sway (Wind)</option>
            <option value="pulse">Pulse (Glow/Scale)</option>
          </select>
        </label>

        <label class="isb-slider-field" data-anim-speed-row hidden>
          <div class="ab-wb__slider-head">
            <span>Motion Speed</span>
            <output class="ab-wb__val-badge" data-anim-speed-val>1.0×</output>
          </div>
          <input type="range" min="0.2" max="3" step="0.1" value="1" data-anim-speed>
        </label>

        <details class="isb-anchor">
          <summary>Ground point (every copy)</summary>
          <div class="isb-anchor-body">
            <label class="isb-slider-field">
              <div class="ab-wb__slider-head">
                <span>Across</span>
                <output class="ab-wb__val-badge" data-ax-value></output>
              </div>
              <input type="range" min="0" max="100" step="0.5" data-ax>
            </label>
            <label class="isb-slider-field">
              <div class="ab-wb__slider-head">
                <span>Down</span>
                <output class="ab-wb__val-badge" data-ay-value></output>
              </div>
              <input type="range" min="0" max="100" step="0.5" data-ay>
            </label>
            <button type="button" class="ab-wb__btn ab-wb__btn--block" data-anchor-auto>Detect from pixels</button>
            <p class="ab-wb__note">The point that sits on the tile and decides what is in front (the amber dot on the scene).</p>
          </div>
        </details>
      </section>

      <section class="ab-wb__card isb-section" data-view-card>
        <div class="ab-wb__card-head">
          <span class="ab-wb__card-title">${wbIcon(WB_ICONS.reset)} View Angle</span>
          <button type="button" class="ab-wb__btn isb-view-reset" data-view-reset>Reset</button>
        </div>
        <div class="isb-view-presets" role="group" aria-label="View tilt presets">
          ${VIEW_PRESETS.map((p) => `<button type="button" class="ab-wb__btn" data-tilt-preset="${p.tilt}" aria-pressed="false">${p.label}</button>`).join('')}
        </div>
        <label class="isb-slider-field">
          <div class="ab-wb__slider-head"><span>Rotate</span><output class="ab-wb__val-badge" data-yaw-value>0°</output></div>
          <input type="range" min="0" max="359" step="1" value="0" data-yaw>
        </label>
        <label class="isb-slider-field">
          <div class="ab-wb__slider-head"><span>Tilt</span><output class="ab-wb__val-badge" data-tilt-value>30°</output></div>
          <input type="range" min="${TILT_MIN}" max="${TILT_MAX}" step="0.1" value="30" data-tilt>
        </label>
        <label class="isb-check"><input type="checkbox" data-mirror><span>Mirror objects on side views</span></label>
        <p class="ab-wb__note">Right-drag the scene to turn it, or press Q and E for quarter turns. Objects are flat images, so they stay upright and keep the side they were drawn from.</p>
      </section>

      <section class="ab-wb__card isb-section">
        <div class="ab-wb__card-head">
          <span class="ab-wb__card-title">${wbIcon(WB_ICONS.grid)} Grid &amp; Depth</span>
        </div>

        <label class="isb-field">
          <span>Tile width</span>
          <select data-tile>${TILE_SIZES.map((t) => `<option value="${t}">${t} × ${t / 2} px</option>`).join('')}</select>
        </label>

        <label class="isb-field">
          <span>Snap mode</span>
          <select data-snap>
            <option value="centre">Tile centres</option>
            <option value="corner">Tile corners</option>
            <option value="half">Half tiles</option>
            <option value="off">Off</option>
          </select>
        </label>

        <label class="isb-check"><input type="checkbox" data-grid><span>Show isometric grid</span></label>
        <label class="isb-check"><input type="checkbox" data-depth><span>Auto depth (lower draws in front)</span></label>

        <label class="isb-field">
          <span>Background</span>
          <select data-bg>
            <option value="transparent">Transparent</option>
            <option value="colour">Solid colour</option>
          </select>
        </label>

        <label class="isb-field" data-bg-colour-field hidden>
          <span>Backdrop colour</span>
          <input type="color" data-bg-colour>
        </label>
      </section>

      <section class="ab-wb__card ab-wb__card--emerald isb-section">
        <div class="ab-wb__card-head">
          <span class="ab-wb__card-title">${wbIcon(WB_ICONS.download)} Scene Export</span>
        </div>

        <label class="isb-field">
          <span>PNG scale</span>
          <select data-export-scale>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="0.5">0.5×</option>
          </select>
        </label>

        <label class="isb-check"><input type="checkbox" data-export-grid><span>Include grid lines</span></label>

        <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" data-export-png>
          ${wbIcon(WB_ICONS.download)} Download PNG
        </button>

        <div class="ab-wb__btn-row">
          <button type="button" class="ab-wb__btn" data-export-json>Layout JSON</button>
          <button type="button" class="ab-wb__btn" data-export-zip>Scene ZIP</button>
        </div>

        <button type="button" class="ab-wb__btn ab-wb__btn--block" style="margin-top:6px" data-export-frames>
          🎞 Export Animation Frames (ZIP)
        </button>

        <p class="ab-wb__note">The ZIP holds the PNG, layout.json and every object used, ready for a game engine.</p>

        <button type="button" class="ab-wb__btn ab-wb__btn--block isb-danger isb-clear" data-clear>Clear scene</button>
      </section>
    </aside>
  </div>

  <!-- ======================== BOTTOM BAR ======================== -->
  <footer class="ab-wb__bottom">
    <div class="ab-wb__bottom-left">
      <span class="ab-wb__bottom-label">Grid &amp; Snap Presets</span>
      <span class="ab-wb__bottom-sub isb-keys">Right-drag or Q / E turn view · Alt-drag copy · F flip · [ ] layer · Ctrl+Z undo</span>
    </div>

    <div class="ab-wb__strip ab-wb__scroll" aria-label="Quick tile and snap presets">
      ${TILE_SIZES.map(
        (t) => `<button type="button" class="ab-wb__strip-card" data-isb-tile="${t}">
          <span class="ab-wb__strip-title">${t} × ${t / 2} px</span>
          <span class="ab-wb__strip-meta">Tile size</span>
        </button>`
      ).join('')}
      <button type="button" class="ab-wb__strip-card" data-isb-snap="centre">
        <span class="ab-wb__strip-title">Snap: Centre</span>
        <span class="ab-wb__strip-meta">Tile centre</span>
      </button>
      <button type="button" class="ab-wb__strip-card" data-isb-snap="corner">
        <span class="ab-wb__strip-title">Snap: Corner</span>
        <span class="ab-wb__strip-meta">Grid vertex</span>
      </button>
      <button type="button" class="ab-wb__strip-card" data-isb-snap="half">
        <span class="ab-wb__strip-title">Snap: Half</span>
        <span class="ab-wb__strip-meta">Sub-tile</span>
      </button>
      <button type="button" class="ab-wb__strip-card" data-isb-snap="off">
        <span class="ab-wb__strip-title">Free Move</span>
        <span class="ab-wb__strip-meta">Snap off</span>
      </button>
    </div>

    <div class="ab-wb__bottom-right">
      <div class="ab-wb__ready-stack">
        <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="isb-bottom-export" disabled>
          ${wbIcon(WB_ICONS.download)} Download PNG
        </button>
        <span class="ab-wb__ready-tag" id="isb-bottom-ready">Add objects to begin</span>
      </div>
    </div>
  </footer>`;
  container.replaceChildren(page);

  const q = (s) => page.querySelector(s);
  const canvas = q('[data-canvas]');
  const stage = q('[data-stage]');
  const ctx = canvas.getContext('2d');

  /** id → { ...record, bitmap, alpha, url } */
  const objects = new Map();
  let scene = { tile: 64, snap: 'centre', showGrid: true, autoDepth: true, background: 'transparent', bgColour: '#0b0e15', view: { ...DEFAULT_VIEW }, items: [] };
  let camera = makeCamera(scene.view);
  const view = { zoom: 1, panX: 0, panY: 0 };
  let selected = null;
  let hoverTile = null;
  let drag = null;
  let spaceDown = false;
  let dead = false;
  let loaded = false;
  let frame = 0;
  let saveTimer = 0;
  let clearArmed = 0;
  let animating = false;
  let animTime = 0;
  let animLastTs = 0;
  let animRaf = 0;
  let currentProjectPath = null;
  const undo = [];
  const redo = [];

  const notice = (text, error = false) => {
    const el = q('.isb-status');
    el.textContent = text;
    el.classList.toggle('is-error', error);
  };
  const selectedItem = () => scene.items.find((i) => i.uid === selected) ?? null;

  function syncWorkbenchChrome() {
    const count = scene.items.length;
    const hasItems = count > 0;
    const headerExport = q('#isb-header-export');
    const bottomExport = q('#isb-bottom-export');
    const bottomReady = q('#isb-bottom-ready');
    const undoBtn = q('#isb-vbar-undo');
    const redoBtn = q('#isb-vbar-redo');
    const vbarGrid = q('#isb-vbar-grid');
    const vbarDepth = q('#isb-vbar-depth');

    if (headerExport) headerExport.disabled = !hasItems;
    if (bottomExport) bottomExport.disabled = !hasItems;
    if (undoBtn) undoBtn.disabled = undo.length === 0;
    if (redoBtn) redoBtn.disabled = redo.length === 0;
    if (vbarGrid) vbarGrid.setAttribute('aria-pressed', String(scene.showGrid));
    if (vbarDepth) vbarDepth.setAttribute('aria-pressed', String(scene.autoDepth));

    if (bottomReady) {
      bottomReady.textContent = hasItems
        ? `✓ ${count} object${count === 1 ? '' : 's'} ready`
        : objects.size
          ? 'Drag an object onto the grid'
          : 'Add objects to begin';
    }

    const activeStep = selected ? 'depth' : hasItems ? 'export' : objects.size ? 'place' : 'bank';
    page.querySelectorAll('[data-isb-step]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.isbStep === activeStep);
    });
    page.querySelectorAll('[data-isb-tile]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.isbTile) === scene.tile);
    });
    page.querySelectorAll('[data-isb-snap]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.isbSnap === scene.snap);
    });
  }

  // ---------- map angle pill ----------
  /** object id → measured angle; worked out once, the first time the object is big enough on the grid to be a map. */
  const measured = new Map();
  /** The biggest placed picture that covers several tiles and has a readable ground angle. */
  function mapOnGrid() {
    const big = scene.items
      .map((item) => ({ item, object: objects.get(item.objectId) }))
      .filter(({ item, object }) => object && Math.min(object.width, object.height) >= 300 && object.width * item.scale >= scene.tile * 5)
      .sort((a, b) => b.object.width * b.item.scale - a.object.width * a.item.scale);
    for (const { object } of big.slice(0, 3)) {
      if (!measured.has(object.id)) measured.set(object.id, measureImageAngle(object.bitmap));
      const angle = measured.get(object.id);
      if (angle.degrees != null) return { name: object.name, ...angle };
    }
    return null;
  }
  const mapView = (map) => normaliseView({ tilt: map.degrees, yaw: map.confidence === 'high' && Math.abs(map.turn - 45) >= 2 ? Math.round(map.turn - 45) : 0 });
  function syncAnglePill() {
    const pill = q('[data-angle-pill]');
    const map = mapOnGrid();
    if (map) {
      const want = mapView(map);
      const matched = Math.abs(scene.view.tilt - want.tilt) < 0.1 && scene.view.yaw === want.yaw;
      pill.textContent = `📐 Map ${formatMapAngle(map)}${matched ? ' ✓' : ''}`;
      pill.title = matched
        ? `The grid matches "${map.name}". Press to go back to the 2:1 grid.`
        : `Camera angle of "${map.name}"${map.confidence === 'high' ? '' : ' (an estimate)'}. Press to match the grid to it.`;
      pill.setAttribute('aria-pressed', String(matched));
    } else {
      pill.textContent = `📐 Grid ${Math.round(scene.view.tilt * 10) / 10}°`;
      pill.title = 'Camera angle of the grid. Press to change it.';
      pill.removeAttribute('aria-pressed');
    }
    pill.setAttribute('aria-label', `${pill.textContent.replace('📐 ', '')}. ${pill.title}`);
  }
  function onAnglePill() {
    const map = mapOnGrid();
    if (!map) {
      q('[data-view-card]').scrollIntoView({ block: 'nearest' });
      q('[data-tilt]').focus();
      return;
    }
    const want = mapView(map);
    const matched = Math.abs(scene.view.tilt - want.tilt) < 0.1 && scene.view.yaw === want.yaw;
    setView(matched ? { yaw: DEFAULT_VIEW.yaw, tilt: DEFAULT_VIEW.tilt } : { yaw: want.yaw, tilt: want.tilt });
    notice(matched ? 'Back to the 2:1 grid (30°).' : `Grid matched to "${map.name}" at ${formatMapAngle(map)}.${map.confidence === 'high' ? '' : ' This one is an estimate: fine-tune it with Tilt.'}`);
  }

  // ---------- view ----------
  let cssW = 0, cssH = 0, dpr = 1;
  const resize = () => {
    const rect = stage.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cssW = Math.max(1, rect.width); cssH = Math.max(1, rect.height);
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
    render();
  };
  // "World" below is the drawn plane; camera.from() turns it into a stored scene position.
  const viewItems = () => scene.items.map((item) => viewItem(item, camera));
  const toScene = (sx, sy) => { const w = toWorld(sx, sy); return camera.from(w.x, w.y); };
  /** Changes the angle, keeping the ground in the middle of the viewport where it is. */
  function setView(patch, save = true) {
    const centre = toScene(cssW / 2, cssH / 2);
    scene.view = normaliseView({ ...scene.view, ...patch });
    camera = makeCamera(scene.view);
    const c = camera.to(centre.x, centre.y);
    view.panX = cssW / 2 - c.x * view.zoom;
    view.panY = cssH / 2 - c.y * view.zoom;
    syncView();
    if (save) changed(); else { syncAnglePill(); render(); }
  }
  function syncView() {
    const { yaw, tilt, mirror } = scene.view;
    const deg = (v) => `${Math.round(v * 10) / 10}°`;
    q('[data-view-badge]').textContent = `${Math.round(yaw) % 360}° / ${Math.round(tilt)}°`;
    q('[data-yaw]').value = String(yaw);
    q('[data-tilt]').value = String(tilt);
    q('[data-yaw-value]').textContent = deg(yaw);
    q('[data-tilt-value]').textContent = deg(tilt);
    q('[data-mirror]').checked = mirror;
    q('[data-view-reset]').disabled = yaw === DEFAULT_VIEW.yaw && tilt === DEFAULT_VIEW.tilt;
    page.querySelectorAll('[data-tilt-preset]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.tiltPreset) - tilt) < 0.05));
    });
  }
  const toWorld = (sx, sy) => ({ x: (sx - view.panX) / view.zoom, y: (sy - view.panY) / view.zoom });
  const eventPoint = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  };
  function zoomAt(sx, sy, factor) {
    const before = toWorld(sx, sy);
    view.zoom = clamp(view.zoom * factor, ZOOM_MIN, ZOOM_MAX);
    view.panX = sx - before.x * view.zoom;
    view.panY = sy - before.y * view.zoom;
    q('[data-zoom]').textContent = `${Math.round(view.zoom * 100)}%`;
    render();
  }
  function fitView() {
    const b = sceneBounds(viewItems(), objects);
    if (!b) {
      view.zoom = 1; view.panX = cssW / 2; view.panY = cssH / 3;
    } else {
      const pad = 48;
      view.zoom = clamp(Math.min((cssW - pad * 2) / Math.max(1, b.w), (cssH - pad * 2) / Math.max(1, b.h)), ZOOM_MIN, 1);
      view.panX = cssW / 2 - (b.x + b.w / 2) * view.zoom;
      view.panY = cssH / 2 - (b.y + b.h / 2) * view.zoom;
    }
    q('[data-zoom]').textContent = `${Math.round(view.zoom * 100)}%`;
    render();
  }

  // ---------- drawing ----------
  function render() {
    if (frame || dead) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawScene(ctx, {
        scale: view.zoom * dpr, offsetX: view.panX * dpr, offsetY: view.panY * dpr,
        width: canvas.width, height: canvas.height,
        grid: scene.showGrid, chrome: true,
      });
      q('[data-empty]').hidden = scene.items.length > 0;
    });
  }

  /** Draws the scene with world → pixel transform (scale, offset). Shared by the view and the PNG export. */
  function drawScene(c, { scale, offsetX, offsetY, width, height, grid, chrome, timeSec = animTime }) {
    if (scene.background === 'colour') {
      c.fillStyle = scene.bgColour;
      c.fillRect(0, 0, width, height);
    }
    c.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    if (grid && scene.tile * scale >= 6) drawGrid(c, scale, offsetX, offsetY, width, height, chrome);
    if (chrome && hoverTile) drawTile(c, hoverTile.x, hoverTile.y, scale, 'rgba(245, 158, 11, 0.24)');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    for (const item of drawOrder(viewItems(), scene.autoDepth)) {
      const object = objects.get(item.objectId);
      if (!object) continue;
      const m = evalItemMotion(item, timeSec);
      const eff = m.scaleMul !== 1 || m.dx || m.dy
        ? { ...item, x: item.x + m.dx, y: item.y + m.dy, scale: item.scale * m.scaleMul }
        : item;
      const r = itemRect(eff, object);
      if (item.flip || m.rot) {
        c.save();
        c.translate(eff.x, eff.y);
        if (m.rot) c.rotate(m.rot);
        if (item.flip) c.scale(-1, 1);
        const rx = item.flip ? -(r.x + r.w - eff.x) : (r.x - eff.x);
        const ry = r.y - eff.y;
        c.drawImage(object.bitmap, rx, ry, r.w, r.h);
        c.restore();
      } else {
        c.drawImage(object.bitmap, r.x, r.y, r.w, r.h);
      }
    }
    const picked = chrome && selectedItem();
    const sel = picked && viewItem(picked, camera);
    const selObject = sel && objects.get(sel.objectId);
    if (selObject) {
      const r = itemRect(sel, selObject);
      c.lineWidth = 1.5 / scale;
      c.setLineDash([6 / scale, 4 / scale]);
      c.strokeStyle = '#fbbf24';
      c.strokeRect(r.x, r.y, r.w, r.h);
      c.setLineDash([]);
      c.fillStyle = '#f59e0b';
      c.strokeStyle = '#0b0e15';
      c.beginPath();
      c.arc(sel.x, sel.y, 4.5 / scale, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  }

  function drawGrid(c, scale, offsetX, offsetY, width, height, chrome) {
    const tile = scene.tile;
    const corners = [[0, 0], [width, 0], [0, height], [width, height]]
      .map(([px, py]) => {
        const p = camera.from((px - offsetX) / scale, (py - offsetY) / scale);
        return gridFromWorld(p.x, p.y, tile);
      });
    const corner = (gx, gy) => { const p = worldFromGrid(gx, gy, tile); return camera.to(p.x, p.y); };
    const gxMin = Math.floor(Math.min(...corners.map((p) => p.gx))) - 1;
    const gxMax = Math.ceil(Math.max(...corners.map((p) => p.gx))) + 1;
    const gyMin = Math.floor(Math.min(...corners.map((p) => p.gy))) - 1;
    const gyMax = Math.ceil(Math.max(...corners.map((p) => p.gy))) + 1;
    if ((gxMax - gxMin) + (gyMax - gyMin) > 4000) return;
    c.lineWidth = 1 / scale;
    c.strokeStyle = chrome ? 'rgba(148, 163, 184, 0.16)' : 'rgba(245, 158, 11, 0.34)';
    c.beginPath();
    for (let gx = gxMin; gx <= gxMax; gx++) {
      const a = corner(gx, gyMin), b = corner(gx, gyMax);
      c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
    }
    for (let gy = gyMin; gy <= gyMax; gy++) {
      const a = corner(gxMin, gy), b = corner(gxMax, gy);
      c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
    }
    c.stroke();
  }

  /** Fills the tile whose centre is the stored position (x, y). */
  function drawTile(c, x, y, scale, fill) {
    const hw = scene.tile / 2, hh = scene.tile / 4;
    c.fillStyle = fill;
    c.beginPath();
    [[x, y - hh], [x + hw, y], [x, y + hh], [x - hw, y]].forEach(([px, py], i) => {
      const p = camera.to(px, py);
      if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y);
    });
    c.closePath();
    c.fill();
  }

  // ---------- scene edits ----------
  const snapshot = () => JSON.stringify(scene.items);
  function pushHistory() {
    undo.push(snapshot());
    if (undo.length > HISTORY_LIMIT) undo.shift();
    redo.length = 0;
  }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snapshot());
    scene.items = JSON.parse(from.pop()).filter((i) => objects.has(i.objectId));
    if (!selectedItem()) selected = null;
    changed();
  }
  function changed() {
    syncInspector();
    q('[data-scene-info]').textContent = `${scene.items.length} object${scene.items.length === 1 ? '' : 's'}`;
    syncWorkbenchChrome();
    syncAnglePill();
    render();
    // Never save before the stored scene has loaded, or it would be overwritten.
    if (!loaded) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveScene(serialisable()).catch((e) => console.error('[IsoScene] save', e)), 400);
  }
  const serialisable = () => ({ ...scene, items: scene.items.map((i) => ({ ...i })) });

  const snapPoint = (x, y) => (scene.snap === 'off' ? { x, y } : snapWorld(x, y, scene.tile, scene.snap));

  function place(objectId, x, y) {
    if (!objects.has(objectId)) return null;
    pushHistory();
    const p = snapPoint(x, y);
    const item = { uid: uid(), objectId, x: p.x, y: p.y, scale: 1, flip: false, layer: 0 };
    scene.items.push(item);
    selected = item.uid;
    changed();
    return item;
  }
  function placeAtCentre(objectId) {
    const c = toScene(cssW / 2, cssH / 2);
    // Each click lands one tile further along so a run of clicks doesn't stack.
    const n = scene.items.filter((i) => i.objectId === objectId).length % 6;
    const p = stepOnGrid(c.x, c.y, scene.tile, n, 0);
    place(objectId, p.x, p.y);
  }
  function editSelected(mutate) {
    const item = selectedItem();
    if (!item) return;
    pushHistory();
    mutate(item);
    changed();
  }
  function duplicateSelected() {
    const item = selectedItem();
    if (!item) return;
    pushHistory();
    const p = stepOnGrid(item.x, item.y, scene.tile, 1, 0);
    const copy = { ...item, uid: uid(), x: p.x, y: p.y };
    scene.items.push(copy);
    selected = copy.uid;
    changed();
  }
  function removeSelected() {
    if (!selectedItem()) return;
    pushHistory();
    scene.items = scene.items.filter((i) => i.uid !== selected);
    selected = null;
    changed();
  }
  function reorderSelected(delta) {
    const index = scene.items.findIndex((i) => i.uid === selected);
    const to = clamp(index + delta, 0, scene.items.length - 1);
    if (index < 0 || to === index) return;
    pushHistory();
    const [item] = scene.items.splice(index, 1);
    scene.items.splice(to, 0, item);
    changed();
  }

  function hitTest(wx, wy) {
    const ordered = drawOrder(viewItems(), scene.autoDepth);
    for (let i = ordered.length - 1; i >= 0; i--) {
      const item = ordered[i], object = objects.get(item.objectId);
      if (!object) continue;
      const px = pixelAt(item, object, wx, wy);
      if (px && object.alpha[px.py * object.width + px.px] > ALPHA_HIT) return scene.items.find((i) => i.uid === item.uid);
    }
    return null;
  }

  // ---------- inspector ----------
  function syncInspector() {
    const item = selectedItem();
    q('[data-inspector]').hidden = !item;
    q('[data-order-row]').hidden = scene.autoDepth;
    if (!item) return;
    const object = objects.get(item.objectId);
    q('[data-sel-name]').textContent = object?.name ?? '';
    q('[data-scale]').value = String(Math.round(item.scale * 100));
    q('[data-scale-value]').textContent = `${Math.round(item.scale * 100)}%`;
    q('[data-layer]').textContent = String(item.layer);
    q('[data-flip]').setAttribute('aria-pressed', String(item.flip));
    const animSel = q('[data-anim]');
    const animMode = ANIM_PRESETS.includes(item.anim) ? item.anim : 'none';
    if (animSel) animSel.value = animMode;
    const speedRow = q('[data-anim-speed-row]');
    if (speedRow) speedRow.hidden = animMode === 'none';
    const spd = Number(item.animSpeed) || 1;
    if (q('[data-anim-speed]')) q('[data-anim-speed]').value = String(spd);
    if (q('[data-anim-speed-val]')) q('[data-anim-speed-val]').textContent = `${spd.toFixed(1)}×`;
    if (object) {
      q('[data-ax]').value = String(object.anchorX * 100);
      q('[data-ay]').value = String(object.anchorY * 100);
      q('[data-ax-value]').textContent = `${(object.anchorX * 100).toFixed(1)}%`;
      q('[data-ay-value]').textContent = `${(object.anchorY * 100).toFixed(1)}%`;
    }
  }
  function syncSettings() {
    q('[data-tile]').value = String(scene.tile);
    q('[data-snap]').value = scene.snap;
    syncView();
    q('[data-grid]').checked = scene.showGrid;
    q('[data-depth]').checked = scene.autoDepth;
    q('[data-bg]').value = scene.background;
    q('[data-bg-colour]').value = scene.bgColour;
    q('[data-bg-colour-field]').hidden = scene.background !== 'colour';
    stage.classList.toggle('has-colour', scene.background === 'colour');
    syncWorkbenchChrome();
  }

  // ---------- bank ----------
  async function hydrate(record) {
    const bitmap = await createImageBitmap(record.blob);
    const alpha = alphaOf(bitmap);
    const entry = { ...record, bitmap, alpha, url: URL.createObjectURL(record.blob) };
    objects.set(record.id, entry);
    return entry;
  }
  function alphaOf(bitmap) {
    const c = document.createElement('canvas');
    c.width = bitmap.width; c.height = bitmap.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bitmap, 0, 0);
    const rgba = g.getImageData(0, 0, c.width, c.height).data;
    const alpha = new Uint8Array(c.width * c.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    return alpha;
  }

  async function importFiles(files) {
    const list = [...files].filter((f) => /^image\/(png|webp)$/.test(f.type) || /\.(png|webp)$/i.test(f.name));
    if (!list.length) { notice('Choose PNG or WebP images with transparent backgrounds.', true); return []; }
    const added = [], skipped = [];
    for (const file of list) {
      if (objects.size >= MAX_OBJECTS) { skipped.push(`${file.name} (bank is full at ${MAX_OBJECTS})`); continue; }
      if (file.size > MAX_FILE_BYTES) { skipped.push(`${file.name} (over 30 MB)`); continue; }
      let bitmap;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        skipped.push(`${file.name} (could not read)`); continue;
      }
      if (bitmap.width > MAX_SIDE || bitmap.height > MAX_SIDE) {
        bitmap.close(); skipped.push(`${file.name} (over ${MAX_SIDE} px)`); continue;
      }
      const alpha = alphaOf(bitmap);
      const record = {
        id: uid(),
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'object',
        blob: file, width: bitmap.width, height: bitmap.height,
        ...anchorFromAlpha(alpha, bitmap.width, bitmap.height),
        added: Date.now(),
      };
      try {
        await putObject(record);
      } catch (error) {
        bitmap.close(); skipped.push(`${file.name} (browser storage refused it)`); console.error('[IsoScene] store', error); continue;
      }
      objects.set(record.id, { ...record, bitmap, alpha, url: URL.createObjectURL(file) });
      added.push(record.id);
    }
    renderBank();
    syncWorkbenchChrome();
    if (dead) return added;
    const parts = [];
    if (added.length) parts.push(`Added ${added.length} object${added.length === 1 ? '' : 's'} to your bank.`);
    if (skipped.length) parts.push(`Skipped: ${skipped.join(', ')}.`);
    notice(parts.join(' '), !added.length);
    return added;
  }

  function renderBank() {
    const term = q('[data-search]').value.trim().toLowerCase();
    const all = [...objects.values()].sort((a, b) => b.added - a.added);
    const shown = term ? all.filter((o) => o.name.toLowerCase().includes(term)) : all;
    q('[data-count]').textContent = `${objects.size} / ${MAX_OBJECTS}`;
    const pipeCount = q('[data-isb-bank-count]');
    if (pipeCount) pipeCount.textContent = String(objects.size);
    q('[data-bank]').innerHTML = shown.length
      ? shown.map((o) => `<div class="isb-obj" draggable="true" data-id="${o.id}" title="${esc(o.name)} · ${o.width}×${o.height}">
          <button type="button" class="isb-obj-place" data-place="${o.id}" aria-label="Place ${esc(o.name)}"><img src="${o.url}" alt="" draggable="false"></button>
          <span>${esc(o.name)}</span>
          <button type="button" class="isb-obj-remove" data-remove="${o.id}" aria-label="Remove ${esc(o.name)} from bank">×</button>
        </div>`).join('')
      : `<p class="isb-bank-empty">${objects.size ? 'No objects match.' : 'Your bank is empty. Add some isometric PNGs.'}</p>`;
  }

  async function removeFromBank(id, button) {
    const used = scene.items.filter((i) => i.objectId === id).length;
    if (used && button.dataset.armed !== '1') {
      button.dataset.armed = '1';
      button.textContent = `In scene ${used}× · remove?`;
      button.classList.add('is-armed');
      setTimeout(() => { if (button.isConnected) { button.dataset.armed = ''; button.textContent = '×'; button.classList.remove('is-armed'); } }, 3000);
      return;
    }
    try {
      await deleteObject(id);
    } catch (error) {
      notice('Could not remove it from browser storage.', true); console.error('[IsoScene] delete', error); return;
    }
    const object = objects.get(id);
    if (used) {
      pushHistory();
      scene.items = scene.items.filter((i) => i.objectId !== id);
      // Undo can't bring back a deleted bank object, so drop it from history too.
      for (const stack of [undo, redo]) {
        for (let i = 0; i < stack.length; i++) stack[i] = JSON.stringify(JSON.parse(stack[i]).filter((it) => it.objectId !== id));
      }
      if (!selectedItem()) selected = null;
    }
    objects.delete(id);
    if (object) { URL.revokeObjectURL(object.url); object.bitmap.close(); }
    renderBank();
    changed();
    notice(`Removed ${object?.name ?? 'object'} from your bank.`);
  }

  // ---------- export ----------
  function exportCanvas() {
    const b = sceneBounds(viewItems(), objects);
    if (!b) { notice('Place some objects first.', true); return null; }
    let k = Number(q('[data-export-scale]').value) || 1;
    const pad = 2;
    const longest = Math.max(b.w, b.h) + pad * 2;
    if (longest * k > MAX_EXPORT_SIDE) k = MAX_EXPORT_SIDE / longest;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil((b.w + pad * 2) * k));
    c.height = Math.max(1, Math.ceil((b.h + pad * 2) * k));
    drawScene(c.getContext('2d'), {
      scale: k, offsetX: (pad - b.x) * k, offsetY: (pad - b.y) * k,
      width: c.width, height: c.height,
      grid: q('[data-export-grid]').checked, chrome: false,
    });
    return { canvas: c, k };
  }
  const toBlob = (c) => new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not encode the PNG.'))), 'image/png'));
  async function save(blob, name, filters = []) {
    return host.saveFile({
      data: blob,
      suggestedName: name,
      mime: blob.type || 'application/octet-stream',
      title: `Save ${name}`,
      filters,
    });
  }
  const layoutBlob = () => new Blob([JSON.stringify(layoutJson(scene, objects), null, 2)], { type: 'application/json' });

  async function exportPng() {
    const out = exportCanvas();
    if (!out) return;
    const res = await save(await toBlob(out.canvas), 'iso-scene.png', [{ name: 'PNG Image', extensions: ['png'] }]);
    if (res?.canceled) return;
    notice(`Exported a ${out.canvas.width} × ${out.canvas.height} PNG${res?.path ? ` to ${res.path}` : ''}${out.k < Number(q('[data-export-scale]').value) ? ` (scaled down to fit ${MAX_EXPORT_SIDE} px)` : ''}.`);
  }
  async function exportZip() {
    const out = exportCanvas();
    if (!out) return;
    const zip = new JSZip();
    zip.file('iso-scene.png', await toBlob(out.canvas));
    zip.file('layout.json', layoutBlob());
    const used = new Set(scene.items.map((i) => i.objectId));
    const names = new Set();
    for (const id of used) {
      const object = objects.get(id);
      if (!object) continue;
      const base = object.name.replace(/[^a-z0-9_-]+/gi, '-') || 'object';
      let name = base, n = 2;
      while (names.has(name)) name = `${base}-${n++}`;
      names.add(name);
      zip.file(`objects/${name}.${object.blob.type === 'image/webp' ? 'webp' : 'png'}`, object.blob);
    }
    const res = await save(await zip.generateAsync({ type: 'blob' }), 'iso-scene.zip', [{ name: 'ZIP Archive', extensions: ['zip'] }]);
    if (res?.canceled) return;
    notice(`Exported the scene ZIP with ${used.size} object image${used.size === 1 ? '' : 's'}${res?.path ? ` to ${res.path}` : ''}.`);
  }
  async function exportAnimFramesZip() {
    const b = sceneBounds(viewItems(), objects);
    if (!b) { notice('Place some objects first.', true); return; }
    const frameCount = 12;
    const durationSec = 2.0;
    let k = Number(q('[data-export-scale]').value) || 1;
    const pad = 16;
    const longest = Math.max(b.w, b.h) + pad * 2;
    if (longest * k > MAX_EXPORT_SIDE) k = MAX_EXPORT_SIDE / longest;
    const w = Math.max(1, Math.ceil((b.w + pad * 2) * k));
    const h = Math.max(1, Math.ceil((b.h + pad * 2) * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const zip = new JSZip();
    for (let f = 0; f < frameCount; f++) {
      const t = (f / frameCount) * durationSec;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, h);
      drawScene(g, {
        scale: k, offsetX: (pad - b.x) * k, offsetY: (pad - b.y) * k,
        width: w, height: h, grid: q('[data-export-grid]').checked, chrome: false, timeSec: t,
      });
      zip.file(`frames/frame_${String(f + 1).padStart(2, '0')}.png`, await toBlob(c));
    }
    zip.file('layout.json', layoutBlob());
    const res = await save(await zip.generateAsync({ type: 'blob' }), 'iso-world-frames.zip', [{ name: 'ZIP Archive', extensions: ['zip'] }]);
    if (res?.canceled) return;
    notice(`Exported ${frameCount} animation frames (${w} × ${h} px) to ZIP${res?.path ? ` at ${res.path}` : ''}.`);
  }

  async function saveProjectFile() {
    const usedIds = new Set(scene.items.map((i) => i.objectId));
    const embeddedAssets = [];
    for (const [id, obj] of objects.entries()) {
      if (!usedIds.has(id) && objects.size > 24) continue;
      const buf = new Uint8Array(await obj.blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      embeddedAssets.push({
        id: obj.id, name: obj.name, width: obj.width, height: obj.height,
        anchorX: obj.anchorX, anchorY: obj.anchorY, added: obj.added,
        mime: obj.blob.type || 'image/png', base64: btoa(bin),
      });
    }
    const res = await host.saveProject({
      project: { format: 'assetbench-isoworld-v1', savedAt: new Date().toISOString(), scene: serialisable(), assets: embeddedAssets },
      suggestedName: 'world.isoworld.json',
      extension: 'isoworld.json',
      label: 'Isometric World Project',
      currentPath: currentProjectPath,
    });
    if (res?.canceled) return;
    if (res?.ok === false) { notice(res.error || 'Could not save project.', true); return; }
    if (res?.path) currentProjectPath = res.path;
    notice(`Project saved locally${res?.path ? ` (${res.path})` : ''}.`);
  }

  async function openProjectFile() {
    const res = await host.openProject({ extension: 'isoworld.json', label: 'Isometric World Project' });
    if (res?.canceled) return;
    if (!res?.ok || !res.project?.scene) { notice(res?.error || 'Invalid Isometric World project file.', true); return; }
    const data = res.project;
    if (Array.isArray(data.assets)) {
      for (const a of data.assets) {
        if (!a?.id || !a.base64 || objects.has(a.id)) continue;
        const bin = atob(a.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: a.mime || 'image/png' });
        const record = { id: a.id, name: a.name || 'object', blob, width: a.width, height: a.height, anchorX: a.anchorX ?? 0.5, anchorY: a.anchorY ?? 1, added: a.added || Date.now() };
        await putObject(record).catch(() => {});
        await hydrate(record).catch(() => {});
      }
    }
    pushHistory();
    scene = { ...scene, ...data.scene, items: (data.scene.items ?? []).filter((i) => objects.has(i.objectId)), view: normaliseView(data.scene.view) };
    camera = makeCamera(scene.view);
    if (res.path) currentProjectPath = res.path;
    selected = null;
    syncSettings();
    renderBank();
    changed();
    fitView();
    notice(`Opened project${res.path ? ` (${res.path})` : ''} with ${scene.items.length} object${scene.items.length === 1 ? '' : 's'}.`);
  }

  function setAnimating(on) {
    animating = Boolean(on);
    const btn = q('#isb-vbar-play');
    if (btn) {
      btn.setAttribute('aria-pressed', String(animating));
      btn.classList.toggle('ab-wb__vbtn--emerald', animating);
      btn.textContent = animating ? '⏸ Pause' : '▶ Animate';
    }
    if (animating) {
      animLastTs = performance.now();
      const tick = (now) => {
        if (!animating || dead) return;
        animTime += Math.min(0.1, (now - animLastTs) / 1000);
        animLastTs = now;
        render();
        animRaf = requestAnimationFrame(tick);
      };
      animRaf = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(animRaf);
      animTime = 0;
      render();
    }
  }

  // ---------- pointer ----------
  const onPointerDown = (e) => {
    stage.focus({ preventScroll: true });
    const { sx, sy } = eventPoint(e);
    if (e.button === 2) {
      canvas.setPointerCapture(e.pointerId);
      drag = { mode: 'orbit', sx, sy, yaw: scene.view.yaw, tilt: scene.view.tilt };
      stage.classList.add('is-panning');
      return;
    }
    const w = toWorld(sx, sy);
    const hit = e.button === 0 && !spaceDown ? hitTest(w.x, w.y) : null;
    canvas.setPointerCapture(e.pointerId);
    if (hit) {
      let item = hit;
      const at = camera.to(hit.x, hit.y);
      if (e.altKey) {
        pushHistory();
        item = { ...hit, uid: uid() };
        scene.items.push(item);
        drag = { mode: 'move', item, dx: w.x - at.x, dy: w.y - at.y, moved: true, recorded: true };
      } else {
        drag = { mode: 'move', item, dx: w.x - at.x, dy: w.y - at.y, startX: item.x, startY: item.y, moved: false, recorded: false };
      }
      selected = item.uid;
      syncInspector();
      syncWorkbenchChrome();
      render();
    } else {
      drag = { mode: 'pan', sx, sy, panX: view.panX, panY: view.panY, moved: false };
      stage.classList.add('is-panning');
    }
  };
  const onPointerMove = (e) => {
    if (!drag) return;
    const { sx, sy } = eventPoint(e);
    if (drag.mode === 'pan') {
      view.panX = drag.panX + sx - drag.sx;
      view.panY = drag.panY + sy - drag.sy;
      if (Math.abs(sx - drag.sx) + Math.abs(sy - drag.sy) > 3) drag.moved = true;
      render();
      return;
    }
    if (drag.mode === 'orbit') {
      // Dragging sideways moves the near ground with the pointer; dragging down looks from higher up.
      let yaw = drag.yaw - (sx - drag.sx) * 0.4;
      const quarter = Math.round(yaw / 90) * 90;
      if (Math.abs(yaw - quarter) < 4) yaw = quarter; // settle on the views that line up with the art
      setView({ yaw: Math.round(yaw), tilt: Math.round(drag.tilt + (sy - drag.sy) * 0.25) }, false);
      return;
    }
    const w = toWorld(sx, sy);
    const at = camera.from(w.x - drag.dx, w.y - drag.dy);
    const p = snapPoint(at.x, at.y);
    if (p.x === drag.item.x && p.y === drag.item.y) return;
    if (!drag.recorded) { pushHistory(); drag.recorded = true; }
    drag.item.x = p.x; drag.item.y = p.y; drag.moved = true;
    render();
  };
  const onPointerUp = () => {
    if (!drag) return;
    if (drag.mode === 'pan' && !drag.moved && selected) { selected = null; syncInspector(); syncWorkbenchChrome(); render(); }
    if ((drag.mode === 'move' && drag.moved) || drag.mode === 'orbit') changed();
    stage.classList.remove('is-panning');
    drag = null;
  };
  const onWheel = (e) => {
    e.preventDefault();
    const { sx, sy } = eventPoint(e);
    zoomAt(sx, sy, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
  };

  // ---------- drag from bank / drop files ----------
  const onDragOver = (e) => {
    const types = [...e.dataTransfer.types];
    if (!types.includes(DRAG_TYPE) && !types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const { sx, sy } = eventPoint(e);
    const w = toScene(sx, sy);
    hoverTile = scene.snap === 'off' ? null : snapWorld(w.x, w.y, scene.tile, 'centre');
    render();
  };
  const onDragLeave = () => { hoverTile = null; render(); };
  const onDrop = async (e) => {
    e.preventDefault();
    hoverTile = null;
    const { sx, sy } = eventPoint(e);
    const w = toScene(sx, sy);
    const id = e.dataTransfer.getData(DRAG_TYPE);
    if (id) { place(id, w.x, w.y); return; }
    if (e.dataTransfer.files?.length) {
      const added = await importFiles(e.dataTransfer.files);
      added.forEach((objectId, n) => { const p = stepOnGrid(w.x, w.y, scene.tile, n, 0); place(objectId, p.x, p.y); });
    }
    render();
  };

  /** The next quarter-turn view in that direction, even from an in-between angle. */
  const nextQuarter = (dir) => (dir > 0 ? Math.floor(scene.view.yaw / 90) + 1 : Math.ceil(scene.view.yaw / 90) - 1) * 90;

  // ---------- keyboard ----------
  const onKeyDown = (e) => {
    if (!page.isConnected) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (!page.contains(document.activeElement) && document.activeElement !== document.body) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.code === 'Space') { spaceDown = true; if (document.activeElement === stage) e.preventDefault(); return; }
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveProjectFile(); return; }
    if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); openProjectFile(); return; }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? restore(redo, undo) : restore(undo, redo); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); restore(redo, undo); return; }
    if (!mod && !e.altKey && /^[qe]$/i.test(e.key)) { setView({ yaw: nextQuarter(e.key.toLowerCase() === 'e' ? 1 : -1) }); return; }
    const item = selectedItem();
    if (!item) return;
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return; }
    if (e.key === 'Escape') { selected = null; syncInspector(); syncWorkbenchChrome(); render(); return; }
    if (e.key.toLowerCase() === 'f' && !mod) { editSelected((i) => { i.flip = !i.flip; }); return; }
    if (e.key === '[' || e.key === ']') { editSelected((i) => { i.layer = clamp(i.layer + (e.key === ']' ? 1 : -1), LAYER_MIN, LAYER_MAX); }); return; }
    if (e.key === '+' || e.key === '=' || e.key === '-') { editSelected((i) => { i.scale = clamp(i.scale * (e.key === '-' ? 1 / 1.1 : 1.1), SCALE_MIN, SCALE_MAX); }); return; }
    const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (arrows[e.key]) {
      e.preventDefault();
      const [dx, dy] = arrows[e.key];
      editSelected((i) => {
        if (scene.snap === 'off') {
          const step = e.shiftKey ? 10 : 1;
          const at = camera.to(i.x, i.y);
          Object.assign(i, camera.from(at.x + dx * step, at.y + dy * step));
        } else {
          // Step to the next tile centre straight up/down/left/right on screen.
          const { dgx, dgy } = screenStep(dx, dy, camera);
          const p = stepOnGrid(i.x, i.y, scene.tile, dgx, dgy);
          i.x = p.x; i.y = p.y;
        }
      });
    }
  };
  const onKeyUp = (e) => { if (e.code === 'Space') spaceDown = false; };

  // ---------- wire up ----------
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('dragover', onDragOver);
  stage.addEventListener('dragleave', onDragLeave);
  stage.addEventListener('drop', onDrop);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  q('[data-zoom-in]').onclick = () => zoomAt(cssW / 2, cssH / 2, 1.25);
  q('[data-zoom-out]').onclick = () => zoomAt(cssW / 2, cssH / 2, 0.8);
  q('[data-fit]').onclick = fitView;
  q('[data-angle-pill]').onclick = onAnglePill;
  syncAnglePill();
  page.querySelectorAll('[data-turn]').forEach((b) => { b.onclick = () => setView({ yaw: nextQuarter(Math.sign(Number(b.dataset.turn))) }); });
  page.querySelectorAll('[data-tilt-preset]').forEach((b) => { b.onclick = () => setView({ tilt: Number(b.dataset.tiltPreset) }); });
  q('[data-yaw]').oninput = () => setView({ yaw: Number(q('[data-yaw]').value) });
  q('[data-tilt]').oninput = () => setView({ tilt: Number(q('[data-tilt]').value) });
  q('[data-mirror]').onchange = () => setView({ mirror: q('[data-mirror]').checked });
  q('[data-view-reset]').onclick = () => setView({ yaw: DEFAULT_VIEW.yaw, tilt: DEFAULT_VIEW.tilt });

  q('#isb-vbar-grid').onclick = () => {
    scene.showGrid = !scene.showGrid;
    syncSettings();
    changed();
  };
  q('#isb-vbar-depth').onclick = () => {
    scene.autoDepth = !scene.autoDepth;
    syncSettings();
    changed();
  };
  q('#isb-vbar-play').onclick = () => setAnimating(!animating);
  q('#isb-vbar-open-proj').onclick = () => openProjectFile();
  q('#isb-vbar-save-proj').onclick = () => saveProjectFile();
  q('#isb-vbar-undo').onclick = () => restore(undo, redo);
  q('#isb-vbar-redo').onclick = () => restore(redo, undo);

  page.querySelectorAll('[data-isb-tile]').forEach((btn) => {
    btn.onclick = () => {
      scene.tile = Number(btn.dataset.isbTile);
      syncSettings();
      changed();
    };
  });
  page.querySelectorAll('[data-isb-snap]').forEach((btn) => {
    btn.onclick = () => {
      scene.snap = btn.dataset.isbSnap;
      syncSettings();
      changed();
    };
  });
  page.querySelectorAll('[data-isb-step]').forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.isbStep === 'bank') q('[data-add]')?.focus();
      else if (btn.dataset.isbStep === 'export' && scene.items.length) exportPng().catch((e) => notice(e.message, true));
    };
  });

  q('[data-add]').onclick = async () => {
    if (isDesktop) {
      const files = await host.openFiles({
        title: 'Add Isometric PNG / WebP Assets',
        multiple: true,
        filters: [{ name: 'Isometric Images', extensions: ['png', 'webp'] }],
      });
      if (files.length) await importFiles(files);
      return;
    }
    q('[data-file]').click();
  };
  q('[data-add-folder]')?.addEventListener('click', async () => {
    const files = await host.openFolder({ title: 'Batch Import Isometric Asset Folder', extensions: ['png', 'webp'] });
    if (files.length) await importFiles(files);
  });
  q('[data-file]').onchange = async (e) => { await importFiles(e.target.files); e.target.value = ''; };
  const bankPanel = q('.isb-bank');
  bankPanel.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); bankPanel.classList.add('is-drop'); } });
  bankPanel.addEventListener('dragleave', () => bankPanel.classList.remove('is-drop'));
  bankPanel.addEventListener('drop', (e) => { e.preventDefault(); bankPanel.classList.remove('is-drop'); if (e.dataTransfer.files?.length) importFiles(e.dataTransfer.files); });
  q('[data-search]').oninput = renderBank;
  q('[data-bank]').addEventListener('click', (e) => {
    const remove = e.target.closest('[data-remove]');
    if (remove) { removeFromBank(remove.dataset.remove, remove); return; }
    const placeBtn = e.target.closest('[data-place]');
    if (placeBtn) placeAtCentre(placeBtn.dataset.place);
  });
  q('[data-bank]').addEventListener('dragstart', (e) => {
    const tile = e.target.closest('.isb-obj');
    if (!tile) return;
    e.dataTransfer.setData(DRAG_TYPE, tile.dataset.id);
    e.dataTransfer.effectAllowed = 'copy';
    const img = tile.querySelector('img');
    if (img) e.dataTransfer.setDragImage(img, img.width / 2, img.height * 0.9);
  });

  q('[data-scale]').addEventListener('pointerdown', () => { if (selectedItem()) pushHistory(); });
  q('[data-scale]').addEventListener('keydown', () => { if (selectedItem()) pushHistory(); });
  q('[data-scale]').oninput = () => {
    const item = selectedItem();
    if (!item) return;
    item.scale = clamp(Number(q('[data-scale]').value) / 100, SCALE_MIN, SCALE_MAX);
    q('[data-scale-value]').textContent = `${Math.round(item.scale * 100)}%`;
    render();
  };
  q('[data-scale]').onchange = changed;
  q('[data-flip]').onclick = () => editSelected((i) => { i.flip = !i.flip; });
  q('[data-dup]').onclick = duplicateSelected;
  q('[data-delete]').onclick = removeSelected;
  q('[data-layer-up]').onclick = () => editSelected((i) => { i.layer = clamp(i.layer + 1, LAYER_MIN, LAYER_MAX); });
  q('[data-layer-down]').onclick = () => editSelected((i) => { i.layer = clamp(i.layer - 1, LAYER_MIN, LAYER_MAX); });
  q('[data-front]').onclick = () => reorderSelected(1);
  q('[data-back]').onclick = () => reorderSelected(-1);
  q('[data-anim]').onchange = () => {
    const mode = q('[data-anim]').value;
    editSelected((i) => {
      i.anim = mode;
      if (i.animSpeed == null) i.animSpeed = 1;
      if (i.animPhase == null) i.animPhase = Math.random() * Math.PI * 2;
    });
    if (mode !== 'none' && !animating) setAnimating(true);
  };
  q('[data-anim-speed]').oninput = () => {
    const item = selectedItem();
    if (!item) return;
    item.animSpeed = Number(q('[data-anim-speed]').value) || 1;
    q('[data-anim-speed-val]').textContent = `${item.animSpeed.toFixed(1)}×`;
    render();
  };
  q('[data-anim-speed]').onchange = changed;

  const saveAnchor = (object) => {
    const { bitmap, alpha, url, ...record } = object;
    putObject(record).catch((e) => console.error('[IsoScene] anchor', e));
  };
  const onAnchor = () => {
    const object = objects.get(selectedItem()?.objectId);
    if (!object) return;
    object.anchorX = Number(q('[data-ax]').value) / 100;
    object.anchorY = Number(q('[data-ay]').value) / 100;
    syncInspector();
    render();
  };
  q('[data-ax]').oninput = onAnchor;
  q('[data-ay]').oninput = onAnchor;
  q('[data-ax]').onchange = q('[data-ay]').onchange = () => { const o = objects.get(selectedItem()?.objectId); if (o) saveAnchor(o); };
  q('[data-anchor-auto]').onclick = () => {
    const object = objects.get(selectedItem()?.objectId);
    if (!object) return;
    Object.assign(object, anchorFromAlpha(object.alpha, object.width, object.height));
    saveAnchor(object);
    syncInspector();
    render();
  };

  q('[data-tile]').onchange = () => { scene.tile = Number(q('[data-tile]').value); syncSettings(); changed(); };
  q('[data-snap]').onchange = () => { scene.snap = q('[data-snap]').value; syncSettings(); changed(); };
  q('[data-grid]').onchange = () => { scene.showGrid = q('[data-grid]').checked; syncSettings(); changed(); };
  q('[data-depth]').onchange = () => { scene.autoDepth = q('[data-depth]').checked; syncSettings(); changed(); };
  q('[data-bg]').onchange = () => { scene.background = q('[data-bg]').value; syncSettings(); changed(); };
  q('[data-bg-colour]').oninput = () => { scene.bgColour = q('[data-bg-colour]').value; changed(); };

  const triggerPngExport = () => exportPng().catch((e) => notice(e.message, true));
  q('[data-export-png]').onclick = triggerPngExport;
  q('#isb-header-export').onclick = triggerPngExport;
  q('#isb-bottom-export').onclick = triggerPngExport;
  q('[data-export-json]').onclick = async () => {
    if (!scene.items.length) { notice('Place some objects first.', true); return; }
    const res = await save(layoutBlob(), 'layout.json', [{ name: 'JSON Layout', extensions: ['json'] }]);
    if (res?.canceled) return;
    notice(`Exported layout.json with ${scene.items.length} object${scene.items.length === 1 ? '' : 's'}${res?.path ? ` to ${res.path}` : ''}.`);
  };
  q('[data-export-zip]').onclick = () => exportZip().catch((e) => notice(e.message, true));
  q('[data-export-frames]').onclick = () => exportAnimFramesZip().catch((e) => notice(e.message, true));

  // Native Windows menu commands from AssetBench Desktop Shell
  const stopDesktopCmd = isDesktop && window.assetbenchDesktop?.onMenuCommand
    ? window.assetbenchDesktop.onMenuCommand((cmd) => {
      if (cmd === 'open-project') openProjectFile();
      else if (cmd === 'save-project') saveProjectFile();
      else if (cmd === 'import-assets') q('[data-add]')?.click();
      else if (cmd === 'import-folder') q('[data-add-folder]')?.click();
      else if (cmd === 'export-png') triggerPngExport();
    })
    : null;
  q('[data-clear]').onclick = () => {
    if (!scene.items.length) return;
    const button = q('[data-clear]');
    if (!clearArmed) {
      button.textContent = 'Click again to clear';
      clearArmed = setTimeout(() => { clearArmed = 0; button.textContent = 'Clear scene'; }, 3000);
      return;
    }
    clearTimeout(clearArmed); clearArmed = 0; button.textContent = 'Clear scene';
    pushHistory();
    scene.items = [];
    selected = null;
    changed();
    notice('Scene cleared. Ctrl+Z brings it back.');
  };

  // ---------- load ----------
  (async () => {
    try {
      const records = await listObjects();
      const results = await Promise.allSettled(records.map(hydrate));
      if (dead) return;
      const broken = results.filter((r) => r.status === 'rejected').length;
      const saved = await loadScene();
      if (dead) return;
      if (saved) {
        scene = { ...scene, ...saved, items: (saved.items ?? []).filter((i) => objects.has(i.objectId)), view: normaliseView(saved.view) };
        camera = makeCamera(scene.view);
        if (!TILE_SIZES.includes(scene.tile)) scene.tile = 64;
      }
      loaded = true;
      syncSettings();
      renderBank();
      changed();
      fitView();
      if (!objects.size && !scene.items.length) {
        try {
          const sampleFile = await fetchSample2DImageFile();
          if (!dead && sampleFile && !objects.size && !scene.items.length) {
            const added = await importFiles([sampleFile]);
            if (!dead && added.length) {
              place(added[0], 0, 0);
              fitView();
              notice('Loaded our 0° Greenfolk Coin sample onto the grid. Drag it around or add your own PNGs.');
              return;
            }
          }
        } catch {
          // Offline or blocked fetch: fall through to the normal empty-bank message.
        }
      }
      notice(objects.size
        ? `${objects.size} object${objects.size === 1 ? '' : 's'} in your bank${broken ? ` (${broken} could not be read)` : ''}. Drag them onto the grid.`
        : 'Add your isometric PNGs to start a bank. They stay in this browser, nothing is uploaded.');
    } catch (error) {
      console.error('[IsoScene] load', error);
      syncSettings();
      renderBank();
      notice('This browser blocked local storage (private window?), so the bank won’t be kept after you leave.', true);
    }
  })();

  return () => {
    dead = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(animRaf);
    clearTimeout(saveTimer);
    clearTimeout(clearArmed);
    stopDesktopCmd?.();
    if (loaded) saveScene(serialisable()).catch(() => {});
    observer.disconnect();
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    for (const object of objects.values()) { URL.revokeObjectURL(object.url); object.bitmap.close(); }
    objects.clear();
    page.remove();
    stylesheets.forEach((link) => link.remove());
  };
}
