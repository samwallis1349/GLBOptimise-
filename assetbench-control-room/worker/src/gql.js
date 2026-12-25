// Cloudflare GraphQL Analytics client, plan-limit discovery and chunked
// "adaptive" dataset queries. Every query result is real API data; nothing is
// synthesised. Failures are reported, never papered over.

const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';

export class CfError extends Error {
  constructor(message, { status, kind } = {}) {
    super(message);
    this.status = status;
    this.kind = kind || 'api';
  }
}

/** Serialise a JS value as a GraphQL input literal (keys unquoted). */
export function lit(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return `[${v.map(lit).join(',')}]`;
  if (typeof v === 'object') {
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .map(([k, x]) => `${k}:${lit(x)}`)
      .join(',')}}`;
  }
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(String(v));
}

export async function gql(ctx, query) {
  ctx.stats.requests++;
  if (ctx.stats.requests > ctx.maxSubrequests) {
    throw new CfError('Query budget for this refresh reached', { kind: 'budget' });
  }
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
    });
  } catch (e) {
    throw new CfError(`Network error contacting Cloudflare: ${e.message}`, { kind: 'network' });
  }
  if (res.status === 401 || res.status === 403) {
    throw new CfError('Cloudflare rejected the API token (check token and permissions)', {
      status: res.status,
      kind: 'auth',
    });
  }
  if (res.status === 429) throw new CfError('Cloudflare API rate limit reached', { status: 429, kind: 'rate' });
  if (!res.ok) throw new CfError(`Cloudflare API HTTP ${res.status}`, { status: res.status });
  let body;
  try {
    body = await res.json();
  } catch {
    throw new CfError('Cloudflare API returned invalid JSON');
  }
  if (body.errors && body.errors.length) {
    const msg = body.errors.map((e) => e.message).join('; ');
    const kind = /authoriz|permission|access/i.test(msg) ? 'auth' : 'api';
    throw new CfError(msg, { kind });
  }
  return body.data;
}

// ---------------------------------------------------------------------------
// Plan limits ("settings" node) — tells us how far back and how wide a single
// query may go for each dataset on this account's plan.

const LIMIT_FIELDS = 'enabled maxDuration notOlderThan maxPageSize';

export async function getSettings(ctx) {
  const cacheKey = `settings:v1:${ctx.cfg.zoneId}:${ctx.cfg.accountId}`;
  const cached = await ctx.env.KV.get(cacheKey, 'json').catch(() => null);
  if (cached) return cached;

  const out = { zone: null, account: null };
  const [z, a] = await Promise.allSettled([
    gql(
      ctx,
      `{viewer{zones(filter:{zoneTag:${lit(ctx.cfg.zoneId)}}){settings{
        httpRequestsAdaptiveGroups{${LIMIT_FIELDS}}
        firewallEventsAdaptiveGroups{${LIMIT_FIELDS}}
      }}}}`
    ),
    ctx.cfg.accountId
      ? gql(
          ctx,
          `{viewer{accounts(filter:{accountTag:${lit(ctx.cfg.accountId)}}){settings{
            rumPageloadEventsAdaptiveGroups{${LIMIT_FIELDS}}
            rumPerformanceEventsAdaptiveGroups{${LIMIT_FIELDS}}
            workersInvocationsAdaptive{${LIMIT_FIELDS}}
          }}}}`
        )
      : Promise.reject(new Error('no account')),
  ]);
  if (z.status === 'fulfilled') out.zone = z.value?.viewer?.zones?.[0]?.settings || null;
  if (a.status === 'fulfilled') out.account = a.value?.viewer?.accounts?.[0]?.settings || null;
  if (out.zone || out.account) {
    await ctx.env.KV.put(cacheKey, JSON.stringify(out), { expirationTtl: 6 * 3600 }).catch(() => {});
  }
  return out;
}

const HOUR = 3600e3;

/**
 * Work out which time chunks to query for a dataset given plan limits.
 * Returns { chunks:[[startMs,endMs]], coveredStart, note, disabled }.
 */
export function planWindow(limit, startMs, endMs, maxChunks, nowMs = Date.now()) {
  if (limit && limit.enabled === false) {
    return { disabled: true, note: 'Not included in your Cloudflare plan' };
  }
  let s = startMs;
  const notes = [];
  if (limit && limit.notOlderThan) {
    // keep a 10 minute safety margin, aligned to the hour
    const oldest = Math.ceil((nowMs - limit.notOlderThan * 1000 + 600e3) / HOUR) * HOUR;
    if (s < oldest) {
      s = oldest;
      notes.push(`plan keeps ${humanDuration(limit.notOlderThan)} of history`);
    }
  }
  if (s >= endMs) return { disabled: true, note: 'Outside the history your plan keeps' };
  const width = limit && limit.maxDuration ? limit.maxDuration * 1000 : endMs - s;
  const chunks = [];
  let e = endMs;
  while (e > s && chunks.length < maxChunks) {
    const cs = Math.max(s, e - width);
    chunks.push([cs, e]);
    e = cs;
  }
  const coveredStart = e > s ? e : s;
  if (e > s) notes.push(`limited to the most recent ${humanDuration((endMs - coveredStart) / 1000)}`);
  return { chunks, coveredStart, note: notes.length ? notes.join('; ') : null };
}

export function humanDuration(sec) {
  const h = sec / 3600;
  if (h < 48) return `${Math.round(h)} hours`;
  return `${Math.round(h / 24)} days`;
}

/**
 * Run a set of aliased sub-queries against one adaptive dataset, chunked to fit
 * plan limits, and merge the rows across chunks.
 *
 * subs: { alias: { dims:[...], fields:'count sum{...}', filter:{}, orderBy:'count_DESC', limit } }
 */
export async function adaptive(ctx, { scope, dataset, limit, startMs, endMs, baseFilter = {}, subs, maxChunks }) {
  const plan = planWindow(limit, startMs, endMs, maxChunks ?? ctx.cfg.maxChunks);
  if (plan.disabled) return { status: 'unavailable', message: plan.note };

  const scopeOpen =
    scope === 'zone'
      ? `viewer{zones(filter:{zoneTag:${lit(ctx.cfg.zoneId)}}){`
      : `viewer{accounts(filter:{accountTag:${lit(ctx.cfg.accountId)}}){`;

  const results = await Promise.all(
    plan.chunks.map(([cs, ce]) => {
      const parts = Object.entries(subs).map(([alias, s]) => {
        const filter = {
          ...baseFilter,
          datetime_geq: new Date(cs).toISOString(),
          datetime_leq: new Date(ce - 1000).toISOString(),
          ...(s.filter || {}),
        };
        const dims = s.dims && s.dims.length ? `dimensions{${s.dims.join(' ')}}` : '';
        const order = s.orderBy ? `,orderBy:[${s.orderBy}]` : '';
        return `${alias}:${dataset}(limit:${s.limit || 100},filter:${lit(filter)}${order}){${s.fields} ${dims}}`;
      });
      return gql(ctx, `{${scopeOpen}${parts.join(' ')}}}}`);
    })
  );

  const merged = {};
  for (const alias of Object.keys(subs)) {
    const lists = results.map((r) => {
      const node = scope === 'zone' ? r?.viewer?.zones?.[0] : r?.viewer?.accounts?.[0];
      return (node && node[alias]) || [];
    });
    merged[alias] = mergeRows(lists, subs[alias].dims || []);
  }
  return {
    status: 'ok',
    data: merged,
    coverage: {
      start: new Date(plan.coveredStart).toISOString(),
      end: new Date(endMs).toISOString(),
      requestedStart: new Date(startMs).toISOString(),
      partial: plan.coveredStart > startMs,
      note: plan.note,
      chunks: plan.chunks.length,
    },
  };
}

/** Flatten a GraphQL group row into { key fields..., count, sum_x, avg_x } */
function flatten(row, dims) {
  const out = {};
  for (const d of dims) out[d] = row.dimensions ? row.dimensions[d] : undefined;
  if (typeof row.count === 'number') out.count = row.count;
  for (const grp of ['sum', 'avg', 'quantiles', 'uniq']) {
    if (row[grp]) for (const [k, v] of Object.entries(row[grp])) out[`${grp}.${k}`] = v;
  }
  return out;
}

/** Merge rows from several time chunks: sums add, averages are count-weighted. */
export function mergeRows(lists, dims) {
  const map = new Map();
  for (const list of lists) {
    for (const raw of list) {
      const row = flatten(raw, dims);
      const key = dims.map((d) => String(row[d])).join('\u0001');
      const w = row.count ?? row['sum.requests'] ?? 1;
      const cur = map.get(key);
      if (!cur) {
        const init = { ...row, _w: w };
        map.set(key, init);
        continue;
      }
      for (const [k, v] of Object.entries(row)) {
        if (dims.includes(k) || typeof v !== 'number') continue;
        if (k.startsWith('avg.') || k.startsWith('quantiles.')) {
          cur[k] = cur._w + w > 0 ? (cur[k] * cur._w + v * w) / (cur._w + w) : v;
        } else {
          cur[k] = (cur[k] || 0) + v;
        }
      }
      cur._w += w;
    }
  }
  return [...map.values()].map(({ _w, ...r }) => r);
}
