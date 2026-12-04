const fs = require('fs');
const p = 'C:/Users/samwa/OneDrive/Desktop/FSN/unix-habitat/server/siteAgents.js';
const t = fs.readFileSync(p, 'utf8');
const start = t.indexOf('  async traffic(');
const end = t.indexOf('  async mcp(');
const block = [
'  async traffic({ cloudflare, fx }) {',
'    const findings = [];',
'    const d = cloudflare ?? null;',
"    if (!d?.ok) {",
"      findings.push(f('visitors', 'warn', d?.error ? 'Cloudflare analytics did not answer: ' + d.error : 'No Cloudflare data saved yet', d?.staleReason ?? 'Visit the Websites building to fetch it, or add a Cloudflare token in data/secrets.json.', 'Open the Cloudflare hub in the Websites building once; it saves analytics for me to read.'));",
"      return { figures: [fig('Visitors 24h', '-'), fig('Requests 24h', '-'), fig('Cached', '-'), fig('Threats 24h', '-')], findings };",
'    }',
'    const s = (d.sites ?? []).find((x) => /assetbench/i.test(x.domain)) ?? d.sites?.[0];',
"    const stale = d.stale ? ' (saved data, refresh was paced)' : '';",
'    const h = s?.last24h ?? {};',
'    const days = d.days ?? [];',
'    const week = days.slice(-7).reduce((a, x) => a + (x.visitors ?? 0), 0);',
'    const month = days.reduce((a, x) => a + (x.visitors ?? 0), 0);',
'    findings.push(h.visitors',
"      ? f('visitors', 'ok', " + '' + '$' + '{h.visitors} visitor' + '$' + '{h.visitors === 1 ? ' + "''" + ' : ' + "'s'" + '} in 24 h' + '$' + '{stale}, ' + '$' + '{h.pageViews ?? 0} page views - ' + '$' + '{week} this week - ' + '$' + '{month} over the saved ' + '$' + '{days.length} days - top countries: ' + '$' + '{(h.topCountries ?? []).map((c) => c.name).join(' + "', '" + ') || ' + "'-'" + '})",
"      : f('visitors', 'bad', 'No visitor figures in the saved analytics', 'The Cloudflare analytics came back without visitor numbers.', 'Re-fetch in the Websites building.'));",
'    if (h.requests) {',
'      const cached = h.cachedPercent ?? (h.requests ? (100 * (h.cachedRequests ?? 0)) / h.requests : 0);',
"      findings.push(f('caching', cached >= 30 ? 'ok' : 'info', " + '' + '$' + '{cached.toFixed(1)}% of requests served from cache, ' + '$' + '{h.requests.toLocaleString(' + '"en-GB"' + ')} requests in 24 h, ' + '$' + '{(h.bytes / 1e9).toFixed(2)} GB out.'));",
"    } else findings.push(f('caching', 'info', 'No request figures in the saved analytics'));",
"    if (h.threats != null) findings.push(f('threats', h.threats > 1000 ? 'warn' : 'ok', " + '' + '$' + '{h.threats} threat' + '$' + '{h.threats === 1 ? ' + "''" + ' : ' + "'s'" + '} blocked in 24 h' + ', h.threats > 1000 ? ' + "'A lot - look at the Security Agent's Cloudflare scan list for what is being probed.' : 'Normal background noise.'));",
'    const ai = s?.ai;',
"    if (ai) findings.push(f('ai', 'ok', " + '' + '$' + '{ai.total} AI crawler request' + '$' + '{ai.total === 1 ? ' + "''" + ' : ' + "'s'" + '} in 24 h, ' + '$' + '{(ai.bots ?? []).slice(0, 3).map((b) => ' + '' + '$' + '{b.name} (' + '$' + '{b.company}, ' + '$' + '{b.kind})' + '' + ').join(' + "' - '" + ') || ' + "'none named'" + '} - ' + '$' + '{Math.round((ai.share ?? 0) * 10000) / 100}% of all requests'));",
"    else findings.push(f('ai', 'info', 'AI crawler counts not in the saved analytics', 'Older cache, or the plan refused that query.'));",
'    return {',
"      figures: [fig('Visitors 24h', h.visitors), fig('Page views 24h', h.pageViews), fig('Cached', h.requests ? " + '' + '$' + '{(h.cachedPercent ?? 0).toFixed(1)}%' + '' + " : '-'), fig('AI crawlers 24h', ai?.total ?? '-')],",
'      findings,',
'    };',
'  },',
''].join('\n');
fs.writeFileSync(p, t.slice(0, start) + block + t.slice(end));
console.log('block written, start', start, 'end', end);
