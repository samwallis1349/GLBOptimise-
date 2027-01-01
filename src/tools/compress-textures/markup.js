import { RESOLUTION_PRESETS, RESOLUTION_ORDER, FORMATS } from './presets.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function compressTexturesMarkup() {
  const resolutions = RESOLUTION_ORDER.map((id) => RESOLUTION_PRESETS[id]);
  const formats = Object.values(FORMATS);

  return `
    <div class="ct-page ab-wb" id="ct-workbench">
      ${wbHeader({
        title: 'GLB TEXTURE COMPRESSOR',
        subtitle: 'ASSETBENCH.CO.UK · RESIZE · WEBP · JPEG · KTX2 · EXPORT',
        actionId: 'ct-header-export',
        actionLabel: 'Export GLB',
        statusId: 'ct-header-status',
        statusText: 'Channel-Safe Encoder · Browser-only',
        disabled: true,
      })}

      ${wbPipeline([
        { num: 1, label: 'Load GLB', active: true, attrs: 'data-ct-step="load"' },
        { num: 2, label: 'Resolution', attrs: 'data-ct-step="res"' },
        { num: 3, label: 'Format & Quality', attrs: 'data-ct-step="format"' },
        { num: 4, label: 'Compress', attrs: 'data-ct-step="run"' },
        { num: 5, label: 'Export GLB', attrs: 'data-ct-step="export"' },
      ], 'GLB Texture Compressor pipeline')}

      <div class="ab-wb__notice hidden" id="ct-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="ct-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="ct-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Textured GLB</span>
              <span class="ab-wb__check-badge" id="ct-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb">${wbIcon(WB_ICONS.image)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="ct-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="ct-file-sub">Drop GLB / glTF / FBX / OBJ</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="ct-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="ct-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="ct-file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="ct-settings-panel"
               data-layout-editable data-layout-lock-children
               data-layout-id="ct-settings-panel" data-layout-name="Texture Settings">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Texture Tools</span>
            </div>

            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg ct-cta" id="ct-run" type="button" disabled>
              ${wbIcon(WB_ICONS.image)}
              <span id="ct-run-label">GLB Texture Compressor</span>
            </button>

            <div class="ab-wb__progress hidden" id="ct-progress">
              <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="ct-progress-fill" style="width:0%"></div></div>
              <div class="ab-wb__progress-label">
                <span id="ct-progress-stage">Analysing</span>
                <span id="ct-progress-pct">0%</span>
              </div>
            </div>

            <span class="ab-wb__card-title" style="font-size:11px;color:#cbd5e1;">Max Resolution</span>
            <div class="ab-wb__grid-2 ct-res-row" id="ct-resolutions" role="radiogroup" aria-label="Maximum texture resolution">
              ${resolutions
                .map(
                  (p) => `
                <button class="ab-wb__chip ct-res${p.id === '1024' ? ' selected' : ''}" data-res="${p.id}"
                        role="radio" aria-checked="${p.id === '1024'}" type="button">
                  <span class="ct-res-name">${p.label}</span>
                  <span class="ab-wb__chip-sub ct-res-blurb">${p.blurb}</span>
                </button>`
                )
                .join('')}
            </div>

            <span class="ab-wb__card-title" style="font-size:11px;color:#cbd5e1;">Output Format</span>
            <div class="ab-wb__grid-2 ct-format-row" id="ct-formats" role="radiogroup" aria-label="Output format">
              ${formats
                .map(
                  (f) => `
                <button class="ab-wb__chip ct-format${f.id === 'webp' ? ' selected' : ''}" data-format="${f.id}"
                        role="radio" aria-checked="${f.id === 'webp'}" type="button">
                  <span class="ct-format-name">${f.label}</span>
                  <span class="ab-wb__chip-sub ct-format-blurb">${f.blurb}</span>
                </button>`
                )
                .join('')}
            </div>
            <p class="ab-wb__note" id="ct-format-note"></p>
          </div>

          <div class="ab-wb__card hidden" id="ct-check">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="ct-check-list" id="ct-check-list"></ul>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage ct-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="ct-stage-panel" data-layout-name="Texture Viewport">
          <div class="ab-wb__drop ct-dropzone" id="ct-dropzone" tabindex="0" role="button" aria-label="Upload a 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your textured 3D model</p>
            <p class="ab-wb__drop-sub">Accepts GLB · glTF · FBX · OBJ (+ .mtl &amp; textures / .zip) · Max 500MB</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="ct-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="ct-stage hidden" id="ct-stage">
            <div class="ab-wb__vbar">
              <div class="ct-seg-inline hidden" id="ct-compare-seg" role="group" aria-label="Comparison mode">
                <button class="ab-wb__vbtn ct-seg-btn is-active" data-compare="original" type="button">Original</button>
                <button class="ab-wb__vbtn ct-seg-btn" data-compare="compressed" type="button">Compressed</button>
                <button class="ab-wb__vbtn ct-seg-btn" data-compare="side" type="button">Side by side</button>
                <button class="ab-wb__vbtn ct-seg-btn" data-compare="split" type="button">Split</button>
              </div>
              <span class="ab-wb__vsep hidden" id="ct-compare-sep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="ct-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="ct-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <div class="ct-viewports" id="ct-viewports" data-layout="single">
              <div class="ct-viewport" id="ct-viewport-original">
                <div class="ct-viewport-tag">Original</div>
              </div>
              <div class="ct-viewport" id="ct-viewport-compressed">
                <div class="ct-viewport-tag is-accent">Compressed</div>
              </div>
              <div class="ct-split-handle" id="ct-split-handle" hidden><span></span></div>
            </div>

            <div class="ab-wb__vfoot ct-hud" id="ct-hud">
              <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
              <span class="ab-wb__val-badge" id="ct-hud-title">ORIGINAL</span>
              <dl class="ct-hud-stats" id="ct-hud-stats"></dl>
            </div>
          </div>

          <div class="ct-inspector hidden" id="ct-inspector">
            <div class="ct-inspector-head">
              <h3 class="ct-inspector-title" id="ct-inspector-title">Texture Inspector</h3>
              <div class="ct-seg-inline" role="group" aria-label="Texture zoom">
                <button class="ab-wb__vbtn ct-seg-btn is-active" data-zoom="fit" type="button">Fit</button>
                <button class="ab-wb__vbtn ct-seg-btn" data-zoom="1" type="button">1:1</button>
                <button class="ab-wb__vbtn ct-seg-btn" data-zoom="4" type="button">4×</button>
              </div>
            </div>
            <div class="ct-inspector-pair">
              <figure class="ct-inspector-fig">
                <div class="ct-canvas-wrap"><canvas id="ct-canvas-before"></canvas></div>
                <figcaption id="ct-cap-before">—</figcaption>
              </figure>
              <figure class="ct-inspector-fig">
                <div class="ct-canvas-wrap"><canvas id="ct-canvas-after"></canvas></div>
                <figcaption id="ct-cap-after">Not compressed yet</figcaption>
              </figure>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Compression Precision</span>
            </div>

            <div class="ct-quality" id="ct-quality">
              <div class="ab-wb__slider-head">
                <span>Encoder Quality</span>
                <span class="ab-wb__val-badge" id="ct-quality-value">82</span>
              </div>
              <input class="ct-slider" type="range" id="ct-quality-input" min="40" max="100" step="1" value="82"
                     aria-label="Lossy compression quality" />
              <div class="ab-wb__scale-row"><span>40 (smallest)</span><span>100 (best)</span></div>
            </div>

            <div class="ab-wb__kv-list" id="ct-estimate">
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Textures Now</span>
                <span class="ab-wb__kv-v" id="ct-est-before">—</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Pixels After (exact)</span>
                <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="ct-est-after">—</span>
              </div>
            </div>
          </div>

          <div class="ab-wb__card">
            <button class="ab-wb__fold-btn ct-advanced-toggle" id="ct-adv-toggle" type="button" aria-expanded="false" aria-controls="ct-adv-body">
              <span>Channel Protection &amp; Advanced</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>
            <div class="ct-advanced-body hidden" id="ct-adv-body"></div>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="ct-results">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Compression Results</span>
              <span class="ab-wb__val-badge ab-wb__kv-v--emerald" id="ct-headline-num">—</span>
            </div>
            <div id="ct-result-rows"></div>
            <div class="ct-validation" id="ct-validation"></div>
            <div class="ct-warnings" id="ct-warnings"></div>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="ct-download" type="button">
              ${wbIcon(WB_ICONS.download)} Download Compressed GLB
            </button>
            <button class="ab-wb__btn ab-wb__btn--block" id="ct-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>

          <div class="ab-wb__card hidden" id="ct-table-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Embedded Textures</span>
            </div>
            <div class="ab-wb__table-wrap">
              <table class="ab-wb__table ct-table">
                <thead>
                  <tr><th>Texture</th><th>Role</th><th>Size</th><th>Bytes</th><th>Override</th><th>Result</th></tr>
                </thead>
                <tbody id="ct-table-rows"></tbody>
              </table>
            </div>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Resolution Caps</span>
          <span class="ab-wb__bottom-sub" id="ct-bottom-meta">1024px · WebP · Q82</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll">
          ${resolutions
            .map(
              (p) => `
            <button type="button" class="ab-wb__strip-card${p.id === '1024' ? ' is-active' : ''}" data-ct-bottom-res="${p.id}">
              <span class="ab-wb__strip-title">${p.label}</span>
              <span class="ab-wb__strip-meta">${p.blurb}</span>
            </button>`
            )
            .join('')}
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="ct-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export GLB
            </button>
            <span class="ab-wb__ready-tag" id="ct-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
