import { TEXTURE_RESIZER_CONFIG } from './config.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function TextureResizerPage() {
  const page = document.createElement('div');
  page.className = 'tr-page ab-wb';
  page.id = 'tr-workbench';
  page.innerHTML = `
    ${wbHeader({
      title: 'TEXTURE RESIZER',
      subtitle: 'ASSETBENCH.CO.UK · BATCH RESIZE · POT · WEBP · PNG · JPEG · ZIP',
      actionId: 'tr-header-export',
      actionLabel: 'Download ZIP',
      statusId: 'tr-header-status',
      statusText: 'Local Batch · Browser-only',
      disabled: true,
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Load Textures', active: true, attrs: 'data-tr-step="load"' },
        { num: 2, label: 'Target Size', attrs: 'data-tr-step="size"' },
        { num: 3, label: 'Format & Fit', attrs: 'data-tr-step="format"' },
        { num: 4, label: 'Batch Resize', attrs: 'data-tr-step="run"' },
        { num: 5, label: 'Export ZIP', attrs: 'data-tr-step="export"' },
      ],
      'Texture Resizer workflow pipeline'
    )}

    <div id="tr-notice" class="ab-wb__notice tr-notice" role="status" hidden>
      ${wbIcon(WB_ICONS.alert)}
      <span id="tr-notice-text"></span>
      <button type="button" class="ab-wb__notice-close" id="tr-notice-close" aria-label="Dismiss">
        ${wbIcon(WB_ICONS.close)}
      </button>
    </div>

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
        <section class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.image)} Texture Batch</span>
            <span class="ab-wb__check-badge" id="tr-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>
          <div class="ab-wb__file-row">
            <div class="ab-wb__file-thumb" id="tr-file-thumb">${wbIcon(WB_ICONS.image)}</div>
            <div class="ab-wb__file-meta">
              <span class="ab-wb__file-name" id="tr-file-name">No textures loaded</span>
              <span class="ab-wb__file-sub" id="tr-queue-meta">PNG, JPEG, WebP · max ${TEXTURE_RESIZER_CONFIG.maxFiles}</span>
            </div>
          </div>
          <div class="ab-wb__btn-row">
            <button id="tr-add" class="ab-wb__btn" type="button">${wbIcon(WB_ICONS.upload)} Add Files</button>
            <button id="tr-clear" class="ab-wb__btn" type="button">${wbIcon(WB_ICONS.reset)} Clear All</button>
          </div>
          <input id="tr-file" type="file" accept="image/png,image/jpeg,image/webp" multiple class="visually-hidden" />
        </section>

        <section class="ab-wb__card ab-wb__card--amber tr-settings">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Resize Target</span>
          </div>

          <button id="tr-process" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg tr-process" type="button" disabled>
            ${wbIcon(WB_ICONS.layers)} Resize <span id="tr-process-count">0 textures</span>
          </button>

          <span class="tr-subhead">Maximum Edge</span>
          <div class="ab-wb__grid-3 tr-size-grid">
            ${TEXTURE_RESIZER_CONFIG.sizePresets
              .map(
                (size) => `
              <button class="ab-wb__chip tr-size${size === 2048 ? ' is-active' : ''}" type="button" data-size="${size}">
                <strong>${size >= 1024 ? `${size / 1024}K` : size}</strong>
                <span class="ab-wb__chip-sub">${size} px</span>
              </button>`
              )
              .join('')}
          </div>

          <label class="tr-field tr-custom-field">
            <span>Custom maximum edge (px)</span>
            <input id="tr-custom-size" type="number" min="16" max="8192" step="1" placeholder="16–8192 px" />
          </label>

          <label class="tr-field">
            <span>Fit mode</span>
            <select id="tr-fit">
              <option value="contain">Preserve aspect ratio</option>
              <option value="square">Force square</option>
            </select>
          </label>

          <label class="tr-check">
            <input id="tr-no-upscale" type="checkbox" checked />
            <span><strong>Never upscale</strong><small>Keep small source textures sharp</small></span>
          </label>

          <label class="tr-check">
            <input id="tr-pot" type="checkbox" />
            <span><strong>Power-of-two dimensions</strong><small>Snap each edge down for mipmaps &amp; GPU</small></span>
          </label>
        </section>
      </aside>

      <!-- ======================== CENTER STAGE ======================== -->
      <main class="ab-wb__stage tr-stage">
        <section id="tr-drop" class="ab-wb__drop tr-drop" tabindex="0" role="button" aria-label="Choose texture images">
          ${wbIcon(WB_ICONS.upload)}
          <p class="ab-wb__drop-title">Drag &amp; drop textures here</p>
          <p class="ab-wb__drop-sub">PNG, JPEG or WebP · up to ${TEXTURE_RESIZER_CONFIG.maxFiles} files · 32 MB each</p>
          <button id="tr-choose" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" type="button">
            ${wbIcon(WB_ICONS.upload)} Choose Textures
          </button>
        </section>

        <section id="tr-workspace" class="tr-workspace" data-view="queue" hidden>
          <div class="ab-wb__vbar" role="toolbar" aria-label="Texture stage controls">
            <button type="button" class="ab-wb__vbtn is-active" data-tr-view="queue">Queue List</button>
            <button type="button" class="ab-wb__vbtn" data-tr-view="grid">Thumbnail Grid</button>
            <span class="ab-wb__vsep"></span>
            <button type="button" class="ab-wb__vbtn" id="tr-vbar-add">${wbIcon(WB_ICONS.upload)} Add</button>
            <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald" id="tr-vbar-run">${wbIcon(WB_ICONS.play)} Resize All</button>
          </div>

          <div class="tr-stage-body ab-wb__scroll">
            <div class="tr-preview-card" id="tr-preview-card" hidden>
              <div class="tr-preview-media">
                <img id="tr-preview-img" alt="Selected texture preview" />
              </div>
              <div class="tr-preview-info">
                <span class="tr-preview-eyebrow">Active Texture Preview</span>
                <strong id="tr-preview-name">—</strong>
                <div class="tr-preview-metrics">
                  <div class="ab-wb__stat-box">
                    <span class="ab-wb__stat-k">Source</span>
                    <span class="ab-wb__stat-v tr-stat-neutral" id="tr-preview-src">—</span>
                  </div>
                  <div class="ab-wb__stat-box">
                    <span class="ab-wb__stat-k">Target Output</span>
                    <span class="ab-wb__stat-v ab-wb__stat-v--amber" id="tr-preview-dst">—</span>
                  </div>
                </div>
                <span class="tr-preview-note" id="tr-preview-note">Click any texture below to inspect</span>
              </div>
            </div>

            <div class="tr-queue-head">
              <span class="tr-subhead">Texture Queue</span>
              <span class="tr-queue-hint">Drop more files anywhere in stage</span>
            </div>
            <div id="tr-queue" class="tr-queue"></div>
          </div>

          <div class="ab-wb__vfoot tr-hud">
            <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
            <span class="ab-wb__val-badge" id="tr-hud-target">2048px · WEBP · Q85</span>
            <span class="ab-wb__vfoot-hint" id="tr-hud-stats">0 files</span>
          </div>
        </section>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
        <section class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Output Encoding</span>
          </div>

          <label class="tr-field">
            <span>Format</span>
            <select id="tr-format">
              <option value="webp">WebP — smallest</option>
              <option value="png">PNG — lossless / alpha</option>
              <option value="jpeg">JPEG — universal</option>
            </select>
          </label>

          <label id="tr-quality-field" class="tr-field">
            <span class="ab-wb__slider-head">
              <span>Quality</span>
              <output id="tr-quality-value" class="ab-wb__val-badge">85%</output>
            </span>
            <input id="tr-quality" type="range" min="40" max="100" value="85" />
            <div class="ab-wb__scale-row"><span>40% (smallest)</span><span>100% (best)</span></div>
          </label>

          <label class="tr-field">
            <span>Filename suffix</span>
            <input id="tr-suffix" type="text" value="_2k" maxlength="32" spellcheck="false" />
          </label>

          <div class="ab-wb__kv-list">
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">Max Edge</span>
              <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="tr-kv-edge">2048 px</span>
            </div>
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">Format</span>
              <span class="ab-wb__kv-v" id="tr-kv-format">WebP (85%)</span>
            </div>
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">POT Snap</span>
              <span class="ab-wb__kv-v" id="tr-kv-pot">Off</span>
            </div>
          </div>
        </section>

        <section id="tr-results-panel" class="ab-wb__card ab-wb__card--emerald tr-results-panel" hidden>
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Ready to Ship</span>
            <span id="tr-savings" class="ab-wb__val-badge ab-wb__kv-v--emerald"></span>
          </div>
          <button id="tr-download-all" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" type="button">
            ${wbIcon(WB_ICONS.download)} Download ZIP
          </button>
          <div id="tr-results" class="tr-results"></div>
        </section>

        <section class="ab-wb__card tr-tips" aria-label="Game texture guidance">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">Pipeline Tips</span>
          </div>
          <article><strong>Power-of-two</strong><span>Use POT textures for mipmaps, older hardware and predictable GPU memory.</span></article>
          <article><strong>Choose by role</strong><span>PNG suits normal/data maps; WebP or JPEG is ideal for opaque colour textures.</span></article>
          <article><strong>Budget by distance</strong><span>Reserve 4K for hero assets. Most props are comfortable at 1K–2K.</span></article>
        </section>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Size Presets</span>
        <span class="ab-wb__bottom-sub" id="tr-bottom-meta">2048px · WebP · Q85</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        ${TEXTURE_RESIZER_CONFIG.sizePresets
          .map(
            (size) => `
          <button type="button" class="ab-wb__strip-card${size === 2048 ? ' is-active' : ''}" data-tr-bottom-size="${size}">
            <span class="ab-wb__strip-title">${size >= 1024 ? `${size / 1024}K` : `${size}px`}</span>
            <span class="ab-wb__strip-meta">${size} × ${size} max</span>
          </button>`
          )
          .join('')}
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button class="ab-wb__btn ab-wb__btn--amber" id="tr-bottom-export" type="button" disabled>
            ${wbIcon(WB_ICONS.download)} Download ZIP
          </button>
          <span class="ab-wb__ready-tag" id="tr-bottom-ready">Load textures to begin</span>
        </div>
      </div>
    </footer>
  `;
  return page;
}
