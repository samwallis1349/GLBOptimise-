// Classification helpers: crawler user agents, referrer sources, tool paths.
// User-agent matches are ESTIMATES (user agents can be spoofed). Only
// Cloudflare's verifiedBotCategory is treated as verified.

const BOTS = [
  ['Googlebot', 'Search engine', /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|storebot-google|google-extended/i],
  ['Bingbot', 'Search engine', /bingbot|bingpreview|msnbot|adidxbot/i],
  ['Applebot', 'Search engine', /applebot/i],
  ['DuckDuckBot', 'Search engine', /duckduckbot|duckassistbot/i],
  ['YandexBot', 'Search engine', /yandex/i],
  ['Baiduspider', 'Search engine', /baiduspider/i],
  ['Yahoo Slurp', 'Search engine', /slurp/i],
  ['PetalBot', 'Search engine', /petalbot/i],
  ['GPTBot / OpenAI', 'AI crawler', /gptbot|oai-searchbot|chatgpt-user/i],
  ['ClaudeBot / Anthropic', 'AI crawler', /claudebot|claude-web|claude-user|claude-searchbot|anthropic-ai/i],
  ['PerplexityBot', 'AI crawler', /perplexity/i],
  ['CCBot', 'AI crawler', /ccbot/i],
  ['Bytespider', 'AI crawler', /bytespider/i],
  ['Amazonbot', 'AI crawler', /amazonbot/i],
  ['Meta crawler', 'Social preview', /facebookexternalhit|meta-externalagent|meta-externalfetcher|facebot/i],
  ['Twitterbot', 'Social preview', /twitterbot/i],
  ['LinkedInBot', 'Social preview', /linkedinbot/i],
  ['Slackbot', 'Social preview', /slackbot/i],
  ['Discordbot', 'Social preview', /discordbot/i],
  ['WhatsApp', 'Social preview', /whatsapp/i],
  ['AhrefsBot', 'SEO tool', /ahrefsbot|ahrefssiteaudit/i],
  ['SemrushBot', 'SEO tool', /semrushbot|siteauditbot/i],
  ['MJ12bot', 'SEO tool', /mj12bot/i],
  ['DotBot', 'SEO tool', /dotbot/i],
  ['Uptime monitor', 'Monitoring', /uptimerobot|pingdom|statuscake|betteruptime|uptime-kuma|site24x7/i],
];
const GENERIC_BOT =
  /bot\b|bot\/|crawler|spider|crawl|curl\/|wget\/|python-requests|python-urllib|aiohttp|httpx|go-http-client|axios\/|node-fetch|undici|okhttp|java\/|libwww|scrapy|headlesschrome|phantomjs|httpclient|postmanruntime|zgrab|masscan|nmap/i;

export function classifyAgent(ua) {
  if (!ua || !ua.trim()) return { name: 'Empty user agent', group: 'Automated (unidentified)', bot: true };
  for (const [name, group, re] of BOTS) if (re.test(ua)) return { name, group, bot: true };
  if (GENERIC_BOT.test(ua)) return { name: 'Other automated client', group: 'Automated (unidentified)', bot: true };
  return { name: 'Browser-like', group: 'Browser-like', bot: false };
}

const SEARCH = [
  ['Google', /(^|\.)google\.[a-z.]+$/],
  ['Bing', /(^|\.)bing\.com$/],
  ['DuckDuckGo', /(^|\.)duckduckgo\.com$/],
  ['Yahoo', /(^|\.)yahoo\.[a-z.]+$/],
  ['Ecosia', /(^|\.)ecosia\.org$/],
  ['Yandex', /(^|\.)yandex\.[a-z.]+$/],
  ['Baidu', /(^|\.)baidu\.com$/],
  ['Brave Search', /^search\.brave\.com$/],
  ['Startpage', /(^|\.)startpage\.com$/],
  ['Qwant', /(^|\.)qwant\.com$/],
];
const AI = [
  ['ChatGPT', /(^|\.)(chatgpt\.com|chat\.openai\.com)$/],
  ['Perplexity', /(^|\.)perplexity\.ai$/],
  ['Claude', /(^|\.)claude\.ai$/],
  ['Gemini', /^gemini\.google\.com$/],
  ['Copilot', /^copilot\.microsoft\.com$/],
];
const SOCIAL = [
  ['Facebook', /(^|\.)(facebook\.com|fb\.com)$/],
  ['Instagram', /(^|\.)instagram\.com$/],
  ['X / Twitter', /(^|\.)(t\.co|twitter\.com|x\.com)$/],
  ['LinkedIn', /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ['Reddit', /(^|\.)reddit\.com$/],
  ['YouTube', /(^|\.)youtube\.com$/],
  ['Pinterest', /(^|\.)pinterest\.[a-z.]+$/],
  ['TikTok', /(^|\.)tiktok\.com$/],
];

/** Returns { source, kind } where kind ∈ Direct | Search | AI assistant | Social | Website | Internal */
export function classifyReferrer(host, ownHosts) {
  const h = String(host || '').toLowerCase().replace(/^www\./, (m) => m);
  if (!h) return { source: 'Direct / none', kind: 'Direct' };
  if (ownHosts.some((o) => h === o || h === `www.${o}` || `www.${h}` === o)) return { source: h, kind: 'Internal' };
  for (const [name, re] of AI) if (re.test(h)) return { source: name, kind: 'AI assistant' };
  for (const [name, re] of SEARCH) if (re.test(h)) return { source: name, kind: 'Search' };
  for (const [name, re] of SOCIAL) if (re.test(h)) return { source: name, kind: 'Social' };
  return { source: h, kind: 'Website' };
}

export function normalisePath(p) {
  let s = String(p || '/').split('?')[0].split('#')[0];
  s = s.replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '');
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s || '/';
}

export function toolName(path) {
  const seg = path.split('/').filter(Boolean).pop() || path;
  return seg.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
