import { INSPECT_GLB_CONFIG, TABS, VIEW_MODES } from './config.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function InspectGLBPage() {
  const page = document.createElement('div');
  page.className = 'ig-page ab-wb';
  page.id = 'ig-workbench';

  page.innerHTML = `
    ${wbHeader({
      title: 'GLB INSPECTOR',
      subtitle: 'ASSETBENCH.CO.UK · INSPECT · MESHES · TEXTURES · RIG · HEALTH',
      actionId: 'ig-header-open',
      actionLabel: 'Load GLB',
      statusId: 'ig-header-status',
      statusText: 'Deep Asset Diagnostics · Browser-only',
    })}

    ${wbPipeline(
      TABS.map((t, i) => ({
        num: i + 1,
        label: t.label,
        active: i === 0,
        extraClass: 'ig-tab',
        attrs: `role="tab" data-tab="${t.id}" aria-selected="${i === 0}"`,
        countAttr: `data-count="${t.id}"`,
      })),
      'GLB inspection tabs',
      'ig-tabs'
    )}

    <div class="ab-wb__notice" id="ig-notice" role="status" hidden></div>
    <div class="ig-loading" id="ig-loading" hidden><span class="ig-spinner"></span><span id="ig-loading-text">Analysing…</span></div>

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Inspected GLB</span>
            <span class="ab-wb__check-badge" id="ig-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>
          <div class="ab-wb__file-row">
            <div class="ab-wb__file-thumb">${wbIcon(WB_ICONS.search)}</div>
            <div class="ab-wb__file-meta">
              <span class="ab-wb__file-name" id="ig-file-name">No model loaded</span>
              <span class="ab-wb__file-sub" id="ig-file-meta">Drop GLB / glTF / FBX / OBJ</span>
            </div>
          </div>
          <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="ig-another">
            ${wbIcon(WB_ICONS.upload)} Load 3D File
          </button>
          <input type="file" id="ig-file" multiple hidden accept="${INSPECT_GLB_CONFIG.accept}">
        </div>

        <div class="ab-wb__card ab-wb__card--amber" id="ig-telemetry-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Asset Telemetry</span>
          </div>
          <div class="ig-strip" id="ig-strip">
            <p class="ab-wb__note">Load any GLB, glTF, FBX or OBJ to inspect triangles, draw calls, textures, joints &amp; health.</p>
          </div>
        </div>
      </aside>

      <!-- ======================== CENTER 3D VIEWPORT ======================== -->
      <main class="ab-wb__stage ig-card ig-viewer-card">
        <section class="ab-wb__drop ig-drop" id="ig-drop" tabindex="0" role="button" aria-label="Choose a 3D model file">
          ${wbIcon(WB_ICONS.upload)}
          <p class="ab-wb__drop-title">Drag &amp; drop your 3D model</p>
          <p class="ab-wb__drop-sub">Accepts .glb · .gltf · .fbx · .obj · .mtl · .bin · .zip</p>
          <span class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg">${wbIcon(WB_ICONS.upload)} Choose 3D File</span>
        </section>

        <div class="ig-stage-wrap" id="ig-workspace" hidden>
          <!-- Top Floating Viewport Toolbar -->
          <div class="ab-wb__vbar">
            <div class="ig-seg-inline" role="group" aria-label="View mode">
              ${VIEW_MODES.map((m, i) => `<button type="button" class="ab-wb__vbtn ig-seg__btn" data-view="${m.id}" aria-pressed="${i === 0}">${m.label}</button>`).join('')}
            </div>
            <span class="ab-wb__vsep"></span>
            <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald ig-tool" id="ig-grid" aria-pressed="true">${wbIcon(WB_ICONS.grid)} Grid</button>
            <button type="button" class="ab-wb__vbtn ig-tool" id="ig-reset">${wbIcon(WB_ICONS.reset)} Reset View</button>
            <button type="button" class="ab-wb__vbtn ab-wb__vbtn--amber ig-tool" id="ig-clear-hl" hidden>Clear Highlight</button>
          </div>

          <div class="ig-stage" id="ig-stage">
            <div class="ig-stage-busy" id="ig-stage-busy" hidden>Loading preview…</div>
          </div>

          <!-- Bottom Floating Pill -->
          <div class="ab-wb__vfoot">
            <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
            <span class="ab-wb__vfoot-hint">Drag to orbit · Scroll to zoom · Select mesh to highlight</span>
            <span class="ig-anim" id="ig-anim" hidden>
              <select id="ig-clip" aria-label="Animation clip"></select>
              <button type="button" class="ab-wb__vbtn ab-wb__vbtn--amber ig-tool" id="ig-play">Play</button>
            </span>
          </div>
        </div>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll ig-detail-rail">
        <div class="ab-wb__card ig-detail-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber" id="ig-active-tab-title">${wbIcon(WB_ICONS.layers)} Overview</span>
          </div>
          <div class="ig-panel" id="ig-panel" role="tabpanel">
            <p class="ab-wb__note">Open a 3D file to view meshes, materials, textures, animations, rig joints &amp; raw glTF JSON.</p>
          </div>
        </div>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Inspector Views</span>
        <span class="ab-wb__bottom-sub" id="ig-bottom-meta">Select a section to inspect</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        ${TABS.map(
          (t, i) => `
          <button type="button" class="ab-wb__strip-card${i === 0 ? ' is-active' : ''}" data-ig-bottom-tab="${t.id}">
            <span class="ab-wb__strip-title">${t.label}</span>
            <span class="ab-wb__strip-meta" data-count-mirror="${t.id}">Inspect</span>
          </button>`
        ).join('')}
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="ig-bottom-open">
            ${wbIcon(WB_ICONS.upload)} Open GLB
          </button>
          <span class="ab-wb__ready-tag" id="ig-bottom-ready">✓ Private browser analysis</span>
        </div>
      </div>
    </footer>
  `;
  return page;
}
