import { PACK_PBR_CONFIG } from './config.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

const PRESET_META = {
  orm: 'R:AO · G:Rough · B:Metal',
  rma: 'R:Rough · G:Metal · B:AO',
  unity: 'R:Metal · G:AO · A:Smooth',
};

export function PackPBRPage() {
  const page = document.createElement('div');
  page.className = 'pbr-page ab-wb';
  page.id = 'pbr-workbench';
  page.innerHTML = `
    ${wbHeader({
      title: 'PACK PBR',
      subtitle: 'ASSETBENCH.CO.UK · AI TEXTURE TO PBR · ORM · RMA · UNITY MASK · RGBA',
      actionId: 'pbr-header-export',
      actionLabel: 'Export PNG',
      statusId: 'pbr-header-status',
      statusText: 'Lossless RGBA · Browser-only',
      disabled: true,
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Source / AI', active: true, attrs: 'data-pbr-step="source"' },
        { num: 2, label: 'Generate PBR', attrs: 'data-pbr-step="generate"' },
        { num: 3, label: 'Route Channels', attrs: 'data-pbr-step="route"' },
        { num: 4, label: 'Pack RGBA', attrs: 'data-pbr-step="pack"' },
        { num: 5, label: 'Export PNG', attrs: 'data-pbr-step="export"' },
      ],
      'Pack PBR workflow pipeline'
    )}

    <div id="pbr-notice" class="ab-wb__notice pbr-notice" role="alert" hidden>
      ${wbIcon(WB_ICONS.alert)}
      <span id="pbr-notice-text"></span>
      <button type="button" class="ab-wb__notice-close" id="pbr-notice-close" aria-label="Dismiss">
        ${wbIcon(WB_ICONS.close)}
      </button>
    </div>

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
        <section class="ab-wb__card ab-wb__card--amber pbr-generator">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} AI / Photo to PBR</span>
            <span class="pbr-beta">FREE AI</span>
          </div>

          <div class="pbr-ai-bar">
            <input id="pbr-ai-prompt" type="text" maxlength="220" placeholder="Describe seamless material (e.g. mossy stone bricks)…" />
            <button id="pbr-ai-btn" class="ab-wb__btn ab-wb__btn--amber-outline ab-wb__btn--block" type="button">
              ${wbIcon(WB_ICONS.sparkles)} Generate Albedo + PBR
            </button>
            <span id="pbr-ai-status" class="pbr-ai-status" hidden></span>
          </div>

          <div id="pbr-gen-drop" class="pbr-gen-drop" tabindex="0" role="button" aria-label="Add a surface image for PBR generation">
            <input id="pbr-gen-file" type="file" accept="image/png,image/jpeg,image/webp" hidden />
            <img id="pbr-gen-image" alt="Source material" hidden />
            <div id="pbr-gen-empty">
              <b>+</b>
              <strong>Add surface photo</strong>
              <span>Brick, stone, wood, metal or fabric</span>
            </div>
          </div>

          <button id="pbr-generate" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" type="button" disabled>
            ${wbIcon(WB_ICONS.layers)} Generate PBR maps
          </button>
        </section>

        <section class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.image)} Source Maps</span>
            <button id="pbr-clear" class="pbr-quiet" type="button">Clear</button>
          </div>
          <div class="pbr-slots">
            ${PACK_PBR_CONFIG.sources
              .map(
                (source) => `
              <article class="pbr-slot" data-slot="${source.id}" tabindex="0" role="button">
                <input type="file" accept="image/png,image/jpeg,image/webp" data-file="${source.id}" hidden />
                <div class="pbr-slot-preview"><span>${source.short}</span><img alt="" hidden /></div>
                <div class="pbr-slot-copy">
                  <strong>${source.label}</strong>
                  <span class="pbr-slot-hint">${source.hint}</span>
                  <span class="pbr-slot-meta">Drop or click to add</span>
                </div>
                <button class="pbr-remove" data-remove="${source.id}" type="button" aria-label="Remove ${source.label}" hidden>×</button>
              </article>`
              )
              .join('')}
          </div>
        </section>
      </aside>

      <!-- ======================== CENTER STAGE ======================== -->
      <main class="ab-wb__stage pbr-stage">
        <div class="pbr-stage-viewport">
          <div class="ab-wb__vbar" role="toolbar" aria-label="Packed texture channel view">
            <button type="button" class="ab-wb__vbtn is-active" data-pbr-view="rgba">RGBA</button>
            <button type="button" class="ab-wb__vbtn pbr-vbtn-r" data-pbr-view="r">R</button>
            <button type="button" class="ab-wb__vbtn pbr-vbtn-g" data-pbr-view="g">G</button>
            <button type="button" class="ab-wb__vbtn pbr-vbtn-b" data-pbr-view="b">B</button>
            <button type="button" class="ab-wb__vbtn pbr-vbtn-a" data-pbr-view="a">A</button>
            <span class="ab-wb__vsep"></span>
            <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald" id="pbr-vbar-pack">
              ${wbIcon(WB_ICONS.layers)} Re-Pack
            </button>
            <button type="button" class="ab-wb__vbtn hidden" id="pbr-vbar-maps" aria-pressed="true">
              ${wbIcon(WB_ICONS.grid)} PBR Set
            </button>
          </div>

          <div class="pbr-preview-wrap">
            <canvas id="pbr-preview" width="512" height="512"></canvas>
            <canvas id="pbr-channel-canvas" width="512" height="512" hidden></canvas>
            <div id="pbr-empty" class="pbr-empty">
              <strong>RGBA</strong>
              <span>Drop source maps or generate a PBR set to inspect packed channels</span>
            </div>
            <div id="pbr-preview-labels"><b>R</b><b>G</b><b>B</b><b>A</b></div>
          </div>

          <div class="ab-wb__vfoot pbr-hud">
            <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
            <span class="ab-wb__val-badge" id="pbr-hud-preset">ORM</span>
            <div id="pbr-summary" class="pbr-summary"><span>Waiting for source maps</span></div>
          </div>
        </div>

        <div id="pbr-gen-actions" class="pbr-gen-actions" hidden>
          <span>Generated PBR maps loaded into packer slots</span>
          <button id="pbr-download-set" class="ab-wb__btn ab-wb__btn--amber-outline" type="button">
            ${wbIcon(WB_ICONS.download)} Download Material ZIP
          </button>
        </div>
        <div id="pbr-generated" class="pbr-generated ab-wb__scroll" hidden></div>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
        <section class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Channel Routing</span>
          </div>

          <div id="pbr-presets" class="ab-wb__grid-3 pbr-presets">
            ${Object.entries(PACK_PBR_CONFIG.presets)
              .map(
                ([id, preset], index) => `
              <button type="button" data-preset="${id}" class="ab-wb__chip${index === 0 ? ' is-active' : ''}">
                <span>${id.toUpperCase()}</span>
                <span class="ab-wb__chip-sub">${preset.label.split('·')[1]?.trim() || 'Mask'}</span>
              </button>`
              )
              .join('')}
          </div>

          <div class="pbr-channels">
            ${['R', 'G', 'B', 'A']
              .map(
                (channel, index) => `
              <div class="pbr-channel pbr-channel--${channel.toLowerCase()}">
                <span class="pbr-channel-key">${channel}</span>
                <select data-channel="${index}" aria-label="${channel} channel source">
                  <option value="ao">Ambient Occlusion</option>
                  <option value="roughness">Roughness</option>
                  <option value="metallic">Metallic</option>
                  <option value="height">Height / Detail</option>
                  <option value="white">Constant white</option>
                  <option value="black">Constant black</option>
                </select>
                <label class="pbr-inv-label"><input type="checkbox" data-invert="${index}" /> Inv</label>
              </div>`
              )
              .join('')}
          </div>
        </section>

        <section class="ab-wb__card">
          <button class="ab-wb__fold-btn" id="pbr-gen-fold" type="button" aria-expanded="true" aria-controls="pbr-gen-controls">
            <span>PBR Generator Sliders</span>
            ${wbIcon(WB_ICONS.chevron)}
          </button>
          <div class="pbr-gen-controls" id="pbr-gen-controls">
            <label class="pbr-slider-field">
              <span class="ab-wb__slider-head"><span>Height detail</span><output id="pbr-detail-value" class="ab-wb__val-badge">100%</output></span>
              <input id="pbr-detail" type="range" min="25" max="250" value="100" />
            </label>
            <label class="pbr-slider-field">
              <span class="ab-wb__slider-head"><span>Normal strength</span><output id="pbr-normal-value" class="ab-wb__val-badge">150%</output></span>
              <input id="pbr-normal" type="range" min="25" max="400" value="150" />
            </label>
            <label class="pbr-slider-field">
              <span class="ab-wb__slider-head"><span>Surface roughness</span><output id="pbr-rough-value" class="ab-wb__val-badge">70%</output></span>
              <input id="pbr-rough" type="range" min="0" max="100" value="70" />
            </label>
            <label class="pbr-slider-field">
              <span class="ab-wb__slider-head"><span>Metallic threshold</span><output id="pbr-metal-value" class="ab-wb__val-badge">95%</output></span>
              <input id="pbr-metal" type="range" min="0" max="100" value="95" />
            </label>
            <label class="pbr-slider-field">
              <span class="ab-wb__slider-head"><span>AO strength</span><output id="pbr-ao-value" class="ab-wb__val-badge">100%</output></span>
              <input id="pbr-ao" type="range" min="0" max="250" value="100" />
            </label>
            <label class="pbr-gen-select">
              <span class="pbr-field-label">Generated resolution</span>
              <select id="pbr-gen-size">
                <option value="source">Source size · max 2K</option>
                <option value="2048">2048 square</option>
                <option value="1024">1024 square</option>
                <option value="512">512 square</option>
              </select>
            </label>
          </div>
        </section>

        <section class="ab-wb__card ab-wb__card--emerald pbr-output">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Pack &amp; Export</span>
            <span class="ab-wb__val-badge ab-wb__kv-v--emerald" id="pbr-output-badge">RGBA PNG</span>
          </div>
          <div class="pbr-controls">
            <label>
              <span>Resolution</span>
              <select id="pbr-resolution">
                <option value="largest">Largest source</option>
                <option value="smallest">Smallest source</option>
                <option value="4096">4096 × 4096</option>
                <option value="2048">2048 × 2048</option>
                <option value="1024">1024 × 1024</option>
                <option value="512">512 × 512</option>
              </select>
            </label>
            <label>
              <span>Filename</span>
              <input id="pbr-name" type="text" value="material_orm" maxlength="80" />
            </label>
          </div>
          <button id="pbr-pack" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg" type="button" disabled>
            ${wbIcon(WB_ICONS.layers)} Pack channels
          </button>
          <button id="pbr-download" class="ab-wb__btn ab-wb__btn--amber-outline ab-wb__btn--block pbr-download" type="button" hidden>
            ${wbIcon(WB_ICONS.download)} Download lossless PNG
          </button>
        </section>

        <section class="ab-wb__card pbr-guidance">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">Engine Notes</span>
          </div>
          <p><strong>glTF / Unreal ORM</strong>: AO in R, Roughness in G, Metallic in B.</p>
          <p><strong>Unity HDRP Mask</strong>: Metallic in R, AO in G, Smoothness (inverted R) in A.</p>
          <p>Grayscale sources are sampled as luminance and resampled to the output size.</p>
        </section>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Packing Presets</span>
        <span class="ab-wb__bottom-sub" id="pbr-bottom-meta">${PRESET_META.orm}</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        ${Object.entries(PACK_PBR_CONFIG.presets)
          .map(
            ([id, preset], index) => `
          <button type="button" class="ab-wb__strip-card${index === 0 ? ' is-active' : ''}" data-pbr-bottom-preset="${id}">
            <span class="ab-wb__strip-title">${preset.label}</span>
            <span class="ab-wb__strip-meta">${PRESET_META[id] || preset.filename}</span>
          </button>`
          )
          .join('')}
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button class="ab-wb__btn ab-wb__btn--amber" id="pbr-bottom-export" type="button" disabled>
            ${wbIcon(WB_ICONS.download)} Export PNG
          </button>
          <span class="ab-wb__ready-tag" id="pbr-bottom-ready">Add or generate maps</span>
        </div>
      </div>
    </footer>
  `;
  return page;
}
