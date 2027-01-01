import { REDUCTION_PRESETS } from './presets.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function reducePolysMarkup() {
  const presets = Object.values(REDUCTION_PRESETS);

  return `
    <div class="rp-page ab-wb" id="rp-workbench">
      ${wbHeader({
        title: 'POLYGON REDUCER',
        subtitle: 'ASSETBENCH.CO.UK · DECIMATE · SIMPLIFY · COMPARE · EXPORT',
        actionId: 'rp-header-export',
        actionLabel: 'Export GLB',
        statusId: 'rp-header-status',
        statusText: 'Meshoptimizer · Browser-only',
        disabled: true,
      })}

      ${wbPipeline([
        { num: 1, label: 'Load GLB', active: true, attrs: 'data-wb-step="load"' },
        { num: 2, label: 'Preset & Target', attrs: 'data-wb-step="target"' },
        { num: 3, label: 'Simplify Mesh', attrs: 'data-wb-step="run"' },
        { num: 4, label: 'Compare 3D', attrs: 'data-wb-step="compare"' },
        { num: 5, label: 'Export GLB', attrs: 'data-wb-step="export"' },
      ], 'Polygon Reducer pipeline')}

      <div class="ab-wb__notice hidden" id="rp-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="rp-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="rp-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Asset GLB</span>
              <span class="ab-wb__check-badge" id="rp-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb" id="rp-file-thumb">${wbIcon(WB_ICONS.box)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="rp-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="rp-file-sub">Drop GLB / FBX / OBJ</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="rp-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="rp-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="rp-file" accept=".glb,.gltf,.fbx,.obj,.mtl,.zip,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="rp-reduction-panel"
               data-layout-editable data-layout-lock-children
               data-layout-id="rp-reduction-panel" data-layout-name="Reduction Settings">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Simplifier Tools</span>
            </div>

            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg rp-cta" id="rp-run" type="button" disabled>
              ${wbIcon(WB_ICONS.layers)}
              <span id="rp-run-label">Polygon Reducer</span>
            </button>

            <div class="ab-wb__progress hidden" id="rp-progress">
              <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="rp-progress-fill" style="width:0%"></div></div>
              <div class="ab-wb__progress-label">
                <span id="rp-progress-stage">Analysing model</span>
                <span id="rp-progress-pct">0%</span>
              </div>
            </div>

            <div class="ab-wb__grid-2 rp-presets" id="rp-presets" role="radiogroup" aria-label="Reduction preset">
              ${presets
                .map(
                  (p) => `
                <button class="ab-wb__chip rp-preset${p.id === 'medium' ? ' selected' : ''}" data-preset="${p.id}"
                        role="radio" aria-checked="${p.id === 'medium'}" type="button">
                  <span class="rp-preset-name">${p.label}</span>
                  <span class="ab-wb__chip-sub rp-preset-blurb">${p.blurb}</span>
                </button>`
                )
                .join('')}
            </div>

            <div class="ab-wb__grid-2 rp-mode-switch" role="group" aria-label="Target mode">
              <button class="ab-wb__chip rp-seg-btn is-active" data-mode="percent" type="button">Percentage</button>
              <button class="ab-wb__chip rp-seg-btn" data-mode="triangles" type="button">Tri Target</button>
            </div>

            <div class="ab-wb__kv-list" id="rp-target-preview">
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Original Tris</span>
                <span class="ab-wb__kv-v" id="rp-before-tris">—</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Target Tris (est.)</span>
                <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="rp-target-tris-out">—</span>
              </div>
              <div class="rp-density-mini">
                <canvas class="rp-density" id="rp-density-before" width="110" height="40"></canvas>
                <canvas class="rp-density" id="rp-density-after" width="110" height="40"></canvas>
              </div>
            </div>
          </div>

          <div class="ab-wb__card hidden" id="rp-model-check">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="rp-check-list" id="rp-check-list"></ul>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage rp-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="rp-stage-panel" data-layout-name="Polygon Reducer Viewport">
          <div class="ab-wb__drop rp-dropzone" id="rp-dropzone" tabindex="0" role="button" aria-label="Upload a 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your 3D model</p>
            <p class="ab-wb__drop-sub">Accepts GLB · glTF · FBX · OBJ (+ .mtl &amp; textures / .zip) · Max 500MB</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="rp-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="rp-stage hidden" id="rp-stage">
            <!-- Top Floating Viewport Toolbar -->
            <div class="ab-wb__vbar">
              <div class="rp-seg-inline" role="group" aria-label="Display mode">
                <button class="ab-wb__vbtn rp-seg-btn is-active" data-shade="solid" type="button">Solid</button>
                <button class="ab-wb__vbtn rp-seg-btn" data-shade="both" type="button">Solid + Wire</button>
                <button class="ab-wb__vbtn rp-seg-btn" data-shade="wireframe" type="button">Wireframe</button>
              </div>
              <span class="ab-wb__vsep hidden" id="rp-compare-sep"></span>
              <div class="rp-seg-inline hidden" id="rp-compare-seg" role="group" aria-label="Comparison mode">
                <button class="ab-wb__vbtn rp-seg-btn is-active" data-compare="original" type="button">Original</button>
                <button class="ab-wb__vbtn rp-seg-btn" data-compare="reduced" type="button">Reduced</button>
                <button class="ab-wb__vbtn rp-seg-btn" data-compare="side" type="button">Side by side</button>
                <button class="ab-wb__vbtn rp-seg-btn" data-compare="split" type="button">Split</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="rp-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="rp-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <!-- Live 3D Viewports -->
            <div class="rp-viewports" id="rp-viewports" data-layout="single">
              <div class="rp-viewport" id="rp-viewport-original">
                <div class="rp-viewport-tag">Original</div>
              </div>
              <div class="rp-viewport" id="rp-viewport-reduced">
                <div class="rp-viewport-tag is-accent">Reduced</div>
              </div>
              <div class="rp-split-handle" id="rp-split-handle" hidden>
                <span></span>
              </div>
            </div>

            <!-- Bottom Floating Telemetry Pill -->
            <div class="ab-wb__vfoot rp-hud" id="rp-hud">
              <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
              <span class="ab-wb__val-badge" id="rp-hud-title">ORIGINAL</span>
              <dl class="rp-hud-stats" id="rp-hud-stats"></dl>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Target Geometry</span>
            </div>

            <div id="rp-percent-mode">
              <div class="ab-wb__slider-head">
                <span>Geometry to keep</span>
                <span class="ab-wb__val-badge" id="rp-keep-value">50%</span>
              </div>
              <input class="rp-slider" type="range" id="rp-keep" min="10" max="100" step="1" value="50"
                     aria-label="Percentage of original geometry to keep" />
              <div class="ab-wb__scale-row"><span>10% (most removed)</span><span>100% (all kept)</span></div>
              <p class="ab-wb__note" style="margin-top:6px">
                <span id="rp-keep-explain">50% keeps half the triangles.</span>
              </p>
            </div>

            <div id="rp-triangle-mode" hidden>
              <div class="ab-wb__slider-head" style="margin-bottom:6px">
                <span>Target triangles</span>
              </div>
              <input type="number" id="rp-target-tris" min="1" step="1000" value="50000" />
              <div class="ab-wb__grid-2" style="margin-top:8px">
                ${[100000, 50000, 25000, 10000]
                  .map((n) => `<button class="ab-wb__chip rp-chip" data-target="${n}" type="button">${n.toLocaleString()}</button>`)
                  .join('')}
              </div>
              <p class="ab-wb__note" id="rp-target-note" style="margin-top:6px">
                Topology &amp; error tolerance determine exact collapse count.
              </p>
            </div>
          </div>

          <div class="ab-wb__card">
            <button class="ab-wb__fold-btn rp-advanced-toggle" id="rp-adv-toggle" type="button" aria-expanded="false" aria-controls="rp-adv-body">
              <span>Advanced &amp; Preservation</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>
            <div class="rp-advanced-body hidden" id="rp-adv-body"></div>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="rp-results">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Reduction Results</span>
              <span class="ab-wb__val-badge ab-wb__kv-v--emerald" id="rp-headline-num">—</span>
            </div>
            <div id="rp-result-rows"></div>
            <div class="rp-validation" id="rp-validation"></div>
            <div class="rp-warnings" id="rp-warnings"></div>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="rp-download" type="button">
              ${wbIcon(WB_ICONS.download)} Download Reduced GLB
            </button>
            <button class="ab-wb__btn ab-wb__btn--block" id="rp-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>

          <div class="ab-wb__card hidden" id="rp-breakdown-panel">
            <button class="ab-wb__fold-btn rp-breakdown-toggle" id="rp-breakdown-toggle" type="button"
                    aria-expanded="false" aria-controls="rp-breakdown-body">
              <span>Mesh Breakdown</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>
            <div class="hidden" id="rp-breakdown-body">
              <div class="ab-wb__table-wrap">
                <table class="ab-wb__table rp-table">
                  <thead>
                    <tr><th>Mesh</th><th>Orig</th><th>Red</th><th>Diff</th><th>Status</th></tr>
                  </thead>
                  <tbody id="rp-breakdown-rows"></tbody>
                </table>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Quick Presets</span>
          <span class="ab-wb__bottom-sub" id="rp-bottom-meta">Select a preset or drag slider</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll" id="rp-bottom-strip">
          ${presets
            .filter((p) => p.keep !== null)
            .map(
              (p) => `
            <button type="button" class="ab-wb__strip-card${p.id === 'medium' ? ' is-active' : ''}" data-bottom-preset="${p.id}">
              <span class="ab-wb__strip-title">${p.label}</span>
              <span class="ab-wb__strip-meta">${Math.round(p.keep * 100)}% keep · ${p.blurb}</span>
            </button>`
            )
            .join('')}
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="rp-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export GLB
            </button>
            <span class="ab-wb__ready-tag" id="rp-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
