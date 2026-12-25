/*
 * Runs inside each framed tool (public/tools/*). The parent page can't see events inside a sandboxed frame, so the
 * frame reports them:
 *  - a file picked or dropped counts a run (src/services/UsageService.js listens for 'assetbench:run');
 *  - each download spends one of the tool's free downloads (14 Nov 2026; src/services/DownloadGate.js). The page
 *    says how many are left ('assetbench:uses', -1 = no limit); a download goes through while there are some and is
 *    reported ('assetbench:spent'), and with none left it's stopped and the page shows the pricing block
 *    ('assetbench:locked'). Files saved together within 1.5s count as one.
 *  - Security (21 Dec 2026): top-level visits directly to /tools/<slug>/index.html redirect to the gated tool route
 *    so visitors cannot escape the parent frame's download gate, and downloads fail closed while awaiting parent reply.
 * Capture phase, so tools that stop their own events still count.
 */
(function () {
  var runsOnly = !!(document.currentScript && document.currentScript.hasAttribute('data-runs-only'));

  // Block direct top-level escape to /tools/<slug>/index.html (outside the parent gated shell)
  if (window.parent === window) {
    var host = (window.location && window.location.hostname) || '';
    var isLocalDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) && /(?:^|[?&])dev=1(?:&|$)/.test(window.location.search || '');
    if (!isLocalDev) {
      var m = (window.location.pathname || '').match(/^\/tools\/([^/]+)(?:\/|$)/);
      var folder = m ? m[1] : '';
      var ROUTE_MAP = {
        'mockup-studio': '/merch-studio',
        'tshirt-tool': '/merch-studio',
        'studio-bench': '/tools',
      };
      var dest = ROUTE_MAP[folder] || (folder ? '/' + folder : '/tools');
      try {
        window.location.replace(dest);
      } catch (_) {
        window.location.href = dest;
      }
    }
    return;
  }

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

  // ── Free downloads & download analytics ──
  var left = runsOnly ? -1 : null; // fail-closed while null until parent replies with authoritative remaining uses
  var spentAt = 0;
  var dlReportedAt = 0;
  var SAME_USE_MS = 1500;
  if (!runsOnly) {
    window.addEventListener('message', function (e) {
      if (e.source === parent && e.data && e.data.type === 'assetbench:uses') {
        left = e.data.left;
      }
    });
    parent.postMessage({ type: 'assetbench:uses?' }, '*');
    // Retry handshake once in case parent listener mounted slightly after iframe load
    setTimeout(function () {
      if (left === null) parent.postMessage({ type: 'assetbench:uses?' }, '*');
    }, 450);
  }
  function reportDownload() {
    var now = Date.now();
    if (now - dlReportedAt < SAME_USE_MS) return;
    dlReportedAt = now;
    parent.postMessage({ type: 'assetbench:download' }, '*');
  }
  function allow() {
    var now = Date.now();
    if (left !== null && left !== 0 && now - spentAt < SAME_USE_MS) return true; // part of the same save
    if (runsOnly || left === -1) {
      reportDownload();
      return true;
    }
    if (left === null) {
      // Handshake not yet complete (or parent blocked): ask parent again and refuse to leak a free download
      parent.postMessage({ type: 'assetbench:uses?' }, '*');
      return false;
    }
    if (left <= 0) {
      parent.postMessage({ type: 'assetbench:locked' }, '*');
      return false;
    }
    spentAt = now;
    if (typeof left === 'number') left = Math.max(0, left - 1);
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
