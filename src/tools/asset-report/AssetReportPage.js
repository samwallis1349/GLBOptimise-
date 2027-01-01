import { BUDGET_TARGETS } from '../../shared/glb/statistics.js';
import { ASSET_REPORT_CONFIG, GRADES } from './config.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function AssetReportPage() {
  const page = document.createElement('div');
  page.className = 'ar-page ab-wb';
  page.id = 'ar-workbench';

  page.innerHTML = `
    ${wbHeader({
      title: '3D MODEL AUDIT REPORT',
      subtitle: 'ASSETBENCH.CO.UK · BATCH AUDIT · HEALTH SCORES · BUDGETS · CSV / JSON / PDF',
      actionId: 'ar-header-export',
      actionLabel: 'Export Report',
      statusId: 'ar-header-status',
      statusText: 'Library Batch Audit · Browser-only',
      disabled: true,
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Batch Upload', active: true, attrs: 'data-ar-step="upload"' },
        { num: 2, label: 'Target Budget', attrs: 'data-ar-step="target"' },
        { num: 3, label: 'Library Summary', attrs: 'data-ar-step="summary"' },
        { num: 4, label: 'Asset Table', attrs: 'data-ar-step="table"' },
        { num: 5, label: 'Asset Detail', attrs: 'data-ar-step="detail"' },
        { num: 6, label: 'Export Report', attrs: 'data-ar-step="export"' },
      ],
      '3D Model Audit Report workflow pipeline'
    )}

    <div class="ab-wb__notice ar-notice ar-no-print" id="ar-notice" role="status" hidden></div>

    <div class="ar-progress ar-no-print" id="ar-progress" hidden>
      <div class="ar-progress-row">
        <span id="ar-progress-text">Analysing…</span>
        <button type="button" class="ab-wb__btn ar-btn--quiet" id="ar-cancel">Cancel</button>
      </div>
      <div class="ar-progress-bar"><span id="ar-progress-fill"></span></div>
    </div>

    <div class="ab-wb__body ar-no-print">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
        <div class="ab-wb__card ar-input">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Batch Upload</span>
            <span class="ab-wb__check-badge" id="ar-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>

          <div class="ar-drop" id="ar-drop" tabindex="0" role="button" aria-label="Choose model files">
            <span class="ar-plus" aria-hidden="true">+</span>
            <strong>Drop models or a folder</strong>
            <small>.glb · .gltf · .fbx · .obj · .zip · max ${ASSET_REPORT_CONFIG.maxAssets}</small>
            <div class="ar-drop-actions">
              <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="ar-pick-files">${wbIcon(WB_ICONS.upload)} Files</button>
              <button type="button" class="ab-wb__btn" id="ar-pick-folder">${wbIcon(WB_ICONS.layers)} Folder</button>
            </div>
          </div>
          <input type="file" id="ar-file" multiple hidden accept="${ASSET_REPORT_CONFIG.accept}">
          <input type="file" id="ar-folder" multiple hidden webkitdirectory>

          <div class="ar-options">
            <label class="ar-field">
              <span>Target platform</span>
              <select id="ar-target">
                ${BUDGET_TARGETS.map((t) => `<option value="${t.id}"${t.id === ASSET_REPORT_CONFIG.defaultTarget ? ' selected' : ''}>${t.label}</option>`).join('')}
              </select>
            </label>
            <label class="ar-check">
              <input type="checkbox" id="ar-thumbs" checked>
              <span>Generate thumbnails<small id="ar-thumbs-note">On for batches up to ${ASSET_REPORT_CONFIG.autoThumbnailLimit} assets</small></span>
            </label>
            <button type="button" class="ab-wb__btn ab-wb__btn--block" id="ar-clear" disabled>Clear library</button>
          </div>
        </div>

        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.search)} Filter Controls</span>
          </div>
          <div class="ar-filters">
            <input type="search" id="ar-search" placeholder="Filter by name…" aria-label="Filter assets by name">
            <div class="ar-chips" role="group" aria-label="Filters">
              ${GRADES.map((g) => `<button type="button" class="ar-chip" data-grade="${g}" aria-pressed="false">${g}</button>`).join('')}
              <button type="button" class="ar-chip" data-filter="budget" aria-pressed="false">Over budget</button>
              <button type="button" class="ar-chip" data-filter="errors" aria-pressed="false">Has errors</button>
              <button type="button" class="ar-chip" data-filter="failed" aria-pressed="false">Unreadable</button>
            </div>
          </div>
        </div>

        <div class="ab-wb__card ab-wb__card--amber" id="ar-telemetry-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Library Telemetry</span>
          </div>
          <div id="ar-telemetry-summary">
            <p class="ab-wb__note">Upload a batch of GLB, glTF, FBX or OBJ assets to compute average health, platform budgets &amp; GPU footprint.</p>
          </div>
        </div>
      </aside>

      <!-- ======================== CENTER MAIN REPORT STAGE ======================== -->
      <main class="ab-wb__stage ar-stage-main">
        <div class="ab-wb__vbar ar-vbar">
          <button type="button" class="ab-wb__vbtn is-active" data-ar-view="all">Summary &amp; Table</button>
          <button type="button" class="ab-wb__vbtn" data-ar-view="summary">Dashboard</button>
          <button type="button" class="ab-wb__vbtn" data-ar-view="table">Asset Table</button>
          <span class="ab-wb__vsep"></span>
          <span class="ab-wb__val-badge" id="ar-stage-badge">0 assets</span>
          <button type="button" class="ab-wb__vbtn ab-wb__vbtn--amber" id="ar-stage-add">${wbIcon(WB_ICONS.upload)} Add Assets</button>
        </div>

        <section class="ab-wb__drop ar-stage-empty" id="ar-stage-empty" tabindex="0" role="button" aria-label="Drop or select 3D models for batch audit">
          ${wbIcon(WB_ICONS.upload)}
          <p class="ab-wb__drop-title">Drop your 3D asset library or folder</p>
          <p class="ab-wb__drop-sub">Audits up to ${ASSET_REPORT_CONFIG.maxAssets} .glb · .gltf · .fbx · .obj · .zip assets locally in your browser</p>
          <div class="ar-drop-actions">
            <span class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" data-ar-empty-action="files">${wbIcon(WB_ICONS.upload)} Choose Files</span>
            <span class="ab-wb__btn ab-wb__btn--lg" data-ar-empty-action="folder">${wbIcon(WB_ICONS.layers)} Choose Folder</span>
          </div>
        </section>

        <div id="ar-results" class="ar-results-scroll ab-wb__scroll" hidden>
          <section class="ar-card ar-no-print" id="ar-summary-section">
            <div class="ar-card-h">
              <span class="ar-num">01</span>
              <div><h2>Library Summary</h2><p id="ar-summary-sub">—</p></div>
            </div>
            <div class="ar-card-b" id="ar-summary"></div>
          </section>

          <section class="ar-card ar-no-print" id="ar-table-section">
            <div class="ar-card-h">
              <span class="ar-num">02</span>
              <div><h2>Audited Assets</h2><p id="ar-table-sub">Click a row for the full report</p></div>
            </div>
            <div class="ar-card-b">
              <div class="ar-table-wrap"><table class="ar-table" id="ar-table"></table></div>
            </div>
          </section>
        </div>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll ar-detail-rail" id="ar-inspector-rail">
        <div class="ab-wb__card ab-wb__card--emerald">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.download)} Export Report</span>
            <span class="ab-wb__val-badge" id="ar-export-count">0 files</span>
          </div>
          <div class="ab-wb__grid-2 ar-exports">
            <button type="button" class="ab-wb__btn" id="ar-export-csv" disabled>CSV</button>
            <button type="button" class="ab-wb__btn" id="ar-export-json" disabled>JSON</button>
            <button type="button" class="ab-wb__btn" id="ar-copy" disabled>Copy MD</button>
            <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="ar-print-btn" disabled>Print / PDF</button>
          </div>
        </div>

        <div class="ab-wb__card ar-detail-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Asset Detail Inspector</span>
          </div>
          <p class="ab-wb__note" id="ar-detail-empty">Select any row in the Asset Table to inspect its health ring, platform budgets, byte breakdown, textures, meshes &amp; recommendations.</p>
          <section class="ar-detail ar-no-print" id="ar-detail" hidden></section>
        </div>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom ar-no-print">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Quick Filters</span>
        <span class="ab-wb__bottom-sub" id="ar-bottom-meta">Drop assets to audit</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        <button type="button" class="ab-wb__strip-card is-active" data-ar-bottom-filter="all">
          <span class="ab-wb__strip-title">All Assets</span>
          <span class="ab-wb__strip-meta" id="ar-strip-all">0 total</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ar-bottom-filter="budget">
          <span class="ab-wb__strip-title">Over Budget</span>
          <span class="ab-wb__strip-meta" id="ar-strip-budget">0 assets</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ar-bottom-filter="errors">
          <span class="ab-wb__strip-title">Has Errors</span>
          <span class="ab-wb__strip-meta" id="ar-strip-errors">0 assets</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ar-bottom-grade="A">
          <span class="ab-wb__strip-title">Grade A</span>
          <span class="ab-wb__strip-meta" id="ar-strip-grade-a">0 assets</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ar-bottom-grade="F">
          <span class="ab-wb__strip-title">Grade F</span>
          <span class="ab-wb__strip-meta" id="ar-strip-grade-f">0 assets</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-ar-bottom-filter="failed">
          <span class="ab-wb__strip-title">Unreadable</span>
          <span class="ab-wb__strip-meta" id="ar-strip-failed">0 assets</span>
        </button>
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="ar-bottom-export" disabled>
            ${wbIcon(WB_ICONS.download)} Print / Save PDF
          </button>
          <span class="ab-wb__ready-tag" id="ar-bottom-ready">Load assets to audit</span>
        </div>
      </div>
    </footer>

    <div class="ar-print" id="ar-print" aria-hidden="true"></div>
  `;
  return page;
}
