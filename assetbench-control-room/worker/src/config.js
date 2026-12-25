// All configuration comes from Worker vars (wrangler.toml) and secrets.
// Secrets: CF_API_TOKEN, PASSWORD_HASH. Nothing here reaches the browser.

const list = (v, d) =>
  String(v ?? d)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

export function getConfig(env) {
  const mainHosts = list(env.MAIN_HOSTS, 'assetbench.co.uk,www.assetbench.co.uk');
  const habitatHosts = list(env.HABITAT_HOSTS, 'habitat.assetbench.co.uk');
  const DEFAULT_TOOLS = '^/tools?/[^/]+';
  let toolPatternSource = env.TOOL_PATH_PATTERN || DEFAULT_TOOLS;
  let toolPattern;
  try {
    toolPattern = new RegExp(toolPatternSource, 'i');
  } catch {
    toolPatternSource = DEFAULT_TOOLS;
    toolPattern = new RegExp(DEFAULT_TOOLS, 'i');
  }
  return {
    token: env.CF_API_TOKEN || '',
    zoneId: (env.CF_ZONE_ID || '').trim(),
    accountId: (env.CF_ACCOUNT_ID || '').trim(),
    sites: {
      main: { id: 'main', label: 'AssetBench', hosts: mainHosts, rumTag: (env.RUM_SITE_TAG_MAIN || '').trim() },
      habitat: {
        id: 'habitat',
        label: 'Habitat',
        hosts: habitatHosts,
        rumTag: (env.RUM_SITE_TAG_HABITAT || '').trim(),
      },
    },
    toolPattern,
    toolPatternSource,
    maxChunks: Math.min(num(env.MAX_QUERY_CHUNKS, 4), 8),
    maxSubrequests: num(env.MAX_SUBREQUESTS, 40),
    sessionIdleHours: num(env.SESSION_IDLE_HOURS, 72),
    sessionMaxHours: num(env.SESSION_MAX_HOURS, 336),
    shortMaxHours: num(env.SESSION_SHORT_HOURS, 12),
    rememberMaxHours: num(env.REMEMBER_MAX_HOURS, 2160), // 90 days
    rememberIdleHours: num(env.REMEMBER_IDLE_HOURS, 720), // 30 days unused
  };
}

export function missingConfig(cfg) {
  const missing = [];
  if (!cfg.token) missing.push('CF_API_TOKEN (secret)');
  if (!cfg.zoneId) missing.push('CF_ZONE_ID');
  return missing;
}
