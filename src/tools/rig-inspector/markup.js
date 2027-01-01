import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function rigInspectorMarkup() {
  return `
    <div class="ri-page ab-wb" id="ri-workbench">
      ${wbHeader({
        title: '3D RIG CHECKER',
        subtitle: 'ASSETBENCH.CO.UK · SKELETON · JOINTS · WEIGHTS · VALIDATION',
        actionId: 'ri-header-open',
        actionLabel: 'Load GLB',
        statusId: 'ri-header-status',
        statusText: 'Bind-Pose Skeleton · Browser-only',
      })}

      ${wbPipeline(
        [
          { num: 1, label: 'Load GLB', active: true, attrs: 'data-wb-step="load"' },
          { num: 2, label: 'Bind-Pose 3D', attrs: 'data-wb-step="viewer"' },
          { num: 3, label: 'Joint Hierarchy', attrs: 'data-wb-step="hierarchy"' },
          { num: 4, label: 'Weight Checks', attrs: 'data-wb-step="checks"' },
          { num: 5, label: 'Export Report', attrs: 'data-wb-step="export"' },
        ],
        '3D Rig Checker pipeline'
      )}

      <div class="ab-wb__notice hidden" id="ri-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="ri-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="ri-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Rig GLB</span>
              <span class="ab-wb__check-badge" id="ri-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb" id="ri-file-thumb">${wbIcon(WB_ICONS.layers)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="ri-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="ri-file-sub">Drop rigged GLB / GLTF</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="ri-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="ri-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="ri-file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="ri-howitworks-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} How It Works</span>
            </div>
            <ol class="ri-steps">
              <li><span class="ri-step-num">1</span><span>Drop a rigged GLB or GLTF file in</span></li>
              <li><span class="ri-step-num">2</span><span>Inspect the skeleton live over the bind-pose mesh</span></li>
              <li><span class="ri-step-num">3</span><span>Click any joint, review checks &amp; export JSON</span></li>
            </ol>
          </div>

          <div class="ab-wb__card ab-wb__card--amber hidden" id="ri-hierarchy-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.layers)} Skeleton Hierarchy</span>
              <span class="ab-wb__val-badge" id="ri-joint-badge">0 joints</span>
            </div>
            <p class="ab-wb__note ri-hierarchy-hint">Click a joint to highlight it in the 3D viewport.</p>
            <div class="ri-tree ab-wb__scroll" id="ri-tree"></div>
          </div>

          <div class="ab-wb__card hidden" id="ri-restart-panel">
            <button class="ab-wb__btn ab-wb__btn--block" id="ri-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage ri-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="ri-stage-panel" data-layout-name="3D Rig Checker Viewport">
          <div class="ab-wb__drop ri-dropzone" id="ri-dropzone" tabindex="0" role="button" aria-label="Upload a rigged 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your rigged 3D model</p>
            <p class="ab-wb__drop-sub">Accepts .glb · .gltf · Max 500MB · Runs locally in your browser</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="ri-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="ri-stage hidden" id="ri-stage">
            <!-- Top Floating Viewport Toolbar -->
            <div class="ab-wb__vbar">
              <div class="ri-seg-inline" role="group" aria-label="Display mode">
                <button class="ab-wb__vbtn ri-seg-btn is-active" data-shade="solid" type="button">Solid</button>
                <button class="ab-wb__vbtn ri-seg-btn" data-shade="both" type="button">Solid + Wire</button>
                <button class="ab-wb__vbtn ri-seg-btn" data-shade="wireframe" type="button">Wireframe</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <div class="ri-toggles">
                <label class="ri-toggle">
                  <span class="switch"><input type="checkbox" id="ri-mesh-toggle" checked /><span class="switch-track"></span></span>
                  <span>Mesh</span>
                </label>
                <label class="ri-toggle">
                  <span class="switch"><input type="checkbox" id="ri-skeleton-toggle" checked /><span class="switch-track"></span></span>
                  <span>Skeleton</span>
                </label>
              </div>
              <span class="ab-wb__vsep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="ri-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="ri-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <!-- Live 3D Viewport -->
            <div class="ri-viewports" id="ri-viewports">
              <div class="ri-viewport" id="ri-viewport">
                <div class="ri-viewport-tag">Bind pose</div>
              </div>
            </div>

            <!-- Bottom Floating Telemetry Pill -->
            <div class="ab-wb__vfoot ri-hud" id="ri-hud">
              <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
              <span class="ab-wb__val-badge">RIG</span>
              <dl class="ri-hud-stats" id="ri-hud-stats"></dl>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card" id="ri-info-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.check)} What Gets Checked</span>
            </div>
            <ul class="ri-info-list">
              <li>Skin &amp; joint counts, plus max hierarchy depth</li>
              <li>Every vertex has at least one non-zero joint weight</li>
              <li>Joint weights sum to 1.0, with no normalisation drift</li>
              <li>No duplicate joint names within a skin</li>
              <li>Every skin forms a single connected hierarchy</li>
              <li>Joint budget — flags very large rigs (200+)</li>
            </ul>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="ri-summary-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.sliders)} Rig Summary</span>
            </div>
            <div class="ri-stat-grid" id="ri-stat-grid"></div>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ri-download-btn" id="ri-download-report" type="button">
              ${wbIcon(WB_ICONS.download)} Download Report (JSON)
            </button>
          </div>

          <div class="ab-wb__card hidden" id="ri-model-details">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.search)} Joint &amp; Mesh Specs</span>
            </div>
            <div class="ri-model-details-file" id="ri-model-details-file"></div>
            <dl class="ri-model-details-grid" id="ri-model-details-grid"></dl>
          </div>

          <div class="ab-wb__card hidden" id="ri-model-check">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="ri-check-list" id="ri-check-list"></ul>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Quick Joints</span>
          <span class="ab-wb__bottom-sub" id="ri-bottom-meta">Load a rigged GLB to inspect</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll" id="ri-bottom-strip">
          <div class="ab-wb__strip-card" aria-disabled="true">
            <span class="ab-wb__strip-title">Bind-Pose Skeleton</span>
            <span class="ab-wb__strip-meta">Live 3D bones</span>
          </div>
          <div class="ab-wb__strip-card" aria-disabled="true">
            <span class="ab-wb__strip-title">Weight Validation</span>
            <span class="ab-wb__strip-meta">Zero &amp; drift check</span>
          </div>
          <div class="ab-wb__strip-card" aria-disabled="true">
            <span class="ab-wb__strip-title">Hierarchy Depth</span>
            <span class="ab-wb__strip-meta">Click to locate</span>
          </div>
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="ri-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export JSON
            </button>
            <span class="ab-wb__ready-tag" id="ri-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
