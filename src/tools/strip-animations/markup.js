import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

const ICON = (paths, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${paths}</svg>`;

export function stripAnimationsMarkup() {
  return `
    <div class="sa-page ab-wb" id="sa-workbench">
      ${wbHeader({
        title: 'REMOVE ANIMATIONS',
        subtitle: 'ASSETBENCH.CO.UK · INSPECT · PREVIEW · STRIP · EXPORT',
        actionId: 'sa-header-export',
        actionLabel: 'Export GLB',
        statusId: 'sa-header-status',
        statusText: 'Rig-Safe · Browser-only',
        disabled: true,
      })}

      ${wbPipeline([
        { num: 1, label: 'Load GLB', active: true, attrs: 'data-wb-step="load"' },
        { num: 2, label: 'Inspect Clips', attrs: 'data-wb-step="inspect"' },
        { num: 3, label: 'Mark Remove', attrs: 'data-wb-step="mark"' },
        { num: 4, label: 'Strip & Verify', attrs: 'data-wb-step="run"' },
        { num: 5, label: 'Export GLB', attrs: 'data-wb-step="export"' },
      ], 'Remove Animations pipeline')}

      <div class="ab-wb__notice hidden" id="sa-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="sa-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="sa-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Asset GLB</span>
              <span class="ab-wb__check-badge" id="sa-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb" id="sa-file-thumb">${wbIcon(WB_ICONS.box)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="sa-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="sa-file-sub">Drop animated GLB / glTF</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="sa-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="sa-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="sa-file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="sa-action-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Strip Tools</span>
            </div>

            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg sa-cta" id="sa-run" type="button" disabled>
              ${ICON('<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>')}
              <span id="sa-run-label">Remove selected animations</span>
            </button>

            <div class="ab-wb__progress hidden" id="sa-progress">
              <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="sa-progress-fill" style="width:0%"></div></div>
              <div class="ab-wb__progress-label">
                <span id="sa-progress-stage">Removing clips</span>
                <span id="sa-progress-pct">0%</span>
              </div>
            </div>

            <div class="ab-wb__grid-3 sa-quick-actions">
              <button class="ab-wb__chip" id="sa-keep-all" type="button">Keep all</button>
              <button class="ab-wb__chip" id="sa-remove-all" type="button">Remove all</button>
              <button class="ab-wb__chip" id="sa-invert" type="button">Invert</button>
            </div>

            <div class="ab-wb__kv-list sa-summary" id="sa-summary">
              <div class="ab-wb__kv sa-summary-col is-keep">
                <span class="ab-wb__kv-k">Keeping clips</span>
                <span class="ab-wb__kv-v ab-wb__kv-v--emerald" id="sa-summary-keep">0</span>
              </div>
              <div class="ab-wb__kv sa-summary-col is-remove">
                <span class="ab-wb__kv-k">Removing clips</span>
                <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="sa-summary-remove">0</span>
              </div>
              <div class="ab-wb__kv sa-summary-col">
                <span class="ab-wb__kv-k">Keyframes to strip</span>
                <span class="ab-wb__kv-v" id="sa-summary-keyframes">0</span>
              </div>
            </div>
          </div>

          <div class="ab-wb__card hidden" id="sa-model-check">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="sa-check-list" id="sa-check-list"></ul>
          </div>

          <div class="ab-wb__card hidden" id="sa-model-info-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Model Telemetry</span>
            </div>
            <div class="sa-model-info" id="sa-model-info"></div>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage sa-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="sa-stage-panel" data-layout-name="Remove Animations Viewport">
          <div class="ab-wb__drop sa-dropzone" id="sa-dropzone" tabindex="0" role="button" aria-label="Upload a 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your animated 3D model</p>
            <p class="ab-wb__drop-sub">Accepts GLB · glTF · Rig &amp; skeleton always preserved · Max 500MB</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="sa-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="sa-stage hidden" id="sa-stage">
            <!-- Top Floating Viewport Toolbar -->
            <div class="ab-wb__vbar">
              <div class="sa-seg-inline" role="group" aria-label="Display mode">
                <button class="ab-wb__vbtn sa-seg-btn is-active" data-shade="solid" type="button">Solid</button>
                <button class="ab-wb__vbtn sa-seg-btn" data-shade="both" type="button">Solid + Wire</button>
                <button class="ab-wb__vbtn sa-seg-btn" data-shade="wireframe" type="button">Wireframe</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="sa-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="sa-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <!-- Compact Floating HUD -->
            <div class="sa-hud" id="sa-hud">
              <div class="sa-hud-title" id="sa-hud-title">MODEL</div>
              <dl class="sa-hud-stats" id="sa-hud-stats"></dl>
            </div>

            <!-- Live 3D Viewport -->
            <div class="sa-viewports" id="sa-viewports" data-layout="single">
              <div class="sa-viewport" id="sa-viewport"></div>
            </div>

            <!-- Bottom Floating Playback & Timeline Bar -->
            <div class="ab-wb__vfoot sa-vfoot">
              <div class="sa-transport" id="sa-transport">
                <button class="ab-wb__vbtn sa-icon-btn" id="sa-play-pause" type="button" title="Play" disabled>
                  ${ICON('<path d="M5 3v18l15-9L5 3Z" fill="currentColor" stroke="none"/>', 'id="sa-play-icon"')}
                </button>
                <button class="ab-wb__vbtn sa-icon-btn" id="sa-stop" type="button" title="Stop" disabled>
                  ${ICON('<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" stroke="none"/>')}
                </button>
                <button class="ab-wb__vbtn sa-icon-btn is-active" id="sa-loop" type="button" title="Loop" aria-pressed="true" disabled>
                  ${ICON('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>')}
                </button>
                <select class="select sa-speed-select" id="sa-speed" disabled aria-label="Playback speed">
                  <option value="0.25">0.25×</option>
                  <option value="0.5">0.5×</option>
                  <option value="1" selected>1×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                </select>
                <div class="sa-timeline" id="sa-timeline">
                  <div class="sa-timeline-track" id="sa-timeline-track">
                    <canvas class="sa-timeline-density" id="sa-timeline-density" width="600" height="28"></canvas>
                    <div class="sa-timeline-fill" id="sa-timeline-fill"></div>
                  </div>
                  <div class="sa-timeline-labels">
                    <span id="sa-timeline-start">0.00s</span>
                    <span id="sa-timeline-end">0.00s</span>
                  </div>
                </div>
                <span class="sa-transport-time" id="sa-transport-time">No clip selected</span>
              </div>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card" id="sa-clips-panel"
               data-layout-editable data-layout-lock-children
               data-layout-id="sa-clips-panel" data-layout-name="Animation Clips">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.play)} Animation Clips</span>
            </div>

            <div class="sa-search">
              ${wbIcon(WB_ICONS.search)}
              <input type="text" id="sa-search" placeholder="Search clips by name…" aria-label="Search clips" />
            </div>

            <div class="ab-wb__grid-3 sa-filters" role="group" aria-label="Filter clips">
              <button class="ab-wb__chip sa-seg-btn is-active" data-filter="all" type="button">All</button>
              <button class="ab-wb__chip sa-seg-btn" data-filter="keep" type="button">Keep</button>
              <button class="ab-wb__chip sa-seg-btn" data-filter="remove" type="button">Remove</button>
            </div>

            <div class="sa-clip-list ab-wb__scroll" id="sa-clip-list">
              <p class="sa-clip-empty">Upload a model to see its animation clips.</p>
            </div>
          </div>

          <div class="ab-wb__card hidden" id="sa-details-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.sliders)} <span id="sa-details-title">Clip Details</span></span>
            </div>
            <div class="sa-details-grid" id="sa-details-grid"></div>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="sa-results">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Strip Results</span>
              <span class="ab-wb__val-badge ab-wb__kv-v--emerald"><span id="sa-headline-num">—</span> removed</span>
            </div>
            <div id="sa-result-rows"></div>

            <div class="sa-pill-list" id="sa-removed-list"></div>
            <div class="sa-pill-list" id="sa-preserved-list"></div>

            <div class="sa-validation" id="sa-validation"></div>
            <div class="sa-warnings" id="sa-warnings"></div>

            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="sa-download" type="button">
              ${wbIcon(WB_ICONS.download)} Download Cleaned GLB
            </button>
            <button class="ab-wb__btn ab-wb__btn--block" id="sa-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Quick Strip</span>
          <span class="ab-wb__bottom-sub" id="sa-bottom-meta">Load a model to inspect clips</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll" id="sa-bottom-strip">
          <button type="button" class="ab-wb__strip-card" data-bottom-action="keep-all">
            <span class="ab-wb__strip-title">Keep All</span>
            <span class="ab-wb__strip-meta">Preserve every clip</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-bottom-action="remove-empty">
            <span class="ab-wb__strip-title">Mark Empty</span>
            <span class="ab-wb__strip-meta">Flag 0-keyframe clips</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-bottom-action="invert">
            <span class="ab-wb__strip-title">Invert Marks</span>
            <span class="ab-wb__strip-meta">Flip keep &amp; remove</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-bottom-action="remove-all">
            <span class="ab-wb__strip-title">Strip All</span>
            <span class="ab-wb__strip-meta">Keep rig &amp; mesh only</span>
          </button>
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="sa-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export GLB
            </button>
            <span class="ab-wb__ready-tag" id="sa-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
