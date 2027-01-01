import { LIMITS } from './engine/sources.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function pageMarkup() {
  return `
  <div class="ap-page ab-wb" id="ap-workbench">
    ${wbHeader({
      title: 'BATCH 3D OPTIMISER',
      subtitle: 'ASSETBENCH.CO.UK · BATCH GLB · SIMPLIFY · KTX2 · LODS · ZIP',
      actionId: 'ap-header-export',
      actionLabel: 'Download ZIP',
      statusId: 'ap-header-status',
      statusText: 'Browser-Only · Zero Uploads',
      disabled: true,
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Library', active: true, attrs: 'role="tab" data-tab="library" aria-selected="true"', countAttr: 'data-count' },
        { num: 2, label: 'Inspect', attrs: 'data-ap-step="inspect"' },
        { num: 3, label: 'Configure', attrs: 'role="tab" data-tab="settings" aria-selected="false"' },
        { num: 4, label: 'Preview & Run', attrs: 'role="tab" data-tab="preview" aria-selected="false"' },
        { num: 5, label: 'Export ZIP', attrs: 'data-ap-step="export"' },
      ],
      'Batch 3D Optimiser workflow',
      'ap-tabs'
    )}

    <div class="ab-wb__body ap-shell" data-active-tab="library">
      <!-- ======================== LEFT RAIL: LIBRARY & BATCH ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll ap-panel ap-left" data-panel="library" aria-label="Asset library">
        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Assets</span>
            <button type="button" class="ab-wb__btn ap-btn--xs" data-action="expand" aria-pressed="false" title="Show every column">Table view</button>
          </div>

          <div class="ap-drop" data-drop tabindex="0" role="button" aria-label="Add models: drop files, folders or ZIPs, or press Enter to choose files">
            <strong>Drop models, folders or ZIPs</strong>
            <small>.glb · .gltf · .fbx · .obj · .zip</small>
            <span class="ap-drop-actions">
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="pick-files">${wbIcon(WB_ICONS.upload)} Files / ZIP</button>
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="pick-folder">Folder</button>
            </span>
          </div>

          <details class="ap-limits-fold">
            <summary>Local limits &amp; Cloud API</summary>
            <div class="ap-limits-body">
              <p>Runs 100% in your browser — files stay on this device. Limits: ${LIMITS.maxAssets} assets, ${LIMITS.maxFileBytes / 1048576} MB/file, ${LIMITS.maxZipBytes / 1048576} MB/ZIP. Lower <em>Parallel assets</em> to 1 for very large files.</p>
              <a class="ab-wb__btn ab-wb__btn--amber-outline ab-wb__btn--block ap-api-cta" href="/docs/">Automate with Cloud API →</a>
            </div>
          </details>
        </div>

        <div class="ab-wb__card ab-wb__card--amber">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.play)} Batch Runner</span>
            <span class="ab-wb__check-badge" id="ap-ready-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>

          <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg" data-action="process" disabled>
            ${wbIcon(WB_ICONS.layers)}
            <span data-process-label>Process Batch</span>
          </button>

          <div class="ab-wb__btn-row">
            <button type="button" class="ab-wb__btn" data-action="add">${wbIcon(WB_ICONS.upload)} Add Assets</button>
            <button type="button" class="ab-wb__btn" data-action="preview-plan">${wbIcon(WB_ICONS.search)} Plan</button>
          </div>

          <div class="ap-batch" data-batch hidden>
            <div class="ap-batch-row">
              <span data-batch-text>Processing…</span>
              <span class="ap-eta" data-eta></span>
            </div>
            <div class="ab-wb__progress-track ap-bar"><span class="ab-wb__progress-fill" data-batch-bar></span></div>
            <div class="ab-wb__btn-row" style="margin-top:6px;">
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="pause">Pause</button>
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="cancel">Cancel</button>
            </div>
          </div>
        </div>

        <div class="ab-wb__card ap-lib-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Queue</span>
            <span class="ap-sel-count ab-wb__mono" data-sel-count>0 asset(s)</span>
          </div>

          <div class="ap-lib-tools">
            <input type="search" data-search placeholder="Search assets…" aria-label="Search assets">
            <select data-filter aria-label="Filter assets">
              <option value="all">All</option>
              <option value="ready">Ready</option>
              <option value="issues">Has issues</option>
              <option value="animated">Animated / skinned</option>
              <option value="done">Processed</option>
              <option value="review">Needs review</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <div class="ap-lib-actions">
            <label class="ap-check ap-check--inline"><input type="checkbox" data-select-all aria-label="Select all visible assets"><span>All</span></label>
            <span class="ap-spacer"></span>
            <button type="button" class="ab-wb__btn ap-btn--xs" data-action="replace" disabled title="Replace the active asset's source file">Replace</button>
            <button type="button" class="ab-wb__btn ap-btn--xs" data-action="remove" disabled>Remove</button>
            <button type="button" class="ab-wb__btn ap-btn--xs" data-action="retry" hidden>Retry failed</button>
          </div>

          <div class="ap-ignored" data-ignored hidden></div>
          <div class="ap-table-wrap ab-wb__scroll"><table class="ap-table" data-table></table></div>
          <p class="ap-empty" data-empty>No assets yet. Drop GLB / glTF files or folders to start.</p>
        </div>
      </aside>

      <!-- ======================== CENTER STAGE: 3D PREVIEW & TELEMETRY ======================== -->
      <main class="ab-wb__stage ap-panel ap-center" data-panel="preview" aria-label="Preview">
        <div class="ab-wb__vbar ap-view-tools" role="toolbar" aria-label="Preview controls">
          <div class="ap-seg-inline" role="group" aria-label="Compare">
            <button type="button" class="ab-wb__vbtn" data-compare="optimised" aria-pressed="true">Optimised</button>
            <button type="button" class="ab-wb__vbtn" data-compare="original" aria-pressed="false">Original</button>
            <button type="button" class="ab-wb__vbtn" data-compare="split" aria-pressed="false">Side by side</button>
          </div>
          <span class="ab-wb__vsep"></span>
          <select class="ap-vselect" data-viewmode aria-label="Display mode">
            <option value="textured">Textured</option>
            <option value="untextured">Untextured</option>
            <option value="wireframe">Wireframe</option>
            <option value="overlay">Wire overlay</option>
            <option value="normals">Normals</option>
            <option value="uv">UV checker</option>
          </select>
          <select class="ap-vselect" data-lod aria-label="LOD level" hidden></select>
          <select class="ap-vselect" data-clip aria-label="Animation clip" hidden></select>
          <span class="ab-wb__vsep"></span>
          <button type="button" class="ab-wb__vbtn" data-action="reset-cam">${wbIcon(WB_ICONS.reset)} Reset</button>
        </div>

        <div class="ap-viewport-wrap">
          <div data-viewport></div>
          <p class="ap-view-empty" data-view-empty>Select an asset to preview it.</p>
          <p class="ap-view-busy" data-view-busy hidden>Loading preview…</p>
          <div class="ab-wb__vfoot">
            <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
            <span class="ab-wb__vfoot-hint" id="ap-vfoot-asset">Drag to orbit · Scroll to zoom · Right-drag to pan</span>
          </div>
        </div>

        <div class="ap-info">
          <div class="ap-info-tabs ab-wb__scroll" role="tablist" aria-label="Asset details">
            <button type="button" role="tab" data-info="stats" aria-selected="true">Stats</button>
            <button type="button" role="tab" data-info="plan" aria-selected="false">Pipeline plan</button>
            <button type="button" role="tab" data-info="checks" aria-selected="false">Issues &amp; validation</button>
            <button type="button" role="tab" data-info="materials" aria-selected="false">Materials</button>
            <button type="button" role="tab" data-info="files" aria-selected="false">Files</button>
            <button type="button" role="tab" data-info="log" aria-selected="false">Log</button>
          </div>
          <div class="ap-info-body ab-wb__scroll" data-info-body></div>
        </div>
      </main>

      <!-- ======================== RIGHT INSPECTOR: PROFILES & STAGES ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll ap-panel ap-right" data-panel="settings" aria-label="Pipeline settings">
        <div class="ab-wb__card ap-profile-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Pipeline Profile</span>
            <button type="button" class="ab-wb__btn ab-wb__btn--amber-outline ap-btn--xs" data-action="profile-save">Save</button>
          </div>

          <div class="ap-profile">
            <select data-profile aria-label="Profile"></select>
            <div class="ap-profile-actions">
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="profile-rename">Rename</button>
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="profile-duplicate">Duplicate</button>
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="profile-delete">Delete</button>
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="profile-import">Import</button>
              <button type="button" class="ab-wb__btn ap-btn--xs" data-action="profile-export">Export</button>
            </div>
            <label class="ap-field ap-field--inline">
              <span>Parallel assets</span>
              <select data-concurrency aria-label="Parallel assets">
                <option>1</option>
                <option selected>2</option>
                <option>3</option>
                <option>4</option>
              </select>
            </label>
          </div>
        </div>

        <div class="ab-wb__card ap-settings-card">
          <div class="ap-settings" data-settings></div>
        </div>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom ap-actionbar" role="toolbar" aria-label="Pipeline actions">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Target Engine Presets</span>
        <span class="ab-wb__bottom-sub ap-status" data-status role="status" aria-live="polite">Ready</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll" aria-label="Quick engine presets">
        <button type="button" class="ab-wb__strip-card is-active" data-ap-engine="threejs">
          <span class="ab-wb__strip-title">Three.js / WebGL</span>
          <span class="ab-wb__strip-meta">Meshopt · WebP · 2K</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ap-engine="unity">
          <span class="ab-wb__strip-title">Unity</span>
          <span class="ab-wb__strip-meta">Standard GLB · POT</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ap-engine="unreal">
          <span class="ab-wb__strip-title">Unreal Engine</span>
          <span class="ab-wb__strip-meta">Uncompressed · 4K</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ap-engine="godot">
          <span class="ab-wb__strip-title">Godot 4</span>
          <span class="ab-wb__strip-meta">Native GLB · 2K</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ap-engine="mobile">
          <span class="ab-wb__strip-title">Mobile Games</span>
          <span class="ab-wb__strip-meta">LODs · 1K · Budgets</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ap-engine="web">
          <span class="ab-wb__strip-title">Web 3D Apps</span>
          <span class="ab-wb__strip-meta">Meshopt · WebP · 1K</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ap-engine="vr">
          <span class="ab-wb__strip-title">VR Standalone</span>
          <span class="ab-wb__strip-meta">LODs · Budgets · 2K</span>
        </button>
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber" data-action="download" disabled>
            ${wbIcon(WB_ICONS.download)} Download Results
          </button>
          <span class="ab-wb__ready-tag" id="ap-bottom-ready">Add assets to begin</span>
        </div>
      </div>
    </footer>

    <input type="file" data-input="files" multiple hidden accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,.ktx2,.zip">
    <input type="file" data-input="folder" multiple hidden webkitdirectory>
    <input type="file" data-input="replace" hidden accept=".glb,.gltf">
    <input type="file" data-input="profile" hidden accept=".json,application/json">
  </div>`;
}
