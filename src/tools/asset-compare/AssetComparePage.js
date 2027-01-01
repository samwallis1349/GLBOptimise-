import { ACCEPT, VIEW_MODES } from './config.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

function slotMarkup(key, label, role) {
  return `
    <section class="ac-slot" id="ac-slot-${key}" data-slot="${key}">
      <div class="ac-slot-head">
        <span class="ac-slot-letter ac-slot-letter--${key}">${label}</span>
        <div class="ac-slot-title"><strong>${role}</strong><small id="ac-slot-${key}-meta">No model yet</small></div>
        <span class="ac-grade" id="ac-slot-${key}-grade" hidden></span>
        <button type="button" class="ac-icon-btn" id="ac-slot-${key}-clear" aria-label="Remove model ${label}" hidden>&times;</button>
      </div>
      <div class="ac-drop" id="ac-drop-${key}" tabindex="0" role="button" aria-label="Choose model ${label}">
        <span class="ac-plus" aria-hidden="true">+</span>
        <strong id="ac-drop-${key}-label">Add model ${label}</strong>
        <small>.glb · .gltf · .fbx · .obj · .zip</small>
      </div>
      <input type="file" id="ac-file-${key}" multiple hidden accept="${ACCEPT}">
      <p class="ac-slot-error" id="ac-slot-${key}-error" hidden></p>
    </section>`;
}

export function AssetComparePage() {
  const page = document.createElement('div');
  page.className = 'ac-page ab-wb';
  page.id = 'ac-workbench';

  page.innerHTML = `
    ${wbHeader({
      title: 'COMPARE 3D MODELS',
      subtitle: 'ASSETBENCH.CO.UK · SIDE-BY-SIDE · SLIDER · DIFF · BUDGETS · EXPORT',
      actionId: 'ac-header-load',
      actionLabel: 'Load A & B',
      statusId: 'ac-header-status',
      statusText: 'Visual & Telemetry Diff · Browser-only',
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Load A & B', active: true, attrs: 'data-ac-step="load"' },
        { num: 2, label: 'Side-by-Side', attrs: 'data-ac-step="side"' },
        { num: 3, label: 'Reveal Slider', attrs: 'data-ac-step="slider"' },
        { num: 4, label: 'Diff & Budgets', attrs: 'data-ac-step="diff"' },
        { num: 5, label: 'Item Details', attrs: 'data-ac-step="details"' },
        { num: 6, label: 'Export Diff', attrs: 'data-ac-step="export"' },
      ],
      'Compare 3D Models workflow pipeline'
    )}

    <div class="ac-status" id="ac-status" role="status" hidden></div>

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Compare Slots (A vs B)</span>
            <button type="button" class="ac-swap" id="ac-swap" aria-label="Swap A and B" title="Swap A and B" disabled>⇄</button>
          </div>

          <div class="ac-both-drop" id="ac-both-drop" tabindex="0" role="button" aria-label="Choose two models to compare">
            <strong>Drop two models at once</strong>
            <span>Fills A &amp; B together, or use slots below</span>
            <input type="file" id="ac-file-both" multiple hidden accept="${ACCEPT}">
          </div>

          <div class="ac-slots">
            ${slotMarkup('a', 'A', 'Before')}
            ${slotMarkup('b', 'B', 'After')}
          </div>
        </div>

        <div class="ab-wb__card ab-wb__card--amber" id="ac-telemetry-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Diff Telemetry</span>
            <span class="ab-wb__check-badge" id="ac-ready-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>
          <div id="ac-telemetry-summary">
            <p class="ab-wb__note">Load two versions of a model (A before, B after) to compare size, triangles, textures, GPU memory &amp; health.</p>
          </div>
        </div>
      </aside>

      <!-- ======================== CENTER DUAL 3D STAGE ======================== -->
      <main class="ab-wb__stage ac-viewer-card">
        <div class="ab-wb__vbar ac-toolbar" role="toolbar" aria-label="Viewer controls">
          <div class="ac-seg" role="group" aria-label="Layout">
            <button type="button" class="ab-wb__vbtn ac-seg-btn" data-layout="side" aria-pressed="true">Side by side</button>
            <button type="button" class="ab-wb__vbtn ac-seg-btn" data-layout="slider" aria-pressed="false">Slider</button>
          </div>
          <span class="ab-wb__vsep"></span>
          <div class="ac-seg" role="group" aria-label="View mode">
            ${VIEW_MODES.map((m, i) => `<button type="button" class="ab-wb__vbtn ac-seg-btn" data-mode="${m.id}" aria-pressed="${i === 0}">${m.label}</button>`).join('')}
          </div>
          <span class="ab-wb__vsep"></span>
          <label class="ab-wb__vbtn ac-toggle"><input type="checkbox" id="ac-sync" checked> Sync</label>
          <label class="ab-wb__vbtn ac-toggle"><input type="checkbox" id="ac-grid" checked> Grid</label>
          <button type="button" class="ab-wb__vbtn ac-btn--quiet" id="ac-reset">${wbIcon(WB_ICONS.reset)} Reset</button>
          <button type="button" class="ab-wb__vbtn ab-wb__vbtn--amber ac-btn--quiet" id="ac-snap" disabled>${wbIcon(WB_ICONS.image)} Snapshot</button>
        </div>

        <div class="ac-stage is-side" id="ac-stage" style="--ac-split: 50">
          <div class="ac-view ac-view--a" id="ac-view-a">
            <span class="ac-view-label"><b>A</b> <span id="ac-view-a-name">Before</span></span>
            <div class="ac-view-empty" id="ac-view-a-empty">
              <span>${wbIcon(WB_ICONS.upload)} Drop or click to load Model A</span>
            </div>
            <div class="ac-view-busy" id="ac-view-a-busy" hidden>Analysing…</div>
          </div>
          <div class="ac-view ac-view--b" id="ac-view-b">
            <span class="ac-view-label"><b>B</b> <span id="ac-view-b-name">After</span></span>
            <div class="ac-view-empty" id="ac-view-b-empty">
              <span>${wbIcon(WB_ICONS.upload)} Drop or click to load Model B</span>
            </div>
            <div class="ac-view-busy" id="ac-view-b-busy" hidden>Analysing…</div>
          </div>
          <div class="ac-divider" id="ac-divider" role="slider" tabindex="0" aria-label="Reveal A or B" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">
            <span class="ac-divider-grip" aria-hidden="true">⇆</span>
          </div>
        </div>

        <div class="ab-wb__vfoot">
          <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
          <span class="ab-wb__vfoot-hint">Drag to orbit · Scroll to zoom · Synced cameras · Drop files directly onto A or B</span>
        </div>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll ac-detail-rail" id="ac-inspector-rail">
        <div class="ab-wb__card ac-inspector-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.layers)} Comparison Inspector</span>
            <span class="ab-wb__val-badge" id="ac-inspector-badge">Waiting</span>
          </div>
          <div id="ac-results" class="ac-results"></div>
        </div>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Compare Views</span>
        <span class="ab-wb__bottom-sub" id="ac-bottom-meta">Load models A &amp; B</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        <button type="button" class="ab-wb__strip-card is-active" data-ac-bottom-layout="side">
          <span class="ab-wb__strip-title">Side by Side</span>
          <span class="ab-wb__strip-meta">Dual synced views</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ac-bottom-layout="slider">
          <span class="ab-wb__strip-title">Reveal Slider</span>
          <span class="ab-wb__strip-meta">Overlay split wipe</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ac-bottom-tab="textures">
          <span class="ab-wb__strip-title">Textures</span>
          <span class="ab-wb__strip-meta">Map diff</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ac-bottom-tab="materials">
          <span class="ab-wb__strip-title">Materials</span>
          <span class="ab-wb__strip-meta">Shader diff</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ac-bottom-tab="animations">
          <span class="ab-wb__strip-title">Animations</span>
          <span class="ab-wb__strip-meta">Clip diff</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ac-bottom-tab="meshes">
          <span class="ab-wb__strip-title">Meshes</span>
          <span class="ab-wb__strip-meta">Geometry diff</span>
        </button>
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="ac-bottom-export" disabled>
            ${wbIcon(WB_ICONS.download)} Export Diff JSON
          </button>
          <span class="ab-wb__ready-tag" id="ac-bottom-ready">Load A &amp; B to compare</span>
        </div>
      </div>
    </footer>
  `;

  return page;
}
