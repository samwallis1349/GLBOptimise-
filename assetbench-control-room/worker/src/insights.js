// Business insights derived ONLY from the analytics returned by Cloudflare.
// Each insight says what it is based on. No revenue or sales figures are
// produced; that integration is a placeholder until real data is connected.

import { normalisePath, toolName } from './classify.js';

const fmtPct = (v) => `${v > 0 ? '+' : ''}${Math.round(v)}%`;
const ok = (s) => s && s.status === 'ok' && s.data;

export function buildInsights(payload, cfg) {
  const { zone, edge, rum, security } = payload.sources;
  const out = {
    basis: null,
    growth: null,
    tools: [],
    promote: [],
    lowEngagement: [],
    opportunities: [],
    changes: [],
    engagement: null,
    revenue: { status: 'not_connected', message: 'Sales and account data not connected. Add an integration later (see SETUP.md → Future integrations).' },
  };
  const mainHosts = cfg.sites.main.hosts;
  const onMain = (h) => !h || mainHosts.includes(h);

  // ---- Tool & page popularity -------------------------------------------
  let pages = null;
  if (ok(rum) && rum.data.pages.length) {
    out.basis = 'Web Analytics page views (real browsers)';
    pages = rum.data.pages.map((p) => ({
      host: p.host,
      path: p.path,
      views: p.views,
      visits: p.visits,
      prevViews: p.prevViews,
      change: p.change,
      searchVisits: p.searchVisits,
    }));
  } else if (ok(edge) && edge.data.pages) {
    out.basis = 'Edge HTML requests (sampled; includes some bots)';
    const m = new Map();
    for (const p of edge.data.pages) {
      const path = normalisePath(p.path);
      const k = `${p.host}${path}`;
      const c = m.get(k) || { host: p.host, path, views: 0, visits: 0, prevViews: null, change: null, searchVisits: null };
      c.views += p.requests;
      c.visits += p.visits || 0;
      m.set(k, c);
    }
    pages = [...m.values()].sort((a, b) => b.views - a.views);
  }

  if (pages) {
    const mainPages = pages.filter((p) => onMain(p.host));
    const tools = mainPages.filter((p) => cfg.toolPattern.test(p.path));
    out.tools = tools.slice(0, 10).map((t) => ({ ...t, name: toolName(t.path) }));
    out.toolsMatched = tools.length;

    // Tools worth promoting: rising, or strong search pull relative to size.
    out.promote = tools
      .filter((t) => t.views >= 5)
      .map((t) => {
        const reasons = [];
        if (t.change !== null && t.change >= 25 && t.views >= 10) reasons.push(`views ${fmtPct(t.change)} vs previous period`);
        const searchShare = t.searchVisits && t.visits > 0 ? Math.min(1, t.searchVisits / t.visits) : 0;
        if (searchShare >= 0.4) reasons.push(`${Math.round(searchShare * 100)}% of entrances come from search`);
        if (t.prevViews === 0 && t.views >= 10) reasons.push('new traffic this period');
        return { name: toolName(t.path), path: t.path, views: t.views, reasons };
      })
      .filter((t) => t.reasons.length)
      .slice(0, 5);

    // Visitors arriving on non-tool pages: these attract people but do not
    // directly use a tool. (Cloudflare does not measure time-on-page/bounce.)
    const totalEntries = mainPages.reduce((a, p) => a + (p.visits || 0), 0);
    out.lowEngagement = mainPages
      .filter((p) => !cfg.toolPattern.test(p.path) && p.path !== '/' && (p.visits || 0) >= 5)
      .filter((p) => p.views > 0 && p.visits / p.views >= 0.8)
      .slice(0, 6)
      .map((p) => ({
        path: p.path,
        views: p.views,
        entrances: p.visits,
        entryShare: totalEntries ? p.visits / totalEntries : null,
        note: 'Mostly reached from outside the site — add clear links to relevant tools',
      }));

    if (ok(rum)) {
      const t = rum.data.totals;
      out.engagement = {
        pagesPerVisit: t.visits > 0 ? t.views / t.visits : null,
        prevPagesPerVisit: rum.data.prevTotals && rum.data.prevTotals.visits > 0 ? rum.data.prevTotals.views / rum.data.prevTotals.visits : null,
      };
    }
  }

  // ---- Growth ---------------------------------------------------------------
  if (ok(rum) && rum.data.deltas) {
    out.growth = { metric: 'Visits (Web Analytics)', current: rum.data.totals.visits, previous: rum.data.prevTotals.visits, change: rum.data.deltas.visits };
  } else if (ok(zone) && zone.data.deltas) {
    out.growth = {
      metric: 'Unique visitors (zone, incl. bots)',
      current: zone.data.totals.uniquesSum,
      previous: zone.data.prevTotals.uniquesSum,
      change: zone.data.deltas.uniques,
    };
  }

  // ---- Opportunities --------------------------------------------------------
  const opp = out.opportunities;
  if (ok(edge) && edge.data.notFound && edge.data.notFound.length) {
    const top = edge.data.notFound.filter((x) => !/\.(php|env|git|xml|asp|cgi)|wp-/i.test(x.path)).slice(0, 3);
    const total = edge.data.notFound.reduce((a, x) => a + x.count, 0);
    if (top.length && total >= 10)
      opp.push({
        level: 'warn',
        title: 'Fix missing pages',
        detail: `${total.toLocaleString('en-GB')} requests returned 404. Top: ${top.map((x) => x.path).join(', ')}`,
      });
  }
  const devices = ok(rum) ? rum.data.devices : ok(edge) ? edge.data.devices.map((d) => ({ name: d.name, views: d.count })) : null;
  if (devices && devices.length) {
    const tot = devices.reduce((a, d) => a + d.views, 0);
    const mob = devices.filter((d) => /mobile|smartphone|tablet/i.test(d.name)).reduce((a, d) => a + d.views, 0);
    if (tot > 0 && mob / tot >= 0.45)
      opp.push({ level: 'info', title: 'Mobile-heavy audience', detail: `${Math.round((mob / tot) * 100)}% of views are on mobile/tablet — prioritise tool usability on phones.` });
  }
  if (ok(rum) && rum.data.kinds.length) {
    const tot = rum.data.kinds.reduce((a, k) => a + k.visits, 0);
    const search = rum.data.kinds.find((k) => k.name === 'Search')?.visits || 0;
    if (tot >= 20 && search / tot < 0.15)
      opp.push({ level: 'info', title: 'Low search share', detail: `Only ${Math.round((search / tot) * 100)}% of entrances come from search engines — SEO on tool pages may help.` });
    const ai = rum.data.kinds.find((k) => k.name === 'AI assistant');
    if (ai && ai.visits >= 3) opp.push({ level: 'info', title: 'AI assistant referrals', detail: `${ai.visits} entrances from AI assistants (ChatGPT, Perplexity, etc.).` });
  }
  if (ok(zone)) {
    const t = zone.data.totals;
    const ratio = t.requests ? t.cachedRequests / t.requests : null;
    if (ratio !== null && t.requests >= 500 && ratio < 0.3)
      opp.push({ level: 'info', title: 'Low cache hit ratio', detail: `${Math.round(ratio * 100)}% of requests served from cache. Cache rules for static assets could speed up tools.` });
    const codes = zone.data.statusCodes;
    if (codes) {
      const tot = codes.reduce((a, c) => a + c.requests, 0);
      const e5 = codes.filter((c) => c.name >= 500).reduce((a, c) => a + c.requests, 0);
      if (tot > 0 && e5 / tot >= 0.01)
        opp.push({ level: 'alert', title: 'Server errors', detail: `${(100 * e5 / tot).toFixed(1)}% of requests returned 5xx.` });
    }
  }
  if (out.lowEngagement.length) {
    opp.push({
      level: 'info',
      title: 'Turn landing pages into tool visits',
      detail: `${out.lowEngagement.length} non-tool page(s) mostly reached from outside the site. Link them to related tools.`,
    });
  }

  // ---- Unusual changes ------------------------------------------------------
  const ch = out.changes;
  const spikeSrc = ok(rum) ? { s: rum.data.spikes, what: 'visits' } : ok(zone) ? { s: zone.data.spikes, what: 'requests' } : null;
  if (spikeSrc) for (const sp of spikeSrc.s.slice(-3)) ch.push({ level: 'warn', title: `Spike in ${spikeSrc.what}`, t: sp.t, detail: `${sp.value.toLocaleString('en-GB')} (${sp.ratio ? sp.ratio.toFixed(1) + '×' : ''} typical)` });
  if (ok(zone) && zone.data.countries && zone.data.prevCountries) {
    const tot = (l) => l.reduce((a, c) => a + c.requests, 0);
    const T = tot(zone.data.countries);
    const P = tot(zone.data.prevCountries);
    if (T > 200 && P > 200) {
      for (const c of zone.data.countries.slice(0, 8)) {
        const p = zone.data.prevCountries.find((x) => x.name === c.name);
        const delta = c.requests / T - (p ? p.requests / P : 0);
        if (Math.abs(delta) >= 0.1)
          ch.push({ level: 'info', title: `${c.name} share ${delta > 0 ? 'up' : 'down'}`, detail: `${Math.round((c.requests / T) * 100)}% of requests (was ${p ? Math.round((p.requests / P) * 100) : 0}%)` });
      }
    }
  }
  if (ok(rum) && rum.data.kinds.length) {
    for (const k of rum.data.kinds) {
      if (k.prevVisits === null || k.prevVisits < 10) continue;
      const c = ((k.visits - k.prevVisits) / k.prevVisits) * 100;
      if (Math.abs(c) >= 50) ch.push({ level: 'info', title: `${k.name} traffic ${c > 0 ? 'up' : 'down'}`, detail: `${fmtPct(c)} (${k.prevVisits} → ${k.visits} entrances)` });
    }
  }
  if (ok(security) && ok(zone) && zone.data.totals.requests > 0) {
    const r = security.data.blocked / zone.data.totals.requests;
    if (r >= 0.05) ch.push({ level: 'warn', title: 'Elevated blocked traffic', detail: `${Math.round(r * 100)}% of requests were blocked or challenged.` });
  }
  return out;
}
