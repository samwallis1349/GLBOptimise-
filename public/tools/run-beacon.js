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
  var ask = false; // the page wants to be asked about each export, and the file is held until it answers (25 Dec 2026)
  var early = []; // exports made before the page's first reply
  var waiting = {};
  var next = 0;
  function question(type, extra) {
    return new Promise(function (resolve) {
      var n = ++next + '-' + Math.random().toString(36).slice(2);
      waiting[n] = resolve;
      parent.postMessage(Object.assign({ type: type, n: n }, extra), '*');
    });
  }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== parent || !d || d.type !== 'assetbench:export-answer' || !waiting[d.n]) return;
    waiting[d.n](d.ok ? { n: d.n, prompted: d.prompted === true } : null);
    delete waiting[d.n];
  });
  /** For tools that save several input files together: resolves true if that's allowed. */
  window.abBatch = function (files) {
    if (runsOnly || !ask || files < 2) return Promise.resolve(true);
    return question('assetbench:batch', { files: files }).then(Boolean);
  };
  function hold(a) {
    var href = a.href, name = a.getAttribute('download') || '';
    var blob = href.indexOf('blob:') === 0 ? fetch(href).then(function (r) { return r.blob(); }).catch(function () { return null; }) : Promise.resolve(undefined);
    var decided = function () {
      if (!ask) { // the old rules after all
        blob.then(function (b) { if (b !== null && allow()) save(href, name, b); });
        return;
      }
      blob.then(function (b) {
        if (b === null) return;
        question('assetbench:export', { name: name, size: b ? b.size : 0 }).then(function (go) {
          if (!go) return;
          var ok = true;
          try { save(href, name, b, go.prompted); } catch (err) { ok = false; console.error(err); }
          parent.postMessage({ type: 'assetbench:export-saved', n: go.n, ok: ok }, '*');
        });
      });
    };
    if (left === null) { early.push(decided); parent.postMessage({ type: 'assetbench:uses?' }, '*'); } else decided();
  }
  // After a sign-in the save has no fresh click behind it, and some browsers block that: a button for the same file.
  function offer(href, name) {
    var bar = document.createElement('div');
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:12px;align-items:center;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px 12px;border-radius:12px;background:#15132b;color:#fff;font:600 14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4)';
    var a = document.createElement('a');
    a.href = href; a.download = name; a.__abOwn = true; a.textContent = 'Download your file';
    a.style.cssText = 'background:#f5a524;color:#15132b;padding:10px 14px;border-radius:8px;text-decoration:none;white-space:nowrap';
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Close');
    x.style.cssText = 'background:none;border:0;color:#fff;font-size:20px;min-width:32px;min-height:32px;cursor:pointer';
    x.onclick = function () { bar.remove(); };
    a.addEventListener('click', function () { setTimeout(function () { bar.remove(); }, 1000); });
    bar.append('Your file is ready.', a, x);
    document.body.appendChild(bar);
  }
  // How many exports are left, on the tool's own export buttons (the page sends the words; see DownloadGate.js).
  var note = '';
  var due = 0;
  function label() {
    due = 0;
    var seen = [];
    if (note) document.querySelectorAll('button, a[download]').forEach(function (b) {
      var words = (b.textContent || '').replace(/\s+/g, ' ').trim();
      if (words.length < 40 && /^\W*(export|download|save \w)|\band download$|\(zip\)$/i.test(words) && !/\b(sample|example|project|preset|settings|template|session|key|extension|app|windows|installer|layout|site)\b/i.test(words) && !b.__abOwn) { seen.push(b); if (b.getAttribute('data-ab-left') !== note) b.setAttribute('data-ab-left', note); }
    });
    document.querySelectorAll('[data-ab-left]').forEach(function (b) { if (seen.indexOf(b) < 0) b.removeAttribute('data-ab-left'); });
  }
  function soon() { if (!due) due = setTimeout(label, 200); }
  var labelling = false;
  function startLabels() {
    if (labelling || runsOnly || !document.body) return;
    labelling = true;
    var css = document.createElement('style');
    css.textContent = '[data-ab-left]::after{content:" · " attr(data-ab-left);font-size:.82em;font-weight:500;opacity:.85}';
    document.head.appendChild(css);
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
    soon();
  }

  function save(href, name, blob, prompted) {
    var link = document.createElement('a');
    link.href = blob ? URL.createObjectURL(blob) : href;
    link.download = name;
    link.style.display = 'none';
    link.__abAllowed = true;
    (document.body || document.documentElement).appendChild(link);
    click.call(link);
    link.remove();
    if (prompted) offer(link.href, name);
    else if (blob) setTimeout(function () { URL.revokeObjectURL(link.href); }, 60000);
  }
  if (!runsOnly) {
    window.addEventListener('message', function (e) {
      if (e.source === parent && e.data && e.data.type === 'assetbench:uses') {
        left = e.data.left;
        ask = e.data.ask === true;
        note = typeof e.data.note === 'string' ? e.data.note : '';
        if (document.body) startLabels(); else window.addEventListener('load', startLabels);
        soon();
        if (early.length) early.splice(0).forEach(function (f) { f(); });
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
  var isDownload = function (a) { return a && a.tagName === 'A' && a.hasAttribute('download') && !a.__abOwn; };
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (isDownload(this)) {
      if (!runsOnly && (ask || left === null)) { hold(this); return; }
      if (!allow()) return;
      this.__abAllowed = true;
    }
    return click.call(this);
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (!a || a.__abOwn) return;
    if (a.__abAllowed) { a.__abAllowed = false; return; }
    if (!runsOnly && (ask || left === null)) { e.preventDefault(); e.stopImmediatePropagation(); hold(a); return; }
    if (!allow()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
})();
