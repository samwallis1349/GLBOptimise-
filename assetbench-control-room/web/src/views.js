// Renders dashboard sections from the API payload. Every figure shown comes
// from Cloudflare; when a source is missing the UI says so instead.

import { esc, num, bytes, share, delta, country, timeAgo, dateShort, normalisePath } from './format.js';
import { COLORS } from './charts.js';

let chartSpecs = [];
let chartSeq = 0;
export function takeCharts() {
  const c = chartSpecs;
  chartSpecs = [];
  return c;
}
function chart(spec) {
  const id = `ch${++chartSeq}`;
  chartSpecs.push({ id, spec });
  return `<div class="chart" id="${id}"></div>`;
}

const ok = (s) => s && s.status === 'ok' && s.data;

function reason(src) {
  if (!src) return 'No data returned.';
  if (src.kind === 'auth') return 'The API token does not have permission for this data (see SETUP.md → token permissions).';
  return esc(src.message || 'No data returned.');
}
function unavailable(src, what) {
  return `<div class="unavailable"><b>${esc(what)} unavailable.</b> ${reason(src)}</div>`;
}
function tags(src, extra = []) {
  const t = [...extra];
  if (src?.stale) t.push(`cached ${timeAgo(src.staleSince)}`);
  if (src?.coverage?.partial) t.push(`covers ${coverageDays(src.coverage)}`);
  return t.length ? `<span class="tag">${t.map(esc).join(' · ')}</span>` : '';
}
function coverageDays(c) {
  const h = (Date.parse(c.end) - Date.parse(c.start)) / 3600e3;
  return h < 48 ? `last ${Math.round(h)}h` : `last ${Math.round(h / 24)}d`;
}
function card(title, body, { tag = '', cls = '' } = {}) {
  return `<section class="card ${cls}"><h2>${esc(title)}${tag}</h2>${body}</section>`;
}
function kpi(label, value, { d = '', sub = '', hero = false } = {}) {
  return `<div class="card kpi${hero ? ' hero' : ''}"><div class="label">${esc(label)}</div><div class="value num">${value}${d}</div>${
    sub ? `<div class="sub">${sub}</div>` : ''
  }</div>`;
}
function barList(rows, { name, value, fmt = num, sub, max, limit = 8, muted = false } = {}) {
  const list = rows.slice(0, limit);
  if (!list.length) return '<div class="unavailable">No entries in this period.</div>';
  const top = max ?? Math.max(...list.map((r) => value(r)), 1);
  return `<ul class="bars">${list
    .map(
      (r) => `<li><div class="row"><span class="name">${name(r)}</span><span class="val">${fmt(value(r))}${
        sub ? `<small>${sub(r)}</small>` : ''
      }</span></div><div class="track"><div class="fill${muted ? ' muted' : ''}" data-w="${Math.max(1.5, (value(r) / top) * 100).toFixed(1)}"></div></div></li>`
    )
    .join('')}</ul>`;
}
function meter(parts) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return '<div class="unavailable">No data in this period.</div>';
  return `<div class="meter">${parts
    .filter((p) => p.value > 0)
    .map((p) => `<span data-w="${((p.value / total) * 100).toFixed(2)}" data-bg="${p.color}"></span>`)
    .join('')}</div><div class="legend">${parts
    .map((p) => `<span><i data-bg="${p.color}"></i>${esc(p.label)} <b class="num">${share(p.value, total)}</b></span>`)
    .join('')}</div>`;
}
function insightRow(level, title, detail) {
  const ico = level === 'alert' ? ['alert', '!'] : level === 'good' ? ['good', '▲'] : level === 'warn' ? ['', '!'] : ['', 'i'];
  return `<div class="insight"><div class="ico ${ico[0]}">${ico[1]}</div><div><b>${esc(title)}</b><span>${esc(detail)}</span></div></div>`;
}

// ---------------------------------------------------------------------------

export function overview(d, ui) {
  const { zone, rum, edge } = d.sources;
  const z = ok(zone) ? zone.data : null;
  const r = ok(rum) ? rum.data : null;
  const e = ok(edge) ? edge.data : null;
  const hourly = d.window.hourly;
  const siteScoped = d.site !== 'all';
  let html = '';

  const k = [];
  if (!siteScoped && z) {
    k.push(
      kpi('Unique visitors', num(z.totals.uniquesSum), {
        d: delta(z.deltas?.uniques),
        sub: `${hourly ? 'hourly' : 'daily'} unique IPs, summed · incl. bots`,
        hero: true,
      })
    );
  } else if (siteScoped && e) {
    k.push(kpi('Edge visits', num(e.totals.visits), { sub: 'sampled · incl. bots', hero: !r }));
  }
  if (r) k.push(kpi('Visits', num(r.totals.visits), { d: delta(r.deltas?.visits), sub: 'real browsers (Web Analytics)', hero: siteScoped }));
  else k.push(kpi('Visits', '—', { sub: 'Web Analytics not configured' }));

  if (!siteScoped && z) {
    k.push(kpi('Page views', num(z.totals.pageViews), { d: delta(z.deltas?.pageViews), sub: r ? `${num(r.totals.views)} by real browsers` : 'zone, incl. bots' }));
    k.push(kpi('Requests', num(z.totals.requests), { d: delta(z.deltas?.requests) }));
    k.push(kpi('Bandwidth', bytes(z.totals.bytes), { d: delta(z.deltas?.bytes) }));
    k.push(
      kpi('Avg daily visitors', hourly ? '—' : num(z.avgDailyUniques), {
        sub: hourly ? 'choose 7D or longer' : r ? `${num(r.totals.visits / d.window.days)} visits/day in browsers` : 'unique IPs per day',
      })
    );
  } else if (siteScoped && e) {
    if (r) k.push(kpi('Page views', num(r.totals.views), { d: delta(r.deltas?.views), sub: 'real browsers' }));
    k.push(kpi('Requests', num(e.totals.requests), { sub: 'sampled edge data' }));
    k.push(kpi('Bandwidth', bytes(e.totals.bytes), { sub: 'sampled edge data' }));
    k.push(kpi('Avg daily visits', r && !hourly ? num(r.totals.visits / d.window.days) : '—', { sub: r ? 'real browsers' : 'needs Web Analytics' }));
  }
  if (!z && !e) html += card('Traffic', unavailable(siteScoped ? edge : zone, 'Traffic totals'));
  if (k.length) html += `<div class="grid k4">${k.join('')}</div>`;

  // Trend chart with metric switcher
  const metrics = siteScoped
    ? [
        ['requests', 'Requests', num],
        ['visits', 'Edge visits', num],
        ['bytes', 'Bandwidth', bytes],
      ]
    : [
        ['uniques', 'Visitors', num],
        ['pageViews', 'Page views', num],
        ['requests', 'Requests', num],
        ['bytes', 'Bandwidth', bytes],
      ];
  const src = siteScoped ? e : z;
  if (src && src.series.length) {
    const m = metrics.find((x) => x[0] === ui.metric) || metrics[0];
    const series = [{ label: 'This period', values: src.series.map((p) => p[m[0]] ?? null), color: COLORS.cur }];
    if (!siteScoped && z.prevSeries.length) {
      const n = src.series.length;
      const prev = z.prevSeries.slice(-n);
      const pad = Array(Math.max(0, n - prev.length)).fill(null);
      series.push({ label: 'Previous', values: [...pad, ...prev.map((p) => p[m[0]] ?? null)], color: COLORS.prev, dash: [5, 4] });
    }
    html += card(
      'Traffic trend',
      `<div class="chart-tabs">${metrics
        .map(([id, label]) => `<button data-metric="${id}" aria-pressed="${id === m[0]}">${label}</button>`)
        .join('')}</div>${chart({ x: src.series.map((p) => p.t), series, hourly, fmt: m[2] })}`,
      { tag: tags(siteScoped ? edge : zone, [siteScoped ? 'sampled' : 'whole zone']) }
    );
  }

  if (e && e.hosts.length) {
    html += card(
      'By site',
      barList(e.hosts, {
        name: (h) => esc(h.name),
        value: (h) => h.requests,
        sub: (h) => `${bytes(h.bytes)}`,
      }) + '<div class="note">Edge requests per hostname (sampled, incl. bots).</div>',
      { tag: tags(edge) }
    );
  }

  html += card(
    'Data sources',
    `<ul class="diag">${d.diagnostics
      .map((x) => {
        const s = d.sources[srcKey(x.name)];
        const st = s?.stale || s?.coverage?.partial ? 'warn' : x.status === 'ok' ? '' : x.status === 'unavailable' ? 'warn' : 'bad';
        return `<li><span class="dot ${st}"></span><b>${esc(x.name)}</b><em>${esc(
          s?.stale ? `cached (refresh failed: ${s.refreshError || ''})` : x.note || (x.status === 'ok' ? `${x.ms} ms` : x.status)
        )}</em></li>`;
      })
      .join('')}</ul><div class="note">${d.apiRequests ?? 0} Cloudflare API calls for this refresh.</div>`
  );
  return html;
}

function srcKey(name) {
  return (
    {
      'Zone traffic': 'zone',
      'Edge requests (by host)': 'edge',
      'Web Analytics (visitors)': 'rum',
      'Verified bots': 'verified',
      'Edge timing': 'timing',
      'Edge referrers': 'referrers',
      'Security events': 'security',
      Workers: 'workers',
    }[name] || name
  );
}

// ---------------------------------------------------------------------------

function referralCards(d, { includeLists = true } = {}) {
  const r = ok(d.sources.rum) ? d.sources.rum.data : null;
  const er = ok(d.sources.referrers) ? d.sources.referrers.data : null;
  let html = '';
  const kindColors = { Direct: '#77736A', Search: '#CC8F27', 'AI assistant': '#E6D3A3', Social: '#9C6A1A', Website: '#4A463D' };
  if (r && r.kinds.length) {
    html += card(
      'Where visitors come from',
      meter(r.kinds.map((k) => ({ label: k.name, value: k.visits, color: kindColors[k.name] || '#4A463D' }))) +
        (includeLists
          ? `<h3>Top sources</h3>${barList(r.sources, {
              name: (s) => `${esc(s.name)} <small>${esc(s.kind)}</small>`,
              value: (s) => s.visits,
              limit: 10,
            })}`
          : '') +
        '<div class="note">Entrances (visits) from Web Analytics. Direct = no referrer (typed URL, bookmarks, many apps).</div>',
      { tag: tags(d.sources.rum) }
    );
  } else if (er && er.length) {
    html += card(
      'Referring hosts',
      barList(
        er.filter((x) => x.host),
        { name: (x) => esc(x.host), value: (x) => x.views, limit: 10 }
      ) + `<div class="note">HTML requests by referrer host (sampled edge data). Set up Web Analytics for visitor-level referrals.</div>`,
      { tag: tags(d.sources.referrers) }
    );
  } else {
    html += card('Referral sources', unavailable(d.sources.rum, 'Referral data'));
  }
  return html;
}

function searchCard(d) {
  const r = ok(d.sources.rum) ? d.sources.rum.data : null;
  if (!r) return card('Search engine traffic', unavailable(d.sources.rum, 'Search referrals'));
  const s = r.sources.filter((x) => x.kind === 'Search');
  const k = r.kinds.find((x) => x.name === 'Search');
  return card(
    'Search engine traffic',
    `<div class="kpi inline"><div class="value num">${num(k?.visits || 0)}${
      k && k.prevVisits !== null ? delta(k.prevVisits > 0 ? ((k.visits - k.prevVisits) / k.prevVisits) * 100 : null) : ''
    }</div><div class="sub">entrances from search engines</div></div>` +
      (s.length ? barList(s, { name: (x) => esc(x.name), value: (x) => x.visits }) : '<div class="unavailable">No search referrals this period.</div>'),
    { tag: tags(d.sources.rum) }
  );
}

function devicesCard(d, title = 'Desktop vs mobile') {
  const r = ok(d.sources.rum) ? d.sources.rum.data : null;
  const e = ok(d.sources.edge) ? d.sources.edge.data : null;
  const colors = { desktop: '#CC8F27', mobile: '#E6D3A3', tablet: '#77736A', smartphone: '#E6D3A3' };
  const rows = r ? r.devices.map((x) => ({ label: x.name, value: x.views })) : e ? e.devices.map((x) => ({ label: x.name, value: x.count })) : null;
  if (!rows) return card(title, unavailable(d.sources.rum, 'Device data'));
  return card(
    title,
    meter(rows.map((x) => ({ ...x, color: colors[String(x.label).toLowerCase()] || '#4A463D' }))) +
      `<div class="note">${r ? 'Page views by real browsers (Web Analytics).' : 'Edge requests (sampled, incl. bots).'}</div>`,
    { tag: tags(r ? d.sources.rum : d.sources.edge) }
  );
}

function countriesCard(d, title = 'Countries') {
  const r = ok(d.sources.rum) ? d.sources.rum.data : null;
  const e = ok(d.sources.edge) ? d.sources.edge.data : null;
  const z = ok(d.sources.zone) ? d.sources.zone.data : null;
  if (r && r.countries.length)
    return card(title, barList(r.countries, { name: (c) => esc(country(c.name)), value: (c) => c.visits, sub: (c) => `${num(c.views)} views`, limit: 10 }) + '<div class="note">Visits by real browsers.</div>', {
      tag: tags(d.sources.rum),
    });
  if (d.site !== 'all' && e)
    return card(title, barList(e.countries, { name: (c) => esc(country(c.name)), value: (c) => c.count, limit: 10 }) + '<div class="note">Edge requests (sampled, incl. bots).</div>', {
      tag: tags(d.sources.edge),
    });
  if (z && z.countries)
    return card(title, barList(z.countries, { name: (c) => esc(country(c.name)), value: (c) => c.requests, limit: 10 }) + '<div class="note">All requests to the zone (incl. bots).</div>');
  return card(title, unavailable(d.sources.zone, 'Country data'));
}

function spikesList(spikes, hourly, what) {
  if (!spikes || !spikes.length) return `<div class="note">No unusual spikes detected in ${what}.</div>`;
  return `<ul class="bars">${spikes
    .slice(-5)
    .reverse()
    .map(
      (s) => `<li><div class="row"><span class="name">${esc(dateShort(s.t, hourly))}${hourly ? '' : ''}</span><span class="val">${num(s.value)}<small>${
        s.ratio ? s.ratio.toFixed(1) + '× typical' : ''
      }</small></span></div></li>`
    )
    .join('')}</ul>`;
}

export function traffic(d) {
  const { zone, rum, edge } = d.sources;
  const z = ok(zone) ? zone.data : null;
  const r = ok(rum) ? rum.data : null;
  const e = ok(edge) ? edge.data : null;
  const hourly = d.window.hourly;
  let html = '';

  if (r && r.series.length) {
    html += card('Visitor activity', chart({ x: r.series.map((p) => p.t), series: [{ label: 'Visits', values: r.series.map((p) => p.visits) }], hourly, fmt: num }), {
      tag: tags(rum, ['real browsers']),
    });
  } else if (e && e.series.length) {
    html += card(
      'Visitor activity',
      chart({ x: e.series.map((p) => p.t), series: [{ label: 'Edge visits', values: e.series.map((p) => p.visits) }], hourly, fmt: num }) +
        '<div class="note">Edge visits (sampled, incl. bots). Configure Web Analytics for browser-only visitors.</div>',
      { tag: tags(edge) }
    );
  } else html += card('Visitor activity', unavailable(rum, 'Visitor activity'));

  const reqSrc = d.site === 'all' ? z : e;
  if (reqSrc && reqSrc.series.length) {
    const series = [{ label: 'Requests', values: reqSrc.series.map((p) => p.requests) }];
    html += card('Requests over time', chart({ x: reqSrc.series.map((p) => p.t), series, hourly, fmt: num }) + spikesList(reqSrc.spikes, hourly, 'requests'), {
      tag: tags(d.site === 'all' ? zone : edge, [d.site === 'all' ? 'whole zone' : 'sampled']),
    });
  } else html += card('Requests over time', unavailable(d.site === 'all' ? zone : edge, 'Request data'));

  if (r && r.series.length) {
    html += card('Page views over time', chart({ x: r.series.map((p) => p.t), series: [{ label: 'Page views', values: r.series.map((p) => p.views) }], hourly, fmt: num }), {
      tag: tags(rum, ['real browsers']),
    });
  } else if (z && d.site === 'all') {
    html += card('Page views over time', chart({ x: z.series.map((p) => p.t), series: [{ label: 'Page views', values: z.series.map((p) => p.pageViews) }], hourly, fmt: num }), {
      tag: tags(zone, ['whole zone, incl. bots']),
    });
  }
  if (r && r.spikes.length) html += card('Visitor spikes', spikesList(r.spikes, hourly, 'visits'));

  html += `<div class="cols">${countriesCard(d)}${devicesCard(d)}</div>`;
  html += referralCards(d);
  html += searchCard(d);
  return html;
}

// ---------------------------------------------------------------------------

function pageRows(d) {
  const r = ok(d.sources.rum) ? d.sources.rum.data : null;
  const e = ok(d.sources.edge) ? d.sources.edge.data : null;
  const edgeMap = new Map();
  if (e && e.pages) {
    for (const p of e.pages) {
      const k = `${p.host}${normalisePath(p.path)}`;
      edgeMap.set(k, (edgeMap.get(k) || 0) + p.requests);
    }
  }
  if (r) return { basis: 'rum', rows: r.pages.map((p) => ({ ...p, edge: edgeMap.get(`${p.host}${p.path}`) ?? null })) };
  if (e && e.pages)
    return {
      basis: 'edge',
      rows: [...edgeMap.entries()]
        .map(([k, v]) => {
          const i = k.indexOf('/');
          return { host: k.slice(0, i), path: k.slice(i), views: v, edge: v, change: null };
        })
        .sort((a, b) => b.views - a.views),
    };
  return null;
}

export function pages(d) {
  const ins = d.insights;
  const pr = pageRows(d);
  const multiHost = d.site === 'all';
  let html = '';

  // Tools
  if (ins.tools.length) {
    html += card(
      'Most popular tools',
      barList(ins.tools, {
        name: (t) => `${esc(t.name)} <small>${esc(t.path)}</small>`,
        value: (t) => t.views,
        sub: (t) => (t.change !== null && t.change !== undefined ? delta(t.change) : ''),
        limit: 10,
      }) + `<div class="note">Tools = paths matching <code>${esc(d.toolPattern)}</code>. Based on ${esc(ins.basis || '')}.</div>`
    );
  } else {
    html += card(
      'Most popular tools',
      `<div class="unavailable"><b>No tool pages matched.</b> Tools are identified by the path pattern <code>${esc(
        d.toolPattern
      )}</code>. Change <code>TOOL_PATH_PATTERN</code> in wrangler.toml to match your tool URLs.</div>`
    );
  }

  if (!pr) return html + card('Top pages', unavailable(d.sources.rum, 'Page data'));

  const rows = pr.rows.slice(0, 25);
  html += card(
    'Top pages',
    `<table class="tbl"><thead><tr><th>Page</th><th>${pr.basis === 'rum' ? 'Views' : 'Requests'}</th>${
      pr.basis === 'rum' ? '<th>Δ</th><th>Edge req.</th>' : ''
    }</tr></thead><tbody>${rows
      .map(
        (p) =>
          `<tr><td>${esc(p.path)}${multiHost ? `<span class="host">${esc(p.host)}</span>` : ''}</td><td>${num(p.views)}</td>${
            pr.basis === 'rum' ? `<td>${p.change === null ? '<span class="delta flat">new</span>' : delta(p.change)}</td><td>${p.edge === null ? '—' : num(p.edge)}</td>` : ''
          }</tr>`
      )
      .join('')}</tbody></table><div class="note">${
      pr.basis === 'rum'
        ? 'Views from Web Analytics (real browsers). Edge req. = sampled HTML requests incl. bots.'
        : 'Sampled HTML requests at the edge (incl. bots). Configure Web Analytics for browser page views.'
    }</div>`,
    { tag: tags(pr.basis === 'rum' ? d.sources.rum : d.sources.edge) }
  );

  if (pr.basis === 'rum') {
    const withPrev = pr.rows.filter((p) => p.prevViews !== null && (p.views >= 5 || p.prevViews >= 5));
    if (withPrev.length) {
      const diff = (p) => p.views - p.prevViews;
      const gain = withPrev.filter((p) => diff(p) > 0).sort((a, b) => diff(b) - diff(a)).slice(0, 6);
      const lose = withPrev.filter((p) => diff(p) < 0).sort((a, b) => diff(a) - diff(b)).slice(0, 6);
      const list = (l, sign) =>
        l.length
          ? barList(l, {
              name: (p) => `${esc(p.path)}${multiHost ? ` <small>${esc(p.host)}</small>` : ''}`,
              value: (p) => Math.abs(diff(p)),
              fmt: (v) => `${sign}${num(v)}`,
              sub: (p) => `${num(p.prevViews)} → ${num(p.views)}`,
              muted: sign === '−',
            })
          : '<div class="note">None.</div>';
      html += `<div class="cols">${card('Gaining traffic', list(gain, '+'))}${card('Losing traffic', list(lose, '−'))}</div>`;
    } else if (!d.sources.rum.data.prevTotals) {
      html += card('Gaining / losing', '<div class="unavailable">Previous-period page data not available.</div>');
    }
  }
  return html;
}

// ---------------------------------------------------------------------------

export function visitors(d) {
  const r = ok(d.sources.rum) ? d.sources.rum.data : null;
  const z = ok(d.sources.zone) ? d.sources.zone.data : null;
  const e = ok(d.sources.edge) ? d.sources.edge.data : null;
  let html = '';
  html += card(
    'New vs returning',
    '<div class="unavailable"><b>Not available from Cloudflare.</b> Cloudflare Web Analytics is cookieless and does not identify returning visitors. This would need first-party tracking on the site.</div>'
  );
  html += countriesCard(d, 'Geographic distribution');
  html += `<div class="cols">${devicesCard(d, 'Mobile vs desktop')}${
    r && r.os.length ? card('Operating systems', barList(r.os, { name: (x) => esc(x.name), value: (x) => x.views, limit: 6 }), { tag: tags(d.sources.rum) }) : ''
  }</div>`;
  if (r && r.browsers.length) html += card('Browsers', barList(r.browsers, { name: (x) => esc(x.name), value: (x) => x.views, limit: 8 }) + '<div class="note">Page views by real browsers.</div>', { tag: tags(d.sources.rum) });
  else if (d.site !== 'all' && e) html += card('Browsers', barList(e.browsers, { name: (x) => esc(x.name), value: (x) => x.count, limit: 8 }) + '<div class="note">Sampled edge requests, incl. bots.</div>');
  else if (z && z.browsers) html += card('Browsers', barList(z.browsers, { name: (x) => esc(x.name), value: (x) => x.pageViews, limit: 8 }) + '<div class="note">Zone page views by browser family.</div>');
  else html += card('Browsers', unavailable(d.sources.rum, 'Browser data'));

  if (r) {
    const sites = r.sources.filter((s) => s.kind === 'Website' || s.kind === 'Social');
    const direct = r.kinds.find((k) => k.name === 'Direct');
    const total = r.kinds.reduce((a, k) => a + k.visits, 0);
    const ai = r.sources.filter((s) => s.kind === 'AI assistant');
    html += `<div class="grid">${kpi('Direct visits', num(direct?.visits || 0), { sub: `${share(direct?.visits || 0, total)} of entrances` })}${kpi(
      'Referred visits',
      num(total - (direct?.visits || 0)),
      { sub: `${share(total - (direct?.visits || 0), total)} of entrances` }
    )}</div>`;
    html += card('Referring websites', sites.length ? barList(sites, { name: (s) => `${esc(s.name)} <small>${esc(s.kind)}</small>`, value: (s) => s.visits, limit: 10 }) : '<div class="note">No referring websites this period.</div>', {
      tag: tags(d.sources.rum),
    });
    html += searchCard(d);
    if (ai.length) html += card('AI assistant referrals', barList(ai, { name: (s) => esc(s.name), value: (s) => s.visits }));
  } else {
    html += referralCards(d);
  }
  return html;
}

// ---------------------------------------------------------------------------

export function performance(d) {
  const { zone, edge, timing, workers, security } = d.sources;
  const z = ok(zone) ? zone.data : null;
  const e = ok(edge) ? edge.data : null;
  const hourly = d.window.hourly;
  const siteScoped = d.site !== 'all';
  let html = '';

  // Cache
  if (!siteScoped && z) {
    const t = z.totals;
    html += `<div class="grid">${kpi('Cache hit ratio', share(t.cachedRequests, t.requests), { sub: `${num(t.cachedRequests)} of ${num(t.requests)} requests`, hero: true })}${kpi(
      'Bandwidth',
      bytes(t.bytes),
      { d: delta(z.deltas?.bytes), sub: `${share(t.cachedBytes, t.bytes)} served from cache` }
    )}</div>`;
    html += card(
      'Cached vs uncached',
      meter([
        { label: 'Cached', value: t.cachedRequests, color: COLORS.cur },
        { label: 'Uncached', value: t.requests - t.cachedRequests, color: COLORS.prev },
      ]),
      { tag: tags(zone, ['whole zone']) }
    );
    html += card('Bandwidth usage', chart({ x: z.series.map((p) => p.t), series: [{ label: 'Bandwidth', values: z.series.map((p) => p.bytes) }], hourly, fmt: bytes }), { tag: tags(zone) });
  } else if (siteScoped && e) {
    const hit = e.cache.filter((c) => /hit|stale|revalidated|updating/i.test(c.name)).reduce((a, c) => a + c.count, 0);
    const tot = e.cache.reduce((a, c) => a + c.count, 0);
    html += `<div class="grid">${kpi('Cache hit ratio', share(hit, tot), { sub: 'sampled edge data', hero: true })}${kpi('Bandwidth', bytes(e.totals.bytes), { sub: 'sampled edge data' })}</div>`;
    html += card('Bandwidth usage', chart({ x: e.series.map((p) => p.t), series: [{ label: 'Bandwidth', values: e.series.map((p) => p.bytes) }], hourly, fmt: bytes }), { tag: tags(edge) });
  } else html += card('Cache & bandwidth', unavailable(siteScoped ? edge : zone, 'Cache data'));

  if (e && e.cache.length)
    html += card('Cache status', barList(e.cache, { name: (c) => esc(c.name || 'none'), value: (c) => c.count, sub: (c) => bytes(c.bytes), limit: 8 }), { tag: tags(edge, ['sampled']) });

  // Status codes
  const codes = siteScoped ? (e ? e.status.map((s) => ({ code: s.code, n: s.count })) : null) : z && z.statusCodes ? z.statusCodes.map((s) => ({ code: s.name, n: s.requests })) : e ? e.status.map((s) => ({ code: s.code, n: s.count })) : null;
  if (codes && codes.length) {
    const cls = (lo) => codes.filter((c) => c.code >= lo && c.code < lo + 100).reduce((a, c) => a + c.n, 0);
    const tot = codes.reduce((a, c) => a + c.n, 0);
    html += `<div class="grid">${kpi('4xx error rate', share(cls(400), tot), { sub: `${num(cls(400))} responses` })}${kpi('5xx error rate', share(cls(500), tot), {
      sub: `${num(cls(500))} responses`,
    })}</div>`;
    html += card(
      'HTTP response codes',
      meter([
        { label: '2xx', value: cls(200), color: COLORS.cur },
        { label: '3xx', value: cls(300), color: COLORS.prev },
        { label: '4xx', value: cls(400), color: '#E07B39' },
        { label: '5xx', value: cls(500), color: '#EF6B5B' },
      ]) + `<h3>Top codes</h3>${barList(codes.sort((a, b) => b.n - a.n), { name: (c) => esc(c.code), value: (c) => c.n, limit: 8 })}`
    );
  }
  if (e && e.notFound && e.notFound.length) html += card('Top 404 paths', barList(e.notFound, { name: (x) => esc(x.path), value: (x) => x.count, limit: 8, muted: true }), { tag: tags(edge, ['sampled']) });
  if (e && e.serverErrors && e.serverErrors.length)
    html += card('Server errors (5xx)', barList(e.serverErrors, { name: (x) => `${esc(x.path)} <small>${x.code}</small>`, value: (x) => x.count, limit: 8, muted: true }));

  // Timing
  if (ok(timing) && timing.data.length && timing.source === 'rum') {
    const f = (v) => (v != null ? (v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms') : '—');
    html += card(
      'Response times',
      `<table class="tbl"><thead><tr><th>Host</th><th>First byte</th><th>First paint</th><th>Page load</th></tr></thead><tbody>${timing.data
        .map((t) => `<tr><td>${esc(t.host)}</td><td>${f(t.ttfbMs)}</td><td>${f(t.fcpMs)}</td><td>${f(t.loadMs)}</td></tr>`)
        .join('')}</tbody></table><div class="note">Real visitors' browsers (Web Analytics), averaged.</div>`,
      { tag: tags(timing) }
    );
  } else if (ok(timing) && timing.data.length) {
    html += card(
      'Response times',
      `<table class="tbl"><thead><tr><th>Host</th><th>Edge TTFB</th><th>Origin</th></tr></thead><tbody>${timing.data
        .map((t) => `<tr><td>${esc(t.host)}</td><td>${t.ttfbMs != null ? Math.round(t.ttfbMs) + ' ms' : '—'}</td><td>${t.originMs != null ? Math.round(t.originMs) + ' ms' : '—'}</td></tr>`)
        .join('')}</tbody></table><div class="note">Averages from sampled requests.</div>`,
      { tag: tags(timing) }
    );
  } else html += card('Response times', unavailable(timing, 'Timing data'));

  // Workers
  if (ok(workers) && workers.data.length) {
    html += card(
      'Workers',
      `<table class="tbl"><thead><tr><th>Worker</th><th>Requests</th><th>Errors</th><th>CPU p50</th></tr></thead><tbody>${workers.data
        .map(
          (w) =>
            `<tr><td>${esc(w.name)}</td><td>${num(w.requests)}</td><td>${num(w.errors)}${w.requests ? ` <small>(${share(w.errors, w.requests)})</small>` : ''}</td><td>${
              w.cpuP50 != null ? (w.cpuP50 / 1000).toFixed(1) + ' ms' : '—'
            }</td></tr>`
        )
        .join('')}</tbody></table><div class="note">All Workers in the account.</div>`,
      { tag: tags(workers) }
    );
  } else if (ok(workers)) html += card('Workers', '<div class="note">No Worker invocations in this period.</div>');
  else html += card('Workers', unavailable(workers, 'Workers metrics'));

  // Security
  if (ok(security)) {
    const s = security.data;
    html += `<div class="grid">${kpi('Security events', num(s.total), { sub: 'firewall / WAF / bot rules' })}${kpi('Blocked or challenged', num(s.blocked), {
      sub: z && !siteScoped ? `zone threats: ${num(z.totals.threats)}` : '',
    })}</div>`;
    if (s.total) {
      html += `<div class="cols">${card('Actions', barList(s.actions, { name: (x) => esc(x.name), value: (x) => x.count }), { tag: tags(security) })}${card(
        'Triggered by',
        barList(s.sources, { name: (x) => esc(x.name), value: (x) => x.count })
      )}</div>`;
      html += `<div class="cols">${card('Event countries', barList(s.countries, { name: (x) => esc(country(x.name)), value: (x) => x.count, limit: 6 }))}${card(
        'Targeted paths',
        barList(s.paths, { name: (x) => esc(x.name), value: (x) => x.count, limit: 6 })
      )}</div>`;
    }
  } else html += card('Security events', unavailable(security, 'Security events'));
  return html;
}

// ---------------------------------------------------------------------------

export function bots(d) {
  const { verified, edge } = d.sources;
  const e = ok(edge) ? edge.data : null;
  const hourly = d.window.hourly;
  let html = '';

  if (ok(verified)) {
    const v = verified.data;
    html += card(
      'Verified bots',
      `<div class="kpi inline"><div class="value num">${share(v.verifiedTotal, v.total)}</div><div class="sub">of requests from bots verified by Cloudflare (${num(
        v.verifiedTotal
      )} requests)</div></div>` +
        (v.categories.length ? barList(v.categories, { name: (x) => esc(x.name), value: (x) => x.count }) : '<div class="note">No verified bot traffic.</div>'),
      { tag: tags(verified, ['verified']) }
    );
  } else html += card('Verified bots', unavailable(verified, 'Verified bot data'));

  if (e && e.bots) {
    const b = e.bots;
    const groupColors = { 'Browser-like': '#77736A', 'Search engine': '#CC8F27', 'AI crawler': '#E6D3A3', 'Social preview': '#9C6A1A', 'SEO tool': '#6B5320', Monitoring: '#4A463D' };
    html += card(
      'Automated traffic (estimated)',
      meter(b.groups.map((g) => ({ label: g.name, value: g.count, color: groupColors[g.name] || '#3A372F' }))) +
        `<h3>Recognised crawlers</h3>${
          b.crawlers.length ? barList(b.crawlers, { name: (x) => `${esc(x.name)} <small>${esc(x.group)}</small>`, value: (x) => x.count, limit: 12 }) : '<div class="note">None identified.</div>'
        }<div class="note">Estimated from user-agent strings across the top 100 user agents (can be spoofed). "Browser-like" may still include bots.</div>`,
      { tag: tags(edge, ['estimated']) }
    );
    const crawlerChart = (title, s) =>
      s.length
        ? card(title, chart({ x: s.map((p) => p.t), series: [{ label: 'Requests', values: s.map((p) => p.count) }], hourly, fmt: num, height: 130 }) + `<div class="note">Total ${num(s.reduce((a, p) => a + p.count, 0))} requests · user-agent match (estimated).</div>`, {
            tag: tags(edge, ['estimated']),
          })
        : card(title, '<div class="note">No requests identified in this period.</div>');
    html += crawlerChart('Googlebot activity', b.googlebot);
    html += crawlerChart('Bingbot activity', b.bingbot);
  } else html += card('Crawlers', unavailable(edge, 'Crawler data'));

  const z = ok(d.sources.zone) ? d.sources.zone.data : null;
  const spikes = d.site === 'all' && z ? z.spikes : e ? e.spikes : [];
  html += card('Unusual traffic spikes', spikesList(spikes, hourly, 'requests') + '<div class="note">Points well above the typical level for this period (median-based).</div>');
  return html;
}

// ---------------------------------------------------------------------------

export function insights(d) {
  const i = d.insights;
  let html = '';
  if (i.growth) {
    html += `<div class="grid">${kpi('Traffic growth', i.growth.change === null ? '—' : `${i.growth.change > 0 ? '+' : ''}${Math.round(i.growth.change)}%`, {
      sub: `${esc(i.growth.metric)}: ${num(i.growth.previous)} → ${num(i.growth.current)}`,
      hero: true,
    })}${kpi(
      'Pages per visit',
      i.engagement?.pagesPerVisit ? i.engagement.pagesPerVisit.toFixed(2) : '—',
      {
        d: i.engagement?.prevPagesPerVisit ? delta(((i.engagement.pagesPerVisit - i.engagement.prevPagesPerVisit) / i.engagement.prevPagesPerVisit) * 100) : '',
        sub: i.engagement ? 'views ÷ visits (Web Analytics)' : 'needs Web Analytics',
      }
    )}</div>`;
  } else html += card('Traffic growth', '<div class="unavailable">Not enough data to compare with the previous period.</div>');

  html += card(
    'Most popular tools',
    i.tools.length
      ? barList(i.tools, { name: (t) => esc(t.name), value: (t) => t.views, sub: (t) => (t.change != null ? delta(t.change) : ''), limit: 5 })
      : '<div class="unavailable">No tool pages matched the tool pattern yet.</div>'
  );
  html += card(
    'Tools worth promoting',
    i.promote.length ? i.promote.map((p) => insightRow('good', p.name, p.reasons.join(' · '))).join('') : '<div class="note">No tools are standing out this period (needs rising views or strong search entrances).</div>'
  );
  html += card(
    'Attracting visitors, little onward use',
    (i.lowEngagement.length
      ? i.lowEngagement.map((p) => insightRow('info', p.path, `${num(p.entrances)} entrances of ${num(p.views)} views — ${p.note}`)).join('')
      : '<div class="note">No non-tool landing pages stand out.</div>') +
      '<div class="note">Proxy measure: pages whose views are mostly entrances from outside the site. Cloudflare does not measure time on page or bounce rate.</div>'
  );
  html += card('Opportunities', i.opportunities.length ? i.opportunities.map((o) => insightRow(o.level, o.title, o.detail)).join('') : '<div class="note">Nothing flagged.</div>');
  html += card(
    'Unusual changes',
    i.changes.length ? i.changes.map((c) => insightRow(c.level, c.title + (c.t ? ` · ${dateShort(c.t, d.window.hourly)}` : ''), c.detail)).join('') : '<div class="note">No unusual changes detected.</div>'
  );
  html += card('Sales & accounts', `<div class="unavailable"><b>Not connected.</b> ${esc(i.revenue.message)}</div>`);
  return html;
}

export const VIEWS = { overview, traffic, pages, visitors, performance, bots, insights };

/** CSP forbids inline style attributes, so sizes/colours are applied via CSSOM. */
export function applyStyles(root) {
  root.querySelectorAll('[data-w]').forEach((el) => (el.style.width = `${el.dataset.w}%`));
  root.querySelectorAll('[data-bg]').forEach((el) => (el.style.background = el.dataset.bg));
}
