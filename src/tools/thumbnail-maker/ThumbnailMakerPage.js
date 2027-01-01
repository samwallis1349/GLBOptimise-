import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function ThumbnailMakerPage() {
  const page = document.createElement('div');
  page.className = 'tm-page';

  page.innerHTML = `
    <div class="ab-wb tm-workbench" id="tm-workbench">
      ${wbHeader({
        title: '3D THUMBNAIL GENERATOR',
        subtitle: 'ASSETBENCH.CO.UK · STAGE · FRAME · LIGHT · BATCH · EXPORT PNG',
        actionId: 'tm-header-download',
        actionLabel: 'Download PNG',
        statusId: 'tm-header-status',
        statusText: '100% Local WebGL · No Watermark',
        disabled: true,
      })}

      ${wbPipeline(
        [
          { num: 1, label: 'Load 3D Model', active: true, attrs: 'data-tm-step="load"' },
          { num: 2, label: 'Compose & Angle', attrs: 'data-tm-step="compose"' },
          { num: 3, label: 'Lighting & Backdrop', attrs: 'data-tm-step="lighting"' },
          { num: 4, label: 'Export PNG', attrs: 'data-tm-step="export"' },
          { num: 5, label: 'Batch Studio', attrs: 'data-tm-step="batch"' },
        ],
        '3D Thumbnail Generator workflow pipeline'
      )}

      <div id="tm-notice" class="ab-wb__notice tm-notice" role="status" hidden></div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll tm-rail-left">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source 3D Asset</span>
              <span class="ab-wb__check-badge" id="tm-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb" id="tm-file-thumb">${wbIcon(WB_ICONS.image)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="tm-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="tm-file-sub">GLB · glTF · FBX · OBJ</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button id="tm-replace" class="ab-wb__btn ab-wb__btn--amber" type="button">${wbIcon(WB_ICONS.upload)} Load Model</button>
              <button id="tm-reset" class="ab-wb__btn" type="button">${wbIcon(WB_ICONS.reset)} Reset View</button>
            </div>
            <input id="tm-file" type="file" accept=".glb,.gltf,.fbx,.obj,.mtl,.png,.jpg,.jpeg,.webp" multiple hidden>
          </div>

          <div class="ab-wb__card ab-wb__card--amber tm-presets-card" id="tm-presets-host">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Saved Looks</span>
            </div>
          </div>

          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Quick Angles</span>
            </div>
            <div class="ab-wb__grid-2" id="tm-quick-angles" role="group" aria-label="Quick camera angles">
              <button type="button" class="ab-wb__chip is-active" data-tm-angle="three-quarter">
                <span>Three-Quarter</span>
                <span class="ab-wb__chip-sub">Hero 3/4</span>
              </button>
              <button type="button" class="ab-wb__chip" data-tm-angle="front">
                <span>Front</span>
                <span class="ab-wb__chip-sub">Ortho face</span>
              </button>
              <button type="button" class="ab-wb__chip" data-tm-angle="side">
                <span>Side</span>
                <span class="ab-wb__chip-sub">Profile</span>
              </button>
              <button type="button" class="ab-wb__chip" data-tm-angle="back">
                <span>Back</span>
                <span class="ab-wb__chip-sub">Rear view</span>
              </button>
            </div>
          </div>

          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.grid)} Batch &amp; Catalogue</span>
            </div>
            <p class="ab-wb__note">Render up to 200 GLB, FBX or OBJ models with shared lighting into PNG ZIPs, sprite sheets or an offline HTML catalogue.</p>
            <button type="button" class="ab-wb__btn ab-wb__btn--amber-outline ab-wb__btn--block" id="tm-batch-jump">
              ${wbIcon(WB_ICONS.layers)} Open Batch Studio
            </button>
          </div>
        </aside>

        <!-- ======================== CENTER 3D STAGE ======================== -->
        <main class="ab-wb__stage tm-stage">
          <section id="tm-drop" class="ab-wb__drop tm-drop" role="button" tabindex="0" aria-label="Drag and drop 3D models">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your 3D models</p>
            <p class="ab-wb__drop-sub">GLB · glTF · FBX · OBJ (+ .mtl &amp; textures) · or drop up to 200 models for Batch Studio</p>
            <button id="tm-choose" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose Model
            </button>
          </section>

          <section id="tm-workspace" class="tm-workspace" hidden>
            <div class="ab-wb__vbar">
              <div class="tm-vbar-group" role="group" aria-label="Camera angle">
                <button type="button" class="ab-wb__vbtn is-active" data-tm-vbar-angle="three-quarter">3/4</button>
                <button type="button" class="ab-wb__vbtn" data-tm-vbar-angle="front">Front</button>
                <button type="button" class="ab-wb__vbtn" data-tm-vbar-angle="side">Side</button>
                <button type="button" class="ab-wb__vbtn" data-tm-vbar-angle="back">Back</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <div class="tm-vbar-group" role="group" aria-label="Lighting preset">
                <button type="button" class="ab-wb__vbtn is-active" data-tm-vbar-light="studio">Studio</button>
                <button type="button" class="ab-wb__vbtn" data-tm-vbar-light="bright">Bright</button>
                <button type="button" class="ab-wb__vbtn" data-tm-vbar-light="dramatic">Dramatic</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald" id="tm-vbar-grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button type="button" class="ab-wb__vbtn" id="tm-vbar-reset">
                ${wbIcon(WB_ICONS.reset)} Reset
              </button>
            </div>

            <div id="tm-viewer" class="tm-viewer" aria-label="Interactive 3D preview">
              <div id="tm-loading" class="tm-loading">Loading model…</div>
            </div>

            <div class="ab-wb__vfoot">
              <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
              <span class="ab-wb__vfoot-hint">Drag to orbit · Scroll to zoom · Right-drag to pan</span>
              <span class="ab-wb__val-badge" id="tm-vfoot-res">1024 × 1024 PNG</span>
            </div>
          </section>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll tm-controls">
          <fieldset class="ab-wb__card tm-fieldset">
            <legend class="tm-legend">${wbIcon(WB_ICONS.image)} Canvas &amp; Backdrop</legend>
            <label class="tm-field">
              <span>Resolution</span>
              <select id="tm-size">
                <option value="512">512 × 512</option>
                <option value="1024" selected>1024 × 1024</option>
                <option value="2048">2048 × 2048</option>
              </select>
            </label>
            <label class="tm-field">
              <span>Background</span>
              <select id="tm-background-mode">
                <option value="colour">Solid colour</option>
                <option value="transparent">Transparent</option>
                <option value="image">Imported image</option>
              </select>
            </label>
            <label id="tm-colour-field" class="tm-colour-field">
              <span>Colour</span>
              <input id="tm-background" type="color" value="#111318">
              <output id="tm-background-value">#111318</output>
            </label>
            <div id="tm-image-fields" class="tm-image-fields" hidden>
              <label class="tm-field">
                <span>Background image</span>
                <input id="tm-background-file" type="file" accept="image/png,image/jpeg,image/webp">
              </label>
              <label class="tm-range">
                <span class="ab-wb__slider-head">
                  <span>Image opacity</span>
                  <output class="ab-wb__val-badge" id="tm-background-opacity-value">50%</output>
                </span>
                <input id="tm-background-opacity" type="range" min="0" max="1" step="0.01" value="0.5">
              </label>
              <button id="tm-background-remove" class="ab-wb__btn ab-wb__btn--block" type="button">Remove image</button>
              <p class="ab-wb__note tm-tip" id="tm-background-name">PNG, JPG or WebP, up to 20 MB. Image fills the canvas; edges may be cropped. Lower opacity makes the background transparent in PNG exports. Imported images are kept for this session only.</p>
            </div>
          </fieldset>

          <fieldset class="ab-wb__card tm-fieldset">
            <legend class="tm-legend">${wbIcon(WB_ICONS.sliders)} Camera &amp; Lighting</legend>
            <label class="tm-field">
              <span>Camera angle</span>
              <select id="tm-angle">
                <option value="three-quarter">Three-quarter</option>
                <option value="front">Front</option>
                <option value="side">Side</option>
                <option value="back">Back</option>
              </select>
            </label>
            <label class="tm-field">
              <span>Lighting</span>
              <select id="tm-lighting">
                <option value="studio" selected>Studio</option>
                <option value="bright">Bright</option>
                <option value="dramatic">Dramatic</option>
              </select>
            </label>
            <label class="tm-range">
              <span class="ab-wb__slider-head">
                <span>Exposure</span>
                <output class="ab-wb__val-badge" id="tm-exposure-value">1.0</output>
              </span>
              <input id="tm-exposure" type="range" min="0.5" max="2" step="0.1" value="1">
            </label>
            <label class="tm-check">
              <input id="tm-grid" type="checkbox">
              <span>Show ground grid in preview</span>
            </label>
            <label class="tm-check">
              <input id="tm-shadow" type="checkbox">
              <span>Soft ground shadow</span>
            </label>
            <label class="tm-range">
              <span class="ab-wb__slider-head">
                <span>Shadow strength</span>
                <output class="ab-wb__val-badge" id="tm-shadow-strength-value">30%</output>
              </span>
              <input id="tm-shadow-strength" type="range" min="0" max="1" step="0.05" value="0.3">
            </label>
          </fieldset>

          <div class="ab-wb__card ab-wb__card--emerald tm-export-card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.download)} PNG Output</span>
              <span class="ab-wb__val-badge ab-wb__kv-v--emerald">Lossless</span>
            </div>
            <div class="ab-wb__kv-list">
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Resolution</span>
                <span class="ab-wb__kv-v" id="tm-export-res">1024 × 1024 px</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Backdrop</span>
                <span class="ab-wb__kv-v" id="tm-export-bg">Solid #111318</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Lighting</span>
                <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="tm-export-light">Studio · 1.0 EV</span>
              </div>
            </div>
            <button id="tm-download" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg tm-download" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Download PNG
            </button>
            <p class="ab-wb__note tm-tip">Exports the exact angle and zoom shown in the preview.</p>
          </div>

          <div class="ab-wb__card tm-listing">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">Shop Listing Writer</span>
            </div>
            <p class="ab-wb__note">AI looks at the picture and drafts a title, description and tags. Details like triangles are counted from your file.</p>
            <label class="tm-field">
              <span>Hint (optional)</span>
              <input id="tm-listing-hint" type="text" maxlength="200" placeholder="e.g. part of a Viking village set">
            </label>
            <button id="tm-listing-write" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" type="button" disabled>Write from this view</button>
            <button id="tm-listing-pick" class="ab-wb__btn ab-wb__btn--block" type="button">Use a picture instead</button>
            <input id="tm-listing-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
            <p class="ab-wb__note">Sends one small picture and your hint to the AI. Your model file stays on this device.</p>
            <p id="tm-listing-msg" class="tm-listing__msg" role="status"></p>
            <div id="tm-listing-result" class="tm-listing__result" hidden>
              <div id="tm-listing-out" class="tm-listing__out"></div>
              <div class="ab-wb__grid-2">
                <button id="tm-listing-copy" class="ab-wb__btn ab-wb__btn--amber" type="button">Copy all</button>
                <button id="tm-listing-save" class="ab-wb__btn" type="button">Save as text</button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Look &amp; Camera Strip</span>
          <span class="ab-wb__bottom-sub" id="tm-bottom-meta">1024 × 1024 · Studio</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll">
          <button type="button" class="ab-wb__strip-card is-active" data-tm-strip-preset="studio">
            <span class="ab-wb__strip-title">Studio Look</span>
            <span class="ab-wb__strip-meta">Solid · 1.0 EV</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-tm-strip-preset="cutout">
            <span class="ab-wb__strip-title">Cutout PNG</span>
            <span class="ab-wb__strip-meta">Transparent + Shadow</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-tm-strip-preset="dramatic">
            <span class="ab-wb__strip-title">Dark Showcase</span>
            <span class="ab-wb__strip-meta">Dramatic · 1.2 EV</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-tm-strip-angle="front">
            <span class="ab-wb__strip-title">Front Shot</span>
            <span class="ab-wb__strip-meta">Camera · 0°</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-tm-strip-angle="side">
            <span class="ab-wb__strip-title">Side Profile</span>
            <span class="ab-wb__strip-meta">Camera · 90°</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-tm-strip-angle="back">
            <span class="ab-wb__strip-title">Rear Shot</span>
            <span class="ab-wb__strip-meta">Camera · 180°</span>
          </button>
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="tm-bottom-download" disabled>
              ${wbIcon(WB_ICONS.download)} Download PNG
            </button>
            <span class="ab-wb__ready-tag" id="tm-bottom-ready">Load a model to render</span>
          </div>
        </div>
      </footer>
    </div>
  `;
  return page;
}
