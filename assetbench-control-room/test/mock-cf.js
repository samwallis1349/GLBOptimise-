// TEST-ONLY mock of the Cloudflare GraphQL endpoint.
// It parses every query the Worker sends (catching GraphQL syntax errors) and
// returns synthetic rows shaped like the real API so the processing pipeline
// can be exercised offline. This data is never used by the deployed app.

import { parse } from 'graphql';

const VOCAB = {
  clientRequestHTTPHost: ['assetbench.co.uk', 'habitat.assetbench.co.uk', 'www.assetbench.co.uk'],
  requestHost: ['assetbench.co.uk', 'habitat.assetbench.co.uk'],
  clientRequestPath: ['/', '/tools/depreciation-calculator', '/tools/asset-register', '/tools/lease-calculator', '/pricing', '/blog/asset-guide', '/about', '/tools/roi-calculator', '/wp-login.php'],
  requestPath: ['/', '/tools/depreciation-calculator', '/tools/asset-register', '/tools/lease-calculator', '/pricing', '/blog/asset-guide', '/about', '/tools/roi-calculator'],
  edgeResponseStatus: [200, 304, 301, 404, 403, 500],
  cacheStatus: ['hit', 'miss', 'dynamic', 'expired', 'none'],
  clientDeviceType: ['desktop', 'mobile', 'tablet'],
  deviceType: ['desktop', 'mobile', 'tablet'],
  clientCountryName: ['GB', 'US', 'DE', 'IE', 'IN', 'FR'],
  countryName: ['GB', 'US', 'DE', 'IE', 'IN', 'FR'],
  userAgentBrowser: ['Chrome', 'Safari', 'Edge', 'Firefox'],
  userAgentOS: ['iOS', 'Windows', 'macOS', 'Android'],
  refererHost: ['', 'www.google.com', 'www.bing.com', 'assetbench.co.uk', 'chatgpt.com', 'www.linkedin.com', 'example-blog.co.uk', 'duckduckgo.com'],
  clientRefererHost: ['', 'www.google.com', 'assetbench.co.uk', 'www.bing.com'],
  userAgent: [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    'python-requests/2.31.0',
    '',
  ],
  verifiedBotCategory: ['', 'Search Engine Crawler', 'Monitoring & Analytics', 'AI Crawler'],
  action: ['block', 'managed_challenge', 'skip', 'log'],
  source: ['firewallManaged', 'firewallCustom', 'botFight', 'securityLevel'],
  scriptName: ['assetbench-control-room', 'assetbench-api'],
};

function rnd(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function valueOf(node) {
  switch (node.kind) {
    case 'ObjectValue':
      return Object.fromEntries(node.fields.map((f) => [f.name.value, valueOf(f.value)]));
    case 'ListValue':
      return node.values.map(valueOf);
    case 'IntValue':
    case 'FloatValue':
      return Number(node.value);
    case 'BooleanValue':
      return node.value;
    default:
      return node.value;
  }
}

function timeBuckets(filter, dim) {
  const s = Date.parse(filter.datetime_geq || `${filter.date_geq}T00:00:00Z`);
  const e = Date.parse(filter.datetime_leq || `${filter.date_leq}T00:00:00Z`);
  const step = dim === 'date' ? 86400e3 : 3600e3;
  const out = [];
  for (let t = Math.floor(s / step) * step; t <= e; t += step) out.push(t);
  return out;
}

function fieldsOf(sel, name) {
  const f = sel.selectionSet?.selections.find((x) => x.name.value === name);
  return f ? f.selectionSet.selections : null;
}

function genGroup(field, r) {
  const args = Object.fromEntries(field.arguments.map((a) => [a.name.value, valueOf(a.value)]));
  const filter = args.filter || {};
  const dimSel = fieldsOf(field, 'dimensions') || [];
  const dims = dimSel.map((d) => d.name.value);
  const timeDim = dims.find((d) => ['date', 'datetime', 'datetimeHour'].includes(d));
  let combos = [{}];
  for (const d of dims) {
    const vals =
      d === timeDim
        ? timeBuckets(filter, d).map((t) => (d === 'date' ? new Date(t).toISOString().slice(0, 10) : new Date(t).toISOString().replace('.000', '')))
        : VOCAB[d] || ['x'];
    combos = combos.flatMap((c) => vals.map((v) => ({ ...c, [d]: v })));
  }
  combos = combos.slice(0, args.limit || 100);
  return combos.map((dimsVal, i) => {
    const scale = 1 + (timeDim ? Math.sin(i / 3) * 0.3 + (i === combos.length - 3 ? 2.5 : 0) : 3 / (i + 1));
    const row = {};
    if (dims.length) row.dimensions = dimsVal;
    for (const s of field.selectionSet.selections) {
      const n = s.name.value;
      if (n === 'dimensions') continue;
      if (n === 'count') row.count = Math.round(200 * scale * (0.6 + r()));
      else if (['sum', 'avg', 'quantiles', 'uniq'].includes(n)) {
        row[n] = {};
        for (const m of s.selectionSet.selections) {
          const k = m.name.value;
          if (m.selectionSet) {
            // map fields e.g. countryMap
            const keyField = m.selectionSet.selections.map((x) => x.name.value).find((x) => VOCAB[x] || /Name|Status|Family/.test(x));
            const keyVals = VOCAB[keyField] || (keyField === 'uaBrowserFamily' ? ['Chrome', 'Safari'] : keyField === 'edgeResponseContentTypeName' ? ['html', 'js', 'css'] : ['a']);
            row[n][k] = keyVals.map((kv, j) =>
              Object.fromEntries(m.selectionSet.selections.map((x) => [x.name.value, x.name.value === keyField ? kv : Math.round((400 / (j + 1)) * scale * (0.6 + r()))]))
            );
          } else if (/bytes/i.test(k)) row[n][k] = Math.round(5e6 * scale * (0.6 + r()));
          else if (/Ms$|cpuTime/.test(k)) row[n][k] = Math.round(20 + 200 * r());
          else if (k === 'visits') row[n][k] = Math.round(60 * scale * (0.6 + r()));
          else if (k === 'uniques') row[n][k] = Math.round(120 * scale * (0.6 + r()));
          else if (k === 'pageViews') row[n][k] = Math.round(300 * scale * (0.6 + r()));
          else if (k === 'cachedRequests') row[n][k] = Math.round(500 * scale * (0.6 + r()));
          else row[n][k] = Math.round(1000 * scale * (0.6 + r()));
        }
      }
    }
    return row;
  });
}

export function makeMockFetch({ seed = 7, fail = [] } = {}) {
  const calls = [];
  const r = rnd(seed);
  const fn = async (url, init) => {
    const { query } = JSON.parse(init.body);
    const doc = parse(query); // throws on invalid GraphQL syntax
    calls.push(query);
    const viewer = doc.definitions[0].selectionSet.selections[0];
    const scope = viewer.selectionSet.selections[0];
    const node = {};
    for (const f of scope.selectionSet.selections) {
      const ds = f.name.value;
      if (fail.includes(ds)) {
        return new Response(JSON.stringify({ data: null, errors: [{ message: `mock: no access to ${ds}` }] }), { status: 200 });
      }
      if (ds === 'settings') {
        node.settings = Object.fromEntries(
          f.selectionSet.selections.map((s) => [s.name.value, { enabled: true, maxDuration: 86400 * 3, notOlderThan: 86400 * 31, maxPageSize: 10000 }])
        );
        continue;
      }
      node[f.alias ? f.alias.value : ds] = genGroup(f, r);
    }
    return new Response(JSON.stringify({ data: { viewer: { [scope.name.value]: [node] } } }), { status: 200 });
  };
  fn.calls = calls;
  return fn;
}

export function memoryKV() {
  const m = new Map();
  return {
    async get(k, type) {
      const v = m.get(k);
      if (v === undefined) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) {
      m.set(k, v);
    },
    async delete(k) {
      m.delete(k);
    },
    _map: m,
  };
}
