// Builds the dashboard payload from real Cloudflare GraphQL Analytics data.
// Each source is fetched independently; a failure in one never blocks the rest
// and is reported to the UI as "unavailable" with the reason.

import { gql, lit, adaptive, getSettings } from './gql.js';
import { classifyAgent, classifyReferrer, normalisePath, toolName } from './classify.js';
import { buildInsights } from './insights.js';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
export const PERIODS = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 };
export const SITES = ['all', 'main', 'habitat'];

const iso = (ms) => new Date(ms).toISOString();
const ymd = (ms) => iso(ms).slice(0, 10);
const sumBy = (rows, f) => rows.reduce((a, r) => a + (Number(f(r)) || 0), 0);
export const pct = (cur, prev) => (prev > 0 && Number.isFinite(cur) ? ((cur - prev) / prev) * 100 : null);

export function windowFor(period, now = Date.now()) {
  if (period === '24h') {
    const end = Math.floor(now / HOUR) * HOUR;
    return { hourly: true, end, start: end - DAY, prevStart: end - 2 * DAY, days: 1, buckets: 24 };
  }
  const n = PERIODS[period];
  const end = Math.floor(now / DAY) * DAY; // complete UTC days only, so comparisons are fair
  return { hourly: false, end, start: end - n * DAY, prevStart: end - 2 * n * DAY, days: n, buckets: n };
}

async function timed(diag, name, fn) {
  const t0 = Date.now();
  try {
    const r = await fn();
    const status = r?.status || 'ok';
    diag.push({ name, status, ms: Date.now() - t0, note: r?.message || r?.coverage?.note || null });
    return r;
  } catch (e) {
    diag.push({ name, status: 'error', ms: Date.now() - t0, note: e.message });
    return { status: 'error', message: e.message, kind: e.kind };
  }
}

// ---------------------------------------------------------------------------
// Zone-wide traffic (httpRequests1dGroups / 1hGroups). Covers every hostname in
// the zone, including habitat. Long retention on every plan.

async function zoneTraffic(ctx, w) {
  const ds = w.hourly ? 'httpRequests1hGroups' : 'httpRequests1dGroups';
  const dim = w.hourly ? 'datetime' : 'date';
  const rng = (from) =>
    w.hourly
      ? { datetime_geq: iso(from), datetime_leq: iso(w.end - HOUR) }
      : { date_geq: ymd(from), date_leq: ymd(w.end - DAY) };
  const maps =
    'countryMap{clientCountryName requests threats bytes} responseStatusMap{edgeResponseStatus requests} browserMap{uaBrowserFamily pageViews} contentTypeMap{edgeResponseContentTypeName requests bytes}';
  const q = (rich, from) =>
    `{viewer{zones(filter:{zoneTag:${lit(ctx.cfg.zoneId)}}){rows:${ds}(limit:500,filter:${lit(rng(from))},orderBy:[${dim}_ASC]){dimensions{${dim}} sum{requests pageViews bytes cachedRequests cachedBytes threats ${rich ? maps : ''}} uniq{uniques}}}}}`;

  const attempts = [
    [true, w.prevStart],
    [false, w.prevStart],
    [true, w.start],
    [false, w.start],
  ];
  let data, used, lastErr;
  for (const a of attempts) {
    try {
      data = await gql(ctx, q(a[0], a[1]));
      used = a;
      break;
    } catch (e) {
      lastErr = e;
      if (e.kind === 'auth' || e.kind === 'network' || e.kind === 'rate' || e.kind === 'budget') throw e;
    }
  }
  if (!data) throw lastErr;
  const rows = (data.viewer?.zones?.[0]?.rows || []).map((r) => ({
    t: Date.parse(w.hourly ? r.dimensions.datetime : `${r.dimensions.date}T00:00:00Z`),
    requests: r.sum.requests,
    pageViews: r.sum.pageViews,
    bytes: r.sum.bytes,
    cachedRequests: r.sum.cachedRequests,
    cachedBytes: r.sum.cachedBytes,
    threats: r.sum.threats,
    uniques: r.uniq?.uniques ?? 0,
    maps: r.sum,
  }));
  const cur = rows.filter((r) => r.t >= w.start);
  const prev = rows.filter((r) => r.t < w.start);
  const totals = (rs) => ({
    requests: sumBy(rs, (r) => r.requests),
    pageViews: sumBy(rs, (r) => r.pageViews),
    bytes: sumBy(rs, (r) => r.bytes),
    cachedRequests: sumBy(rs, (r) => r.cachedRequests),
    cachedBytes: sumBy(rs, (r) => r.cachedBytes),
    threats: sumBy(rs, (r) => r.threats),
    uniquesSum: sumBy(rs, (r) => r.uniques),
  });
  const T = totals(cur);
  const P = prev.length >= Math.floor(w.buckets * 0.9) ? totals(prev) : null;

  const agg = (rs, mapName, key, fields) => {
    const m = new Map();
    for (const r of rs) {
      for (const it of r.maps?.[mapName] || []) {
        const k = it[key];
        const cur = m.get(k) || { name: k };
        for (const f of fields) cur[f] = (cur[f] || 0) + (it[f] || 0);
        m.set(k, cur);
      }
    }
    return [...m.values()].sort((a, b) => b[fields[0]] - a[fields[0]]);
  };
  const rich = used[0];
  const series = cur.map(({ maps, ...r }) => r);
  const prevSeries = prev.map(({ maps, ...r }) => r);

  return {
    status: 'ok',
    message: rich ? null : 'Breakdown maps unavailable; totals only',
    data: {
      scope: 'Whole zone (all hostnames, incl. bots)',
      totals: T,
      prevTotals: P,
      avgDailyUniques: w.hourly ? null : T.uniquesSum / Math.max(1, cur.length),
      deltas: P
        ? {
            requests: pct(T.requests, P.requests),
            pageViews: pct(T.pageViews, P.pageViews),
            bytes: pct(T.bytes, P.bytes),
            uniques: pct(T.uniquesSum, P.uniquesSum),
            threats: pct(T.threats, P.threats),
          }
        : null,
      series,
      prevSeries,
      spikes: detectSpikes(series, 'requests'),
      countries: rich ? agg(cur, 'countryMap', 'clientCountryName', ['requests', 'threats', 'bytes']).slice(0, 25) : null,
      prevCountries: rich && prev.length ? agg(prev, 'countryMap', 'clientCountryName', ['requests']).slice(0, 25) : null,
      statusCodes: rich ? agg(cur, 'responseStatusMap', 'edgeResponseStatus', ['requests']) : null,
      browsers: rich ? agg(cur, 'browserMap', 'uaBrowserFamily', ['pageViews']).slice(0, 12) : null,
      contentTypes: rich ? agg(cur, 'contentTypeMap', 'edgeResponseContentTypeName', ['requests', 'bytes']).slice(0, 10) : null,
    },
  };
}

/** Robust spike detection: median + 4×MAD and at least 2× median. */
export function detectSpikes(series, field, minValue = 20) {
  const vals = series.map((p) => p[field] || 0);
  if (vals.length < 6) return [];
  const sorted = [...vals].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)];
  const mad = [...vals.map((v) => Math.abs(v - med))].sort((a, b) => a - b)[Math.floor(vals.length / 2)] || 0;
  const threshold = Math.max(med * 2, med + 4 * 1.4826 * mad, minValue);
  return series
    .filter((p) => (p[field] || 0) > threshold)
    .map((p) => ({ t: p.t, value: p[field], median: med, ratio: med > 0 ? p[field] / med : null }));
}

// ---------------------------------------------------------------------------
// Hostname-aware edge data (httpRequestsAdaptiveGroups). Sampled; retention and
// query width depend on plan, which we discover from the settings node.

function hostFilter(ctx, site) {
  if (site === 'all') return {};
  return { clientRequestHTTPHost_in: ctx.cfg.sites[site].hosts };
}

async function edgeData(ctx, w, site, settings) {
  const sdim = w.hourly ? 'datetimeHour' : 'date';
  const base = {
    scope: 'zone',
    dataset: 'httpRequestsAdaptiveGroups',
    limit: settings.zone?.httpRequestsAdaptiveGroups,
    startMs: w.start,
    endMs: w.end,
    baseFilter: hostFilter(ctx, site),
  };
  const [core, pages] = await Promise.all([
    adaptive(ctx, {
      ...base,
      subs: {
        hosts: { dims: ['clientRequestHTTPHost'], fields: 'count sum{edgeResponseBytes visits}', orderBy: 'count_DESC', limit: 20 },
        series: { dims: [sdim], fields: 'count sum{edgeResponseBytes visits}', orderBy: `${sdim}_ASC`, limit: 1000 },
        status: { dims: ['edgeResponseStatus'], fields: 'count', orderBy: 'count_DESC', limit: 40 },
        cache: { dims: ['cacheStatus'], fields: 'count sum{edgeResponseBytes}', orderBy: 'count_DESC', limit: 20 },
        devices: { dims: ['clientDeviceType'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 10 },
        countries: { dims: ['clientCountryName'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 30 },
        browsers: { dims: ['userAgentBrowser'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 15 },
      },
    }),
    adaptive(ctx, {
      ...base,
      subs: {
        pages: {
          dims: ['clientRequestHTTPHost', 'clientRequestPath'],
          filter: { edgeResponseContentTypeName: 'html' },
          fields: 'count sum{visits}',
          orderBy: 'count_DESC',
          limit: 80,
        },
        notFound: { dims: ['clientRequestPath'], filter: { edgeResponseStatus: 404 }, fields: 'count', orderBy: 'count_DESC', limit: 15 },
        serverErrors: {
          dims: ['clientRequestPath', 'edgeResponseStatus'],
          filter: { edgeResponseStatus_geq: 500 },
          fields: 'count',
          orderBy: 'count_DESC',
          limit: 15,
        },
        agents: { dims: ['userAgent'], fields: 'count', orderBy: 'count_DESC', limit: 100 },
        google: { dims: [sdim], filter: { userAgent_like: '%Googlebot%' }, fields: 'count', orderBy: `${sdim}_ASC`, limit: 1000 },
        bing: { dims: [sdim], filter: { userAgent_like: '%bingbot%' }, fields: 'count', orderBy: `${sdim}_ASC`, limit: 1000 },
      },
    }),
  ]);
  if (core.status !== 'ok') return core;

  const toT = (v) => Date.parse(w.hourly ? v : `${v}T00:00:00Z`);
  const d = core.data;
  const p = pages.status === 'ok' ? pages.data : null;

  // Bots by user agent (estimated)
  let bots = null;
  if (p) {
    const groups = new Map();
    const names = new Map();
    let total = 0;
    for (const r of p.agents) {
      total += r.count;
      const c = classifyAgent(r.userAgent);
      groups.set(c.group, (groups.get(c.group) || 0) + r.count);
      if (c.bot) {
        const cur = names.get(c.name) || { name: c.name, group: c.group, count: 0 };
        cur.count += r.count;
        names.set(c.name, cur);
      }
    }
    const series = (rows) => rows.map((r) => ({ t: toT(r[sdim]), count: r.count })).sort((a, b) => a.t - b.t);
    bots = {
      sampleTotal: total,
      groups: [...groups.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      crawlers: [...names.values()].sort((a, b) => b.count - a.count).slice(0, 20),
      googlebot: series(p.google),
      bingbot: series(p.bing),
    };
  }

  const series = d.series
    .map((r) => ({ t: toT(r[sdim]), requests: r.count, bytes: r['sum.edgeResponseBytes'], visits: r['sum.visits'] }))
    .sort((a, b) => a.t - b.t);

  return {
    status: 'ok',
    coverage: core.coverage,
    message: pages.status !== 'ok' ? `Page/bot detail: ${pages.message}` : null,
    data: {
      scope: site === 'all' ? 'All hostnames' : ctx.cfg.sites[site].hosts.join(', '),
      sampled: true,
      totals: {
        requests: sumBy(d.hosts, (r) => r.count),
        bytes: sumBy(d.hosts, (r) => r['sum.edgeResponseBytes']),
        visits: sumBy(d.hosts, (r) => r['sum.visits']),
      },
      hosts: d.hosts.map((r) => ({ name: r.clientRequestHTTPHost, requests: r.count, bytes: r['sum.edgeResponseBytes'], visits: r['sum.visits'] })),
      series,
      spikes: detectSpikes(series, 'requests'),
      status: d.status.map((r) => ({ code: r.edgeResponseStatus, count: r.count })).sort((a, b) => b.count - a.count),
      cache: d.cache.map((r) => ({ name: r.cacheStatus, count: r.count, bytes: r['sum.edgeResponseBytes'] })),
      devices: d.devices.map((r) => ({ name: r.clientDeviceType || 'unknown', count: r.count, visits: r['sum.visits'] })),
      countries: d.countries.map((r) => ({ name: r.clientCountryName, count: r.count, visits: r['sum.visits'] })),
      browsers: d.browsers.map((r) => ({ name: r.userAgentBrowser || 'unknown', count: r.count, visits: r['sum.visits'] })),
      pages: p
        ? p.pages.map((r) => ({ host: r.clientRequestHTTPHost, path: r.clientRequestPath, requests: r.count, visits: r['sum.visits'] }))
        : null,
      notFound: p ? p.notFound.map((r) => ({ path: r.clientRequestPath, count: r.count })) : null,
      serverErrors: p ? p.serverErrors.map((r) => ({ path: r.clientRequestPath, code: r.edgeResponseStatus, count: r.count })) : null,
      bots,
    },
  };
}

// Fields that are not available on every plan are isolated in their own queries.
async function edgeVerifiedBots(ctx, w, site, settings) {
  const r = await adaptive(ctx, {
    scope: 'zone',
    dataset: 'httpRequestsAdaptiveGroups',
    limit: settings.zone?.httpRequestsAdaptiveGroups,
    startMs: w.start,
    endMs: w.end,
    baseFilter: hostFilter(ctx, site),
    maxChunks: 1,
    subs: {
      verified: { dims: ['verifiedBotCategory'], fields: 'count', orderBy: 'count_DESC', limit: 30 },
    },
  });
  if (r.status !== 'ok') return r;
  const rows = r.data.verified.map((x) => ({ name: x.verifiedBotCategory || '', count: x.count }));
  const total = sumBy(rows, (x) => x.count);
  const verified = rows.filter((x) => x.name);
  return {
    status: 'ok',
    coverage: r.coverage,
    data: { total, verifiedTotal: sumBy(verified, (x) => x.count), categories: verified },
  };
}

async function edgeTiming(ctx, w, site, settings) {
  const r = await adaptive(ctx, {
    scope: 'zone',
    dataset: 'httpRequestsAdaptiveGroups',
    limit: settings.zone?.httpRequestsAdaptiveGroups,
    startMs: w.start,
    endMs: w.end,
    baseFilter: hostFilter(ctx, site),
    maxChunks: 1,
    subs: {
      timing: {
        dims: ['clientRequestHTTPHost'],
        fields: 'count avg{originResponseDurationMs edgeTimeToFirstByteMs}',
        orderBy: 'count_DESC',
        limit: 10,
      },
    },
  });
  if (r.status !== 'ok') return r;
  return {
    status: 'ok',
    coverage: r.coverage,
    data: r.data.timing.map((x) => ({
      host: x.clientRequestHTTPHost,
      requests: x.count,
      originMs: x['avg.originResponseDurationMs'],
      ttfbMs: x['avg.edgeTimeToFirstByteMs'],
    })),
  };
}

// Real-browser page timings from Web Analytics. Used when the plan doesn't
// expose edge timing fields. Cloudflare reports these in microseconds.
async function rumTiming(ctx, w, site, settings) {
  if (!ctx.cfg.accountId) return { status: 'unavailable', message: 'CF_ACCOUNT_ID not set' };
  const tags = rumTags(ctx, site);
  if (!tags.length) return { status: 'unavailable', message: 'Web Analytics site tag not configured for this site' };
  const r = await adaptive(ctx, {
    scope: 'account',
    dataset: 'rumPerformanceEventsAdaptiveGroups',
    limit: settings.account?.rumPerformanceEventsAdaptiveGroups || settings.account?.rumPageloadEventsAdaptiveGroups,
    startMs: w.start,
    endMs: w.end,
    baseFilter: { siteTag_in: tags },
    maxChunks: 1,
    subs: {
      timing: {
        dims: ['requestHost'],
        fields: 'count avg{requestTime responseTime firstContentfulPaint pageLoadTime}',
        orderBy: 'count_DESC',
        limit: 10,
      },
    },
  });
  if (r.status !== 'ok') return r;
  const ms = (v) => (v == null ? null : v / 1000);
  return {
    status: 'ok',
    coverage: r.coverage,
    source: 'rum',
    data: r.data.timing.map((x) => ({
      host: x.requestHost,
      requests: x.count,
      ttfbMs: ms(x['avg.requestTime']),
      fcpMs: ms(x['avg.firstContentfulPaint']),
      loadMs: ms(x['avg.pageLoadTime']),
    })),
  };
}

async function timingWithFallback(ctx, w, site, settings) {
  const edge = await edgeTiming(ctx, w, site, settings).catch((e) => ({ status: 'error', message: String(e.message || e) }));
  if (edge.status === 'ok' && edge.data.length) return edge;
  const rum = await rumTiming(ctx, w, site, settings);
  return rum.status === 'ok' ? rum : edge;
}

async function edgeReferrers(ctx, w, site, settings) {
  const r = await adaptive(ctx, {
    scope: 'zone',
    dataset: 'httpRequestsAdaptiveGroups',
    limit: settings.zone?.httpRequestsAdaptiveGroups,
    startMs: w.start,
    endMs: w.end,
    baseFilter: hostFilter(ctx, site),
    maxChunks: 2,
    subs: {
      refs: {
        dims: ['clientRefererHost'],
        filter: { edgeResponseContentTypeName: 'html' },
        fields: 'count sum{visits}',
        orderBy: 'count_DESC',
        limit: 50,
      },
    },
  });
  if (r.status !== 'ok') return r;
  return { status: 'ok', coverage: r.coverage, data: r.data.refs.map((x) => ({ host: x.clientRefererHost, visits: x['sum.visits'], views: x.count })) };
}

// ---------------------------------------------------------------------------
// Cloudflare Web Analytics (RUM beacon): real browsers only — the best source
// for page views, referrers, devices and countries of human visitors.

function rumTags(ctx, site) {
  const s = ctx.cfg.sites;
  const tags = site === 'all' ? [s.main.rumTag, s.habitat.rumTag] : [s[site].rumTag];
  return tags.filter(Boolean);
}

async function rumData(ctx, w, site, settings) {
  if (!ctx.cfg.accountId) return { status: 'unavailable', message: 'CF_ACCOUNT_ID not set' };
  const tags = rumTags(ctx, site);
  if (!tags.length) return { status: 'unavailable', message: 'Web Analytics site tag not configured for this site' };
  const sdim = w.hourly ? 'datetimeHour' : 'date';
  const limit = settings.account?.rumPageloadEventsAdaptiveGroups;
  const base = { scope: 'account', dataset: 'rumPageloadEventsAdaptiveGroups', limit, baseFilter: { siteTag_in: tags } };
  const [cur, prev] = await Promise.all([
    adaptive(ctx, {
      ...base,
      startMs: w.start,
      endMs: w.end,
      subs: {
        series: { dims: [sdim], fields: 'count sum{visits}', orderBy: `${sdim}_ASC`, limit: 1000 },
        hosts: { dims: ['requestHost'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 10 },
        paths: { dims: ['requestHost', 'requestPath'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 150 },
        referers: { dims: ['refererHost'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 60 },
        pathRefs: { dims: ['requestPath', 'refererHost'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 400 },
        countries: { dims: ['countryName'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 30 },
        devices: { dims: ['deviceType'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 10 },
        browsers: { dims: ['userAgentBrowser'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 15 },
        os: { dims: ['userAgentOS'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 10 },
      },
    }),
    adaptive(ctx, {
      ...base,
      startMs: w.prevStart,
      endMs: w.start,
      subs: {
        hosts: { dims: ['requestHost'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 10 },
        paths: { dims: ['requestHost', 'requestPath'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 150 },
        referers: { dims: ['refererHost'], fields: 'count sum{visits}', orderBy: 'count_DESC', limit: 60 },
      },
    }).catch((e) => ({ status: 'error', message: e.message })),
  ]);
  if (cur.status !== 'ok') return cur;
  const d = cur.data;
  const own = [...ctx.cfg.sites.main.hosts, ...ctx.cfg.sites.habitat.hosts];
  const toT = (v) => Date.parse(w.hourly ? v : `${v}T00:00:00Z`);
  const prevOk = prev.status === 'ok' && !prev.coverage.partial;

  const pathAgg = (rows) => {
    const m = new Map();
    for (const r of rows) {
      const path = normalisePath(r.requestPath);
      const key = `${r.requestHost}${path}`;
      const c = m.get(key) || { host: r.requestHost, path, views: 0, visits: 0 };
      c.views += r.count;
      c.visits += r['sum.visits'] || 0;
      m.set(key, c);
    }
    return m;
  };
  const curPaths = pathAgg(d.paths);
  const prevPaths = prevOk ? pathAgg(prev.data.paths) : null;
  const pages = [...curPaths.entries()]
    .map(([k, v]) => {
      const pv = prevPaths ? prevPaths.get(k) : null;
      return { ...v, prevViews: prevPaths ? pv?.views || 0 : null, change: prevPaths ? pct(v.views, pv?.views || 0) : null };
    })
    .sort((a, b) => b.views - a.views);

  // Referrers → sources (external entrances only)
  const sources = new Map();
  const kinds = new Map();
  for (const r of d.referers) {
    const c = classifyReferrer(r.refererHost, own);
    if (c.kind === 'Internal') continue;
    const v = r['sum.visits'] || 0;
    const s = sources.get(c.source) || { name: c.source, kind: c.kind, visits: 0, views: 0 };
    s.visits += v;
    s.views += r.count;
    sources.set(c.source, s);
    kinds.set(c.kind, (kinds.get(c.kind) || 0) + v);
  }
  const prevKinds = new Map();
  if (prevOk) {
    for (const r of prev.data.referers) {
      const c = classifyReferrer(r.refererHost, own);
      if (c.kind !== 'Internal') prevKinds.set(c.kind, (prevKinds.get(c.kind) || 0) + (r['sum.visits'] || 0));
    }
  }
  // Per-page search entrances
  const searchByPath = new Map();
  for (const r of d.pathRefs) {
    const c = classifyReferrer(r.refererHost, own);
    if (c.kind !== 'Search') continue;
    const p = normalisePath(r.requestPath);
    searchByPath.set(p, (searchByPath.get(p) || 0) + (r['sum.visits'] || 0));
  }

  const totals = { views: sumBy(d.hosts, (r) => r.count), visits: sumBy(d.hosts, (r) => r['sum.visits']) };
  const prevTotals = prevOk
    ? { views: sumBy(prev.data.hosts, (r) => r.count), visits: sumBy(prev.data.hosts, (r) => r['sum.visits']) }
    : null;
  const series = d.series.map((r) => ({ t: toT(r[sdim]), views: r.count, visits: r['sum.visits'] })).sort((a, b) => a.t - b.t);
  const simple = (rows, key) => rows.map((r) => ({ name: r[key] || 'unknown', views: r.count, visits: r['sum.visits'] }));

  return {
    status: 'ok',
    coverage: cur.coverage,
    message: prevOk ? null : 'Previous-period comparison unavailable for Web Analytics',
    data: {
      totals,
      prevTotals,
      deltas: prevTotals ? { views: pct(totals.views, prevTotals.views), visits: pct(totals.visits, prevTotals.visits) } : null,
      series,
      spikes: detectSpikes(series, 'visits', 10),
      hosts: simple(d.hosts, 'requestHost'),
      pages: pages.slice(0, 100).map((p) => ({ ...p, searchVisits: searchByPath.get(p.path) || 0 })),
      sources: [...sources.values()].sort((a, b) => b.visits - a.visits).slice(0, 25),
      kinds: [...kinds.entries()]
        .map(([name, visits]) => ({ name, visits, prevVisits: prevOk ? prevKinds.get(name) || 0 : null }))
        .sort((a, b) => b.visits - a.visits),
      countries: simple(d.countries, 'countryName'),
      devices: simple(d.devices, 'deviceType'),
      browsers: simple(d.browsers, 'userAgentBrowser'),
      os: simple(d.os, 'userAgentOS'),
    },
  };
}

// ---------------------------------------------------------------------------

async function securityEvents(ctx, w, site, settings) {
  const r = await adaptive(ctx, {
    scope: 'zone',
    dataset: 'firewallEventsAdaptiveGroups',
    limit: settings.zone?.firewallEventsAdaptiveGroups,
    startMs: w.start,
    endMs: w.end,
    baseFilter: site === 'all' ? {} : { clientRequestHTTPHost_in: ctx.cfg.sites[site].hosts },
    maxChunks: 2,
    subs: {
      actions: { dims: ['action'], fields: 'count', orderBy: 'count_DESC', limit: 20 },
      sources: { dims: ['source'], fields: 'count', orderBy: 'count_DESC', limit: 20 },
      countries: { dims: ['clientCountryName'], fields: 'count', orderBy: 'count_DESC', limit: 10 },
      paths: { dims: ['clientRequestPath'], fields: 'count', orderBy: 'count_DESC', limit: 10 },
    },
  });
  if (r.status !== 'ok') return r;
  const d = r.data;
  const blockedActions = /block|challenge|drop|jschallenge|managed_challenge|connection_close/i;
  return {
    status: 'ok',
    coverage: r.coverage,
    data: {
      total: sumBy(d.actions, (x) => x.count),
      blocked: sumBy(d.actions.filter((x) => blockedActions.test(x.action)), (x) => x.count),
      actions: d.actions.map((x) => ({ name: x.action, count: x.count })),
      sources: d.sources.map((x) => ({ name: x.source, count: x.count })),
      countries: d.countries.map((x) => ({ name: x.clientCountryName, count: x.count })),
      paths: d.paths.map((x) => ({ name: x.clientRequestPath, count: x.count })),
    },
  };
}

async function workersPerf(ctx, w, settings) {
  if (!ctx.cfg.accountId) return { status: 'unavailable', message: 'CF_ACCOUNT_ID not set' };
  const r = await adaptive(ctx, {
    scope: 'account',
    dataset: 'workersInvocationsAdaptive',
    limit: settings.account?.workersInvocationsAdaptive,
    startMs: w.start,
    endMs: w.end,
    maxChunks: 2,
    subs: {
      scripts: {
        dims: ['scriptName'],
        fields: 'sum{requests errors subrequests} quantiles{cpuTimeP50 cpuTimeP99}',
        orderBy: 'sum_requests_DESC',
        limit: 20,
      },
    },
  });
  if (r.status !== 'ok') return r;
  return {
    status: 'ok',
    coverage: r.coverage,
    data: r.data.scripts.map((x) => ({
      name: x.scriptName,
      requests: x['sum.requests'],
      errors: x['sum.errors'],
      subrequests: x['sum.subrequests'],
      cpuP50: x['quantiles.cpuTimeP50'],
      cpuP99: x['quantiles.cpuTimeP99'],
    })),
  };
}

// ---------------------------------------------------------------------------

export async function buildDashboard(env, cfg, period, site) {
  const ctx = { env, cfg, stats: { requests: 0 }, maxSubrequests: cfg.maxSubrequests };
  const w = windowFor(period);
  const diag = [];
  let settings = { zone: null, account: null };
  try {
    settings = await getSettings(ctx);
  } catch (e) {
    diag.push({ name: 'Plan limits', status: 'error', note: e.message });
  }

  const [zone, edge, rum, verified, timing, referrers, security, workers] = await Promise.all([
    timed(diag, 'Zone traffic', () => zoneTraffic(ctx, w)),
    timed(diag, 'Edge requests (by host)', () => edgeData(ctx, w, site, settings)),
    timed(diag, 'Web Analytics (visitors)', () => rumData(ctx, w, site, settings)),
    timed(diag, 'Verified bots', () => edgeVerifiedBots(ctx, w, site, settings)),
    timed(diag, 'Edge timing', () => timingWithFallback(ctx, w, site, settings)),
    timed(diag, 'Edge referrers', () => edgeReferrers(ctx, w, site, settings)),
    timed(diag, 'Security events', () => securityEvents(ctx, w, site, settings)),
    timed(diag, 'Workers', () => workersPerf(ctx, w, settings)),
  ]);

  // On plans without edge referrer fields, Web Analytics already supplies referrers.
  const refs =
    referrers.status !== 'ok' && rum.status === 'ok'
      ? { status: 'unavailable', message: 'Not in your plan: referrers come from Web Analytics instead' }
      : referrers;
  const sources = { zone, edge, rum, verified, timing, referrers: refs, security, workers };
  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    period,
    site,
    siteLabel: site === 'all' ? 'All sites' : cfg.sites[site].label,
    window: { start: iso(w.start), end: iso(w.end), prevStart: iso(w.prevStart), hourly: w.hourly, days: w.days },
    toolPattern: cfg.toolPatternSource,
    sources,
    diagnostics: diag,
    apiRequests: ctx.stats.requests,
  };
  payload.insights = buildInsights(payload, cfg);
  return payload;
}

export function isTool(cfg, path) {
  return cfg.toolPattern.test(path);
}
export { toolName };
