/*
 * assetbench.co.uk -> www.assetbench.co.uk (25 Dec 2026). Loaded by one line in index.html and docs/index.html, only
 * on the non-www address or when keys are arriving. Licence keys live in localStorage, which each address keeps for
 * itself, so a plain server redirect would strand them: this hands them over first, in the part of the address after
 * '#' (never sent to a server), and www wipes that from the address bar before anything else runs.
 *   - a key already saved on www is never replaced, and the non-www copy is left where it is
 *   - path, query and #part are kept; /api never loads a page, so it isn't affected
 * This is the temporary redirect. Once confirmed, the permanent one is a Cloudflare Redirect Rule (301, not /api).
 */
(function () {
  var MAIN = 'assetbench_license_v1', PASS = 'assetbench_pipeline_pass_v1', PACK = 'assetbench_site_pack_v1';
  var TOOLS = 'assetbench_tool_licenses_v1', ORDERS = 'assetbench_shop_orders_v1';
  var MARK = '#ab-carry=';
  var KEY = /^[\w-]{6,80}$/;
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function parse(s) { try { return JSON.parse(s); } catch (e) { return null; } }
  function entry(v) { return !!v && typeof v === 'object' && typeof v.key === 'string' && KEY.test(v.key); }

  if (location.hostname === 'assetbench.co.uk') {
    var data = {}, any = false;
    [MAIN, PASS, PACK, TOOLS, ORDERS].forEach(function (k) { var v = read(k); if (v && v.length < 20000) { data[k] = v; any = true; } });
    var hash = location.hash;
    if (any) hash = MARK + encodeURIComponent(JSON.stringify({ hash: location.hash, data: data }));
    location.replace('https://www.assetbench.co.uk' + location.pathname + location.search + hash);
    return;
  }

  if (location.hash.indexOf(MARK) !== 0) return;
  var sent = null;
  try { sent = JSON.parse(decodeURIComponent(location.hash.slice(MARK.length))); } catch (e) { /* damaged: ignored */ }
  var back = sent && typeof sent.hash === 'string' && sent.hash.charAt(0) === '#' ? sent.hash : '';
  history.replaceState(history.state, '', location.pathname + location.search + back);
  if (!sent || !sent.data || typeof sent.data !== 'object') return;
  var got = sent.data;
  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage is off */ } }

  // one saved key each: only filled in when www has none
  [MAIN, PACK].forEach(function (k) { if (!read(k) && entry(parse(got[k]))) save(k, got[k]); });
  if (!read(PASS) && /^pp_[0-9a-f]{32}$/.test(got[PASS] || '')) save(PASS, got[PASS]);
  // one key per tool: only the tools www has no key for
  var theirs = parse(got[TOOLS]), mine = parse(read(TOOLS)) || {}, added = false;
  if (theirs && typeof theirs === 'object') {
    Object.keys(theirs).forEach(function (id) {
      if (/^[a-z0-9-]{1,60}$/.test(id) && !Object.prototype.hasOwnProperty.call(mine, id) && entry(theirs[id])) { mine[id] = theirs[id]; added = true; }
    });
  }
  if (added) save(TOOLS, JSON.stringify(mine));
  // shop orders: add the ones www doesn't list
  var orders = parse(got[ORDERS]), list = parse(read(ORDERS));
  if (!Array.isArray(list)) list = [];
  if (Array.isArray(orders)) {
    var fresh = orders.filter(function (o) {
      return o && /^AB-[A-Z0-9-]{6,40}$/.test(o.orderId) && /^[0-9a-f]{20,80}$/i.test(o.token) && !list.some(function (x) { return x && x.orderId === o.orderId; });
    });
    if (fresh.length) save(ORDERS, JSON.stringify(list.concat(fresh).slice(0, 12)));
  }
})();
