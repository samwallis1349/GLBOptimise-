/*
 * Tells Asset Bench that this framed tool was given a file (picked or dropped), so the site can count a run
 * (src/services/UsageService.js listens for 'assetbench:run'). The parent page can't see events inside a
 * sandboxed frame, so the frame reports them. Capture phase, so tools that stop their drop events still count.
 */
(function () {
  if (window.parent === window) return;
  var last = 0;
  function report() {
    var now = Date.now();
    if (now - last < 3000) return;
    last = now;
    window.parent.postMessage({ type: 'assetbench:run' }, '*');
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.type === 'file' && t.files && t.files.length) report();
  }, true);
  document.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) report();
  }, true);
})();
