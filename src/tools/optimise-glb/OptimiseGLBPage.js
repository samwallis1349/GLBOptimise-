import { HARD_FILE_LIMIT } from './config/limits.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

/**
 * Optimise GLB Studio Workbench (Simple Physics 3-column layout).
 * Preserves every existing DOM id and data-pipe-* hook for all sub-panels.
 */
export function OptimiseGLBPage() {
  const page = document.createElement('div');
  page.className = 'og-page ab-wb';
  page.id = 'og-workbench';

  const maxSizeMb = Math.round(HARD_FILE_LIMIT / 1024 / 1024);

  page.innerHTML = `
    ${wbHeader({
      title: 'GLB COMPRESSOR',
      subtitle: 'ASSETBENCH.CO.UK · DECIMATE · KTX2 · ATLAS · LODS · EXPORT',
      actionId: 'og-header-export',
      actionLabel: 'Export GLB',
      statusId: 'og-header-status',
      statusText: 'Environment Pipeline · Browser-only',
      disabled: true,
    })}

    ${wbPipeline([
      { num: 1, label: 'Source GLB', active: true, attrs: 'data-og-step="source"' },
      { num: 2, label: 'Geometry', attrs: 'data-og-step="geometry"' },
      { num: 3, label: 'Textures', attrs: 'data-og-step="textures"' },
      { num: 4, label: 'Materials', attrs: 'data-og-step="materials"' },
      { num: 5, label: 'Performance', attrs: 'data-og-step="performance"' },
      { num: 6, label: 'Export GLB', attrs: 'data-og-step="output"' },
    ], 'GLB Compressor pipeline')}

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
        <div class="ab-wb__card" id="upload-panel" data-layout-editable data-layout-id="upload-panel" data-layout-name="Upload Panel" data-layout-lock-children>
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source GLB Assets</span>
            <span class="ab-wb__check-badge" id="og-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>

          <div class="dropzone og-drop-compact" id="dropzone" tabindex="0" role="button" aria-label="Upload GLB files">
            <p class="dropzone-title" id="dropzone-title">Drop GLB / glTF / FBX / OBJ</p>
            <p class="dropzone-hint" id="dropzone-hint">Max ${maxSizeMb}MB each · multi-file batch</p>
            <button class="ab-wb__btn ab-wb__btn--block" id="choose-file-btn" type="button">
              ${wbIcon(WB_ICONS.upload)}
              <span id="choose-file-btn-label">Load GLB Files</span>
            </button>
            <input type="file" id="file-input" accept=".glb,model/gltf-binary" multiple class="visually-hidden" />
          </div>

          <div class="file-queue hidden" id="file-queue" data-layout-editable data-layout-id="file-queue-panel" data-layout-name="File Queue" data-layout-lock-children>
            <div class="queue-summary">
              <span id="queue-summary-text">0 FILES · 0 MB</span>
              <button class="ab-wb__btn" id="clear-all-btn" type="button" style="padding:2px 8px;font-size:10.5px;">Clear</button>
            </div>
            <div class="file-queue-list" id="file-queue-list"></div>
          </div>
        </div>

        <div class="ab-wb__card ab-wb__card--amber" id="preset-panel" data-layout-editable data-layout-id="preset-panel" data-layout-name="Preset Panel" data-layout-lock-children>
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Optimisation Tools</span>
          </div>

          <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg" id="optimise-btn" type="button" disabled>
            ${wbIcon(WB_ICONS.layers)}
            <span id="optimise-btn-label">GLB Compressor</span>
          </button>

          <div class="ab-wb__progress hidden" id="progress-panel">
            <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="progress-fill" style="width: 0%"></div></div>
            <div class="ab-wb__progress-label">
              <span id="progress-stage-text">Analysing…</span>
              <span id="progress-percent-text">0%</span>
            </div>
          </div>

          <div class="ab-wb__grid-2 preset-options" id="preset-options" role="radiogroup" aria-label="Optimisation preset">
            <button class="ab-wb__chip preset-option selected" data-preset="environment" role="radio" aria-checked="true" type="button">
              <span class="preset-option-name">Environment</span>
              <span class="ab-wb__chip-sub preset-option-desc">LODs · KTX2</span>
            </button>
            <button class="ab-wb__chip preset-option" data-preset="safe" role="radio" aria-checked="false" type="button">
              <span class="preset-option-name">Safe</span>
              <span class="ab-wb__chip-sub preset-option-desc">High quality</span>
            </button>
            <button class="ab-wb__chip preset-option" data-preset="gameReady" role="radio" aria-checked="false" type="button">
              <span class="preset-option-name">Game Ready</span>
              <span class="ab-wb__chip-sub preset-option-desc">Balanced WebP</span>
            </button>
            <button class="ab-wb__chip preset-option" data-preset="tiny" role="radio" aria-checked="false" type="button">
              <span class="preset-option-name">Tiny</span>
              <span class="ab-wb__chip-sub preset-option-desc">Smallest size</span>
            </button>
          </div>

          <button class="ab-wb__fold-btn advanced-toggle" id="advanced-toggle" type="button" aria-expanded="false" aria-controls="advanced-body">
            <span>Advanced &amp; Colliders</span>
            ${wbIcon(WB_ICONS.chevron)}
          </button>
          <div class="advanced-body hidden" id="advanced-body"></div>
        </div>

        <div class="ab-wb__card model-check hidden" id="model-check" data-layout-editable data-layout-id="model-check-panel" data-layout-name="Model Check Panel" data-layout-lock-children>
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
          </div>
          <div class="model-check-list" id="model-check-list">
            <div class="check-empty">Load a model to see optimisation opportunities.</div>
          </div>
        </div>
      </aside>

      <!-- ======================== CENTER 3D VIEWPORT ======================== -->
      <main class="ab-wb__stage og-stage-dual" id="results-grid">
        <div class="ab-wb__vbar">
          <span class="ab-wb__vbtn is-active">Original vs Optimised</span>
          <span class="ab-wb__vsep"></span>
          <button class="ab-wb__vbtn ab-wb__vbtn--emerald hidden" id="optimised-colliders-toggle" type="button" aria-pressed="true" title="Toggle collider wireframe overlay">Colliders: On</button>
          <span class="ab-wb__val-badge hidden" id="original-size-badge"></span>
          <span class="ab-wb__val-badge ab-wb__kv-v--emerald hidden" id="optimised-size-badge"></span>
        </div>

        <div class="og-dual-viewports">
          <div class="og-vp-pane" data-layout-editable data-layout-id="original-preview-card" data-layout-name="Original Preview Card" data-layout-lock-children>
            <span class="og-vp-tag">Original</span>
            <div class="preview-stage" id="original-preview-stage">
              <div class="preview-empty" id="original-preview-empty">
                ${wbIcon(WB_ICONS.box)}
                <span>Drop or load a GLB model</span>
              </div>
            </div>
            <div class="stat-list og-vp-stats" id="original-stats"></div>
          </div>

          <div class="og-vp-pane" data-layout-editable data-layout-id="image-preview-card" data-layout-name="Image Preview Card" data-layout-lock-children>
            <span class="og-vp-tag is-accent">Optimised Preview</span>
            <div class="preview-stage" id="optimised-preview-stage">
              <div class="preview-empty" id="optimised-preview-empty">
                ${wbIcon(WB_ICONS.sparkles)}
                <span>Click GLB Compressor to preview</span>
              </div>
            </div>
            <div class="stat-list og-vp-stats" id="optimised-stats"></div>
          </div>
        </div>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
        <div class="ab-wb__card ab-wb__card--emerald" id="reduction-panel" data-layout-editable data-layout-id="reduction-card" data-layout-name="Reduction Card" data-layout-lock-children>
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} File Size Reduction</span>
            <span class="ab-wb__val-badge ab-wb__kv-v--emerald reduction-figure is-empty" id="reduction-figure">—</span>
          </div>
          <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="reduction-bar" style="width: 0%"></div></div>
          <div id="reduction-compare"></div>
          <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block hidden" id="download-btn" type="button">
            ${wbIcon(WB_ICONS.download)} Download Optimised GLB
          </button>
          <button class="ab-wb__btn ab-wb__btn--block hidden" id="download-pack-btn" type="button">
            ${wbIcon(WB_ICONS.layers)} Download Modular Pack (.zip)
          </button>
        </div>

        <div class="ab-wb__card og-pipeline" id="env-pipeline" aria-label="AssetBench environment pipeline">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Pipeline Stages</span>
          </div>
          <div class="ogp-source" data-pipe-src>
            <strong>Original GLB assets</strong>
            <span>High-quality source models</span>
          </div>
          <div class="ogp-stack">
            <div class="ogp-card" data-pipe-stage="geometry" data-status="waiting">
              <div class="ogp-card-head">
                <h3>1. Geometry</h3>
                <span class="ogp-badge" data-pipe-badge data-status="waiting">Ready</span>
              </div>
              <p data-pipe-desc>Decimation, cleanup, LOD generation</p>
            </div>
            <div class="ogp-card" data-pipe-stage="textures" data-status="waiting">
              <div class="ogp-card-head">
                <h3>2. Textures</h3>
                <span class="ogp-badge" data-pipe-badge data-status="waiting">Ready</span>
              </div>
              <p data-pipe-desc>Repacking, resizing, KTX2</p>
            </div>
            <div class="ogp-card" data-pipe-stage="materials" data-status="waiting">
              <div class="ogp-card-head">
                <h3>3. Materials</h3>
                <span class="ogp-badge" data-pipe-badge data-status="waiting">Ready</span>
              </div>
              <p data-pipe-desc>Atlases and shared materials</p>
            </div>
            <div class="ogp-card" data-pipe-stage="performance" data-status="waiting">
              <div class="ogp-card-head">
                <h3>4. Performance</h3>
                <span class="ogp-badge" data-pipe-badge data-status="waiting">Ready</span>
              </div>
              <p data-pipe-desc>Triangles, draw calls, VRAM &amp; size</p>
              <div class="ogp-metrics" data-pipe-perf hidden></div>
            </div>
          </div>
          <div class="ogp-output" data-pipe-stage="output" data-status="waiting">
            <div class="ogp-card-head">
              <h3>Final Output</h3>
              <span class="ogp-final-pill">GLB / ZIP</span>
            </div>
            <p data-pipe-out-sub>Ready for Three.js, desktop and mobile</p>
            <div class="ogp-readiness" data-pipe-readiness hidden></div>
            <div class="ogp-actions" data-pipe-actions hidden>
              <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" type="button" data-pipe-dl="glb">Download Optimised GLB</button>
              <button class="ab-wb__btn ab-wb__btn--block" type="button" data-pipe-dl="pack" hidden>Download Modular Pack (.zip)</button>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Optimisation Presets</span>
        <span class="ab-wb__bottom-sub" id="og-bottom-meta">Environment Pipeline active</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        <button type="button" class="ab-wb__strip-card is-active" data-og-bottom-preset="environment">
          <span class="ab-wb__strip-title">Environment</span>
          <span class="ab-wb__strip-meta">LODs · KTX2 · Atlas</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-og-bottom-preset="safe">
          <span class="ab-wb__strip-title">Safe</span>
          <span class="ab-wb__strip-meta">Lossless quality</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-og-bottom-preset="gameReady">
          <span class="ab-wb__strip-title">Game Ready</span>
          <span class="ab-wb__strip-meta">Balanced WebP</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-og-bottom-preset="tiny">
          <span class="ab-wb__strip-title">Tiny</span>
          <span class="ab-wb__strip-meta">Max compression</span>
        </button>
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button class="ab-wb__btn ab-wb__btn--amber" id="og-bottom-export" type="button" disabled>
            ${wbIcon(WB_ICONS.download)} Export GLB
          </button>
          <span class="ab-wb__ready-tag" id="og-bottom-ready">Load a model to begin</span>
        </div>
      </div>
    </footer>
  `;

  return page;
}
