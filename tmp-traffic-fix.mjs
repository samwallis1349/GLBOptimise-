import fs from 'fs';
const p = 'C:/Users/samwa/OneDrive/Desktop/FSN/unix-habitat/server/siteAgents.js';
const lines = fs.readFileSync(p, 'utf8').split('\n');
// Replace lines 460-486 (0-based: the traffic check block) with a correct version.
const start = lines.findIndex((l) => l.includes('async traffic({ cloudflare, fx }) {'));
if (start < 0) { console.error('start not found'); process.exit(1); }
const end = start + lines.slice(start).findIndex((l) => l.trim() === '},');
const B = String.fromCharCode(96); // backtick
const block = `  async traffic({ cloudflare, fx }) {
    const findings = [];
    const d = cloudflare ?? null;
    if (!d?.ok) {
      findings.push(f('visitors', 'warn', d?.error ? 'Cloudflare analytics did not answer: ' + d.error : 'No Cloudflare data saved yet', d?.staleReason ?? 'Visit the Websites building to fetch it, or add a Cloudflare token in data/secrets.json.', 'Open the Cloudflare hub in the Websites building once; it saves analytics for me to read.'));
      return { figures: [fig('Visitors 24h', '–'), fig('Requests 24h', '–'), fig('Cached', '–'), fig('Threats 24h', '–')], findings };
    }
    const s = (d.sites ?? []).find((x) => /assetbench/i.test(x.domain)) ?? d.sites?.[0];
    const stale = d.stale ? ' (saved data, refresh was paced)' : '';
    const h = s?.last24h ?? {};
    const days = d.days ?? [];
    const week = days.slice(-7).reduce((a, x) => a + (x.visitors ?? 0), 0);
    const month = days.reduce((a, x) => a + (x.visitors ?? 0), 0);
    findings.push(h.visitors
      ? f('visitors', 'ok', $B({h.visitors} visitor$B({h.visitors === 1 ? '' : 's'} in 24 h$B({stale}, $B({h.pageViews ?? 0} page views · $B({week} this week · $B({month} over the saved $B({days.length} days · top countries: $B({(h.topCountries ?? []).map((c) => c.name).join(', ') || '–'}
      : f('visitors', 'bad', 'No visitor figures in the saved analytics', 'The Cloudflare analytics came back without visitor numbers.', 'Re-fetch in the Websites building.'));
    if (h.requests) {
      const cached = h.cachedPercent ?? (h.requests ? (100 * (h.cachedRequests ?? 0)) / h.requests : 0);
      findings.push(f('caching', cached >= 30 ? 'ok' : 'info', \\\${cached.toFixed(1)}% of requests served from cache, \\\${h.requests.toLocaleString('en-GB')} requests in 24 h, \\\${(h.bytes / 1e9).toFixed(2)} GB out.'));
    } else findings.push(f('caching', 'info', 'No request figures in the saved analytics'));
    if (h.threats != null) findings.push(f('threats', h.threats > 1000 ? 'warn' : 'ok', \\\${h.threats} threat\\\${h.threats === 1 ? '' : 's'} blocked in 24 h, h.threats > 1000 ? 'A lot - look at the Security Agent\\u2019s Cloudflare scan list for what is being probed.' : 'Normal background noise.'));
    const ai = s?.ai;
    if (ai) findings.push(f('ai', 'ok', \\\${ai.total} AI crawler request\\\${ai.total === 1 ? '' : 's'} in 24 h, \\\${(ai.bots ?? []).slice(0, 3).map((b) => \\\`\\\${b.name} (\\\${b.company}, \\\${b.kind})\\\`).join(' · ') || 'none named'} · \\\${Math.round((ai.share ?? 0) * 10000) / 100}% of all requests'));
    else findings.push(f('ai', 'info', 'AI crawler counts not in the saved analytics', 'Older cache, or the plan refused that query.'));
    return {
      figures: [fig('Visitors 24h', h.visitors), fig('Page views 24h', h.pageViews), fig('Cached', h.requests ? \\\`\\\${(h.cachedPercent ?? 0).toFixed(1)}%\\\` : '–'), fig('AI crawlers 24h', ai?.total ?? '–')],
      findings,
    };
  },`;
lines.splice(start, end - start + 1, block);
fs.writeFileSync(p, lines.join('\n'));
console.log('rewritten', start, '->', end);
