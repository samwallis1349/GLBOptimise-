import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function generateLodsMarkup() {
  return `
    <div class="gl-page ab-wb" id="gl-workbench">
      ${wbHeader({
        title: 'GENERATE LODS',
        subtitle: 'ASSETBENCH.CO.UK · LOD0 · LOD1 · LOD2 · LOD3 · EXPORT ZIP',
        actionId: 'gl-header-export',
        actionLabel: 'Export ZIP',
        statusId: 'gl-header-status',
        statusText: 'Independent Source Chains · Browser-only',
        disabled: true,
      })}

      ${wbPipeline([
        { num: 1, label: 'Load GLB', active: true, attrs: 'data-gl-step="load"' },
        { num: 2, label: 'LOD Chain', attrs: 'data-gl-step="chain"' },
        { num: 3, label: 'Generate', attrs: 'data-gl-step="run"' },
        { num: 4, label: 'Compare LODs', attrs: 'data-gl-step="compare"' },
        { num: 5, label: 'Export ZIP', attrs: 'data-gl-step="export"' },
      ], 'Generate LODs pipeline')}

      <div class="ab-wb__notice hidden" id="gl-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="gl-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="gl-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Asset GLB</span>
              <span class="ab-wb__check-badge" id="gl-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb">${wbIcon(WB_ICONS.layers)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="gl-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="gl-file-sub">Drop GLB / glTF / FBX / OBJ</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="gl-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="gl-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="gl-file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="gl-chain-panel"
               data-layout-editable data-layout-lock-children
               data-layout-id="gl-chain-panel" data-layout-name="LOD Chain Settings">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} LOD Chain Tools</span>
            </div>

            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg gl-cta" id="gl-run" type="button" disabled>
              ${wbIcon(WB_ICONS.layers)}
              <span id="gl-run-label">Generate LODs</span>
            </button>

            <div class="ab-wb__progress hidden" id="gl-progress">
              <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="gl-progress-fill" style="width:0%"></div></div>
              <div class="ab-wb__progress-label">
                <span id="gl-progress-stage">Analysing model</span>
                <span id="gl-progress-pct">0%</span>
              </div>
            </div>

            <div class="gl-presets" id="gl-presets" role="radiogroup" aria-label="LOD chain preset"></div>

            <button class="ab-wb__btn ab-wb__btn--block gl-add-level" id="gl-add-level" type="button">
              + Add LOD Level
            </button>
          </div>

          <div class="ab-wb__card hidden" id="gl-model-check">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="gl-check-list" id="gl-check-list"></ul>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage gl-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="gl-stage-panel" data-layout-name="Generate LODs Viewport">
          <div class="ab-wb__drop gl-dropzone" id="gl-dropzone" tabindex="0" role="button" aria-label="Upload a 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your 3D model</p>
            <p class="ab-wb__drop-sub">Accepts GLB · glTF · FBX · OBJ (+ .mtl &amp; textures / .zip) · Max 500MB</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="gl-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="gl-stage hidden" id="gl-stage">
            <div class="ab-wb__vbar">
              <div class="gl-seg-inline" role="group" aria-label="Display mode">
                <button class="ab-wb__vbtn gl-seg-btn is-active" data-shade="solid" type="button">Solid</button>
                <button class="ab-wb__vbtn gl-seg-btn" data-shade="both" type="button">Solid + Wire</button>
                <button class="ab-wb__vbtn gl-seg-btn" data-shade="wireframe" type="button">Wireframe</button>
              </div>
              <span class="ab-wb__vsep hidden" id="gl-compare-sep"></span>
              <div class="gl-seg-inline hidden" id="gl-compare-seg" role="group" aria-label="Comparison mode">
                <button class="ab-wb__vbtn gl-seg-btn is-active" data-compare="original" type="button">Original</button>
                <button class="ab-wb__vbtn gl-seg-btn" data-compare="lod" type="button">Selected LOD</button>
                <button class="ab-wb__vbtn gl-seg-btn" data-compare="side" type="button">Side by side</button>
                <button class="ab-wb__vbtn gl-seg-btn" data-compare="split" type="button">Split</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="gl-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="gl-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <div class="gl-viewports" id="gl-viewports" data-layout="single">
              <div class="gl-viewport" id="gl-viewport-original">
                <div class="gl-viewport-tag">Original</div>
              </div>
              <div class="gl-viewport" id="gl-viewport-lod">
                <div class="gl-viewport-tag is-accent" id="gl-viewport-lod-tag">LOD</div>
              </div>
              <div class="gl-split-handle" id="gl-split-handle" hidden>
                <span></span>
              </div>
            </div>

            <div class="ab-wb__vfoot gl-hud" id="gl-hud">
              <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
              <span class="ab-wb__val-badge" id="gl-hud-title">ORIGINAL</span>
              <dl class="gl-hud-stats" id="gl-hud-stats"></dl>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Level Targets</span>
            </div>
            <div class="gl-levels" id="gl-levels"></div>
          </div>

          <div class="ab-wb__card gl-distance-panel" id="gl-distance-panel" hidden>
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.sliders)} Switch Distances</span>
            </div>
            <ul class="gl-distance-list" id="gl-distance-list"></ul>
            <p class="ab-wb__note">Estimated from bounding radius as a starting point per engine.</p>
          </div>

          <div class="ab-wb__card">
            <button class="ab-wb__fold-btn gl-advanced-toggle" id="gl-adv-toggle" type="button" aria-expanded="false" aria-controls="gl-adv-body">
              <span>Advanced &amp; Preservation</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>
            <div class="gl-advanced-body hidden" id="gl-adv-body"></div>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="gl-results">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} LOD Chain Results</span>
              <span class="ab-wb__val-badge ab-wb__kv-v--emerald" id="gl-headline-num">—</span>
            </div>
            <div class="ab-wb__table-wrap">
              <table class="ab-wb__table gl-table">
                <thead>
                  <tr><th>LOD</th><th>Tris</th><th>Diff</th><th>Size</th><th>OK</th><th></th></tr>
                </thead>
                <tbody id="gl-result-rows"></tbody>
              </table>
            </div>
            <div class="gl-warnings" id="gl-warnings"></div>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="gl-download-all" type="button">
              ${wbIcon(WB_ICONS.download)} Download All (.zip)
            </button>
            <button class="ab-wb__btn ab-wb__btn--block" id="gl-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>

          <div class="ab-wb__card hidden" id="gl-breakdown-panel">
            <button class="ab-wb__fold-btn gl-breakdown-toggle" id="gl-breakdown-toggle" type="button"
                    aria-expanded="false" aria-controls="gl-breakdown-body">
              <span>Mesh Breakdown</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>
            <div class="hidden" id="gl-breakdown-body">
              <label style="display:flex;align-items:center;gap:8px;margin:6px 0;font-size:11px;color:#94a3b8;">
                <span>Level</span>
                <select id="gl-breakdown-level"></select>
              </label>
              <div class="ab-wb__table-wrap">
                <table class="ab-wb__table gl-table">
                  <thead>
                    <tr><th>Mesh</th><th>Orig</th><th>LOD</th><th>Diff</th><th>OK</th></tr>
                  </thead>
                  <tbody id="gl-breakdown-rows"></tbody>
                </table>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Generated LOD Levels</span>
          <span class="ab-wb__bottom-sub" id="gl-bottom-meta">Run Generate LODs to compare</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll">
          <div class="gl-lod-tabs hidden" id="gl-lod-tabs" role="tablist" aria-label="LOD level"></div>
          <span class="ab-wb__note" id="gl-lod-placeholder">LOD0 · LOD1 · LOD2 preview strip will appear here after generation</span>
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="gl-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export ZIP
            </button>
            <span class="ab-wb__ready-tag" id="gl-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
