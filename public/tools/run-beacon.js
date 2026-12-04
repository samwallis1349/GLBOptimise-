/*
 * Runs inside each framed tool (public/tools/*). The parent page can't see events inside a sandboxed frame, so the
 * frame reports them:
 *  - a file picked or dropped counts a run (src/services/UsageService.js listens for 'assetbench:run');
 *  - each download spends one of the tool's free downloads (14 Nov 2026; src/services/DownloadGate.js). The page
 *    says how many are left ('assetbench:uses', -1 = no limit); a download goes through while there are some and is
 *    reported ('assetbench:spent'), and with none left it's stopped and the page shows the pricing block
 *    ('assetbench:locked'). Files saved together within a few seconds count as one.
 * Capture phase, so tools that stop their own events still count.
 */
(function () {
  if (window.parent === window) return;
  var parent = window.parent;
  var last = 0;
  function report() {
    var now = Date.now();
    if (now - last < 3000) return;
    last = now;
    parent.postMessage({ type: 'assetbench:run' }, '*');
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.type === 'file' && t.files && t.files.length) report();
  }, true);
  document.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) report();
  }, true);

  // 2 Dec 2026 (user: check the tool run counts across habitat are correct): <script ... data-runs-only> counts runs
  // but leaves downloads alone, for the built tools (palm-bake, model-splitter, mockup-studio) that never had the
  // beacon - their runs were never counted - without also switching on the free-download limit there.
  if (document.currentScript && document.currentScript.hasAttribute('data-runs-only')) return;

  // ── Free downloads ──
  var left = null; // null until the page answers (then let downloads through and report them)
  var spentAt = 0;
  window.addEventListener('message', function (e) {
    if (e.source === parent && e.data && e.data.type === 'assetbench:uses') left = e.data.left;
  });
  parent.postMessage({ type: 'assetbench:uses?' }, '*');
  function allow() {
    var now = Date.now();
    if (now - spentAt < 4000) return true; // part of the same save
    if (left === -1) return true;
    if (left === 0) { parent.postMessage({ type: 'assetbench:locked' }, '*'); return false; }
    spentAt = now;
    if (typeof left === 'number') left -= 1;
    parent.postMessage({ type: 'assetbench:spent' }, '*');
    return true;
  }
  var isDownload = function (a) { return a && a.tagName === 'A' && a.hasAttribute('download'); };
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (isDownload(this)) {
      if (!allow()) return;
      this.__abAllowed = true;
    }
    return click.call(this);
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (!a) return;
    if (a.__abAllowed) { a.__abAllowed = false; return; }
    if (!allow()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
})();
