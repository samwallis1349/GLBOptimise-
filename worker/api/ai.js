/**
 * Cheap AI on Cloudflare Workers AI (27 Oct, user: "what could AI do for our website, think cheap" -> a fix plan after
 * a check, and plain-English tool search). Both run on the free daily Workers AI allowance, are cached in KV and
 * capped per visitor per day, and never see anyone's file: only the numbers a check already shows on screen.
 *
 *   POST /api/ai/fixplan <- { tool, target, score, problems: [{ name, value, budget, state, tools: [slug] }] }
 *        -> { ok, steps: [{ text, tool, toolName }], ai } - ai: false = the rule-based plan (AI off, over the cap or failed)
 *   POST /api/ai/route   <- { q } -> { ok, tools: [{ id, name, route, score }] } - the tools that best match what you typed
 */
import Anthropic from '@anthropic-ai/sdk';
import { TOOLS } from '../../src/shared/config/tools.js';
import { PRO_AI_CREDITS } from '../../src/shared/config/pricing.js';

const PLAN_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
const EMBED_MODEL = '@cf/baai/bge-small-en-v1.5';
const COLOURING_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
// user, 5 Dec 2026: "we're using the basic chatgpt image, i want to use the 2.66 sunburst model" (gpt-image-2.6-sunburst)
const OPENAI_COLOURING_MODEL = 'gpt-image-2.6-sunburst';
const DAILY_CAP = 40; // AI calls per visitor per day (cached answers don't count)
const COLOURING_DAILY_CAP = 200; // Free AI colouring page conversions per visitor per day
const OPENAI_DAILY_CAP = 25; // Paid OpenAI colouring page cap per visitor per day (cost safety guard)
// Robot Lair (shop page): Pro AI free to everyone, paid from the site's OpenAI balance (user, 4 Dec 2026: "make the
// open ai free on the website for the lair, it'll run out when I run out"). Per visitor per day, so one person can't
// drain the balance; when OpenAI refuses (balance gone) the lair falls back to the free AI by itself.
const LAIR_FREE_OPENAI_DAILY_CAP = 5;
const LAIR_SITE_OPENAI_DAILY_CAP = 20; // SEC-03: site-wide daily spend ceiling across all IPs for unauthenticated source=lair
// Claude in the lair's AI rack (user, 4 Dec 2026: "add a claude option to the AI rack in free gift"). Claude doesn't
// make pictures, so it looks at the visitor's picture and draws the colouring page as SVG line art. Needs the Worker
// secret ANTHROPIC_API_KEY (npx wrangler secret put ANTHROPIC_API_KEY); without it the lair falls back to the free AI.
// Roughly 2k tokens in + ~10-25k out (thinking + a detailed SVG): ~20-45p a page on Opus 5.5 at low effort.
const CLAUDE_COLOURING_MODEL = 'claude-opus-5-5';
const LAIR_FREE_CLAUDE_DAILY_CAP = 5;
const LAIR_SITE_CLAUDE_DAILY_CAP = 20; // SEC-03: site-wide daily spend ceiling across all IPs for unauthenticated source=lair
// the Christmas colouring page brief (user, 4 Dec 2026): the free AI's 'xmas' style uses it as is; Claude gets it
// with how to hand the drawing back as SVG
const CLAUDE_BRIEF = `Create a clean black-and-white children's colouring book page based on the uploaded character reference. Show the character in a heroic, joyful action pose—wide stance, arms flung out, leaping straight toward the viewer—bursting right through the open "25" door of a giant tilted Christmas advent calendar.
Character: Keep the exact likeness, hair, and recognizable features of the uploaded character, translated into friendly, bold comic-book line art (optionally wearing a Santa hat and chunky winter boots).
Scene & Props: Behind the character is an oversized advent calendar with clearly numbered square doors (21, 22, 23, 24, and a shattered open 25) and a big ribbon bow on top. Surrounding the character in mid-air are crisp, un-blurred wrapped gift boxes of various sizes with big bows, stripes, and polka dots, plus swirling ribbons, snowflakes, stars, and dynamic comic-style starburst action lines. The character's boots are planted in simple, wavy snowdrifts along the bottom.
Optional Text: At the top, add bold, hollow bubble-letter outline text reading "ULTIMATE CHRISTMAS DELIVERY" and "DECEMBER 25" at the bottom so the letters can be coloured in. No movie credits, no watermarks.
Style Rules: Pure crisp black ink outlines on a solid pure white background. Thick, clean, closed vector-like linework suitable for crayons and markers. NO shading, NO grey tones, NO gradients, NO cross-hatching, NO blurry motion effects, and NO photorealistic smoke or dust speckles. Vertical portrait 2:3 poster aspect ratio.`;
const CLAUDE_SVG_PROMPT = `${CLAUDE_BRIEF}

Draw it as SVG. Reply with ONE complete SVG document and nothing else: start with <svg and end with </svg>.
Use viewBox="0 0 1024 1536" (portrait 2:3) and a white background rect. Only black outlines: stroke="#000" with
fill="none" or fill="#fff"; stroke-width 4 to 8 for main outlines, 2 to 4 for details. For the hollow bubble letters use
<text> with fill="#fff" stroke="#000" and a heavy rounded font-family such as "Arial Black", sans-serif. Keep every
shape closed so it can be coloured in. No gradients, no grey, no filters, no images, no scripts, no external references.`;

// keep only drawing: no scripts, event handlers, foreign content or outside links in what we hand back
function cleanSvg(text) {
  const m = /<svg[\s\S]*<\/svg>/i.exec(String(text || ''));
  if (!m) return null;
  let svg = m[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(image|use|a|iframe|animate|set)\b[^>]*\/?>/gi, '')
    .replace(/<\/(a|animate|set)>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("[^"]*"|'[^']*')/gi, '');
  if (!/xmlns=/.test(svg)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return svg;
}
const PRO_MONTHLY_CREDITS = PRO_AI_CREDITS;

const SAFE_FALLBACK_PROMPT =
  'Black and white line art illustration on a pure solid white background. Clean confident black ink outlines only, fillable white shapes, zero colour, zero grey shading, zero gradients, colouring book page style.';

// The free AI misspells titles ("CHRSTMAS", "DCCMBER"), so its version of the brief has no title text: it leaves the
// top and bottom of the page empty and the lair stamps "ULTIMATE CHRISTMAS DELIVERY" / "DECEMBER 25" on in outline
// letters (user, 4 Dec 2026: "do the text fix").
const XMAS_FREE_PROMPT = CLAUDE_BRIEF
  .replace(/\nOptional Text:[^\n]*/, '')
  + '\nLayout: leave the top 20% and the bottom 12% of the page completely empty pure white (titles are added later). '
  + 'No words, letters or captions anywhere; the only writing is the numbers on the calendar doors.';
// if the safety filter trips on the action wording, a gentler Christmas version before the plain line-art one
const XMAS_GENTLE_PROMPT =
  'A cheerful black-and-white children\'s colouring book page of the character from the reference picture, happily ' +
  'jumping out of the open number 25 door of a big Christmas advent calendar with a ribbon bow on top, surrounded by ' +
  'wrapped gift boxes with bows, ribbons, snowflakes and stars, standing on soft snowdrifts. Keep the character\'s ' +
  'likeness and features as friendly comic line art. Clean thick black outlines on pure white, closed shapes for ' +
  'crayons, no shading, no grey, no gradients. Leave the top 20% and bottom 12% of the page empty white, no words.';

const STYLE_PROMPTS = {
  // the Robot Lair's Christmas page (user, 4 Dec 2026: "use the free AI with that christmas prompt instead")
  xmas: XMAS_FREE_PROMPT,
  scene:
    'Create a complete, commercial-grade black-and-white colouring book page from this ENTIRE illustrated scene. ' +
    'PRESERVE EVERYTHING IN THE IMAGE — keep the main subject, ALL foreground elements (rubble, ground, rocks, debris, props), ALL midground details, AND ALL background scenery (buildings, windows, skyline, clouds, mountains, trees, vehicles, energy effects) in their exact positions and proportions. ' +
    'DO NOT erase, crop, or remove the background or foreground scenery! ' +
    'Convert every coloured and dark-shaded surface — including dark skies, shadows, and dark rubble — into crisp, clean, fillable pure white (#FFFFFF) interior shapes outlined by confident pure black (#000000) ink lines. ' +
    'Zero colour, zero grey shading, zero large solid black fills, zero gradients, zero cross-hatching, zero text or watermarks. ' +
    'Every foreground, subject, and background object must remain as crisp, closed, ready-to-colour black outlines on pure white.',

  clean:
    'Create a clean, commercial-grade black-and-white colouring book page from this illustration. ' +
    'Preserve the exact subject proportions, pose, silhouette, outfit details, emblems, folds, AND any foreground or background scenery present in the image with high fidelity. ' +
    'Use only pure black (#000000) confident, smooth vector-style ink outlines on a pure solid white (#FFFFFF) background. ' +
    'Convert all coloured and shaded surfaces (including dark skies and shadows) into clean fillable white interior shapes. ' +
    'Zero colour, zero grey shading, zero gradients, zero cross-hatching, zero textures, zero text or watermarks. ' +
    'Bold clean outer silhouettes with crisp corners and smooth continuous internal linework.',

  kids:
    'Create a bold, simple black-and-white colouring book page from this illustration. ' +
    'Preserve the exact character proportions, pose, silhouette, and any foreground or background scenery while simplifying tiny details into big, clear, easy-to-colour closed shapes. ' +
    'Use extra-thick, bold, smooth, friendly pure black (#000000) marker-style outlines on a pure solid white (#FFFFFF) background. ' +
    'Convert all colours and shaded areas into large pure white fillable spaces suitable for crayons and markers. ' +
    'Zero colour, zero grey shading, zero gradients, zero tiny clutter, zero text or watermarks.',

  detailed:
    'Create a detailed, intricate black-and-white ink colouring book page from this illustration. ' +
    'Preserve the exact proportions, pose, silhouette, every fine engraving, seam, trim, emblem, cloth fold, AND all foreground and background scenery with precision. ' +
    'Use crisp, refined pure black (#000000) technical-pen ink lines on a pure solid white (#FFFFFF) background with clean closed fillable sections. ' +
    'Convert all coloured and shaded surfaces into pure white fillable areas. ' +
    'Zero colour, zero grey shading, zero gradients, zero smudging, zero text or watermarks.',

  manga:
    'Create a dynamic, professional comic-ink black-and-white colouring page from this illustration. ' +
    'Preserve the exact proportions, pose, silhouette, outfit detail, and all foreground and background scenery from the image. ' +
    'Use crisp, confident comic-ink black lines (#000000) with strong bold outer contours, clean tapered line weights, and sharp geometric edges on a pure solid white (#FFFFFF) background. ' +
    'Convert all coloured and shaded surfaces into clean pure white fillable shapes. ' +
    'Zero colour, zero grey wash, zero screentones, zero halftones, zero gradients, zero text or watermarks.',
};

async function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ua = new Uint8Array(da);
  const ub = new Uint8Array(db);
  let diff = a.length ^ b.length;
  for (let i = 0; i < ua.length; i += 1) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

async function verifyTurnstileIfConfigured(request, env, token) {
  if (!env?.TURNSTILE_SECRET_KEY) return true;
  const t = String(token || request.headers.get('CF-Turnstile-Token') || '').trim();
  if (!t) return false;
  try {
    const fd = new FormData();
    fd.append('secret', env.TURNSTILE_SECRET_KEY);
    fd.append('response', t);
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) fd.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
    const data = await r.json().catch(() => null);
    return Boolean(data?.success);
  } catch {
    return false;
  }
}

async function isAdminKey(request, env, form = null) {
  const auth = request.headers.get('Authorization') || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const key = String(form?.get?.('license_key') || bearer || request.headers.get('X-Admin-Key') || '').trim();
  if (!key) return false;
  if (env?.ADMIN_UNLOCK_KEY && (await timingSafeEqual(key, env.ADMIN_UNLOCK_KEY))) return true;
  if (env?.API_ADMIN_KEY && (await timingSafeEqual(key, env.API_ADMIN_KEY))) return true;
  return false;
}

export async function verifyProLicense(request, env, rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) return { allowed: false, reason: 'missing' };

  // Owner admin unlock key — unlimited for testing & owner use
  if (env.ADMIN_UNLOCK_KEY && (await timingSafeEqual(key, env.ADMIN_UNLOCK_KEY))) {
    return { allowed: true, admin: true, plan: 'admin', limit: 9999, used: 0, remaining: 9999 };
  }

  if (!env.TRIALS) return { allowed: true, admin: false, plan: 'dev', limit: 50, used: 0, remaining: 50 };

  const hash = await sha(key.toUpperCase());
  const record = await env.TRIALS.get(`lic:${hash}`, 'json');
  if (!record || record.status !== 'active') {
    return { allowed: false, reason: 'invalid' };
  }
  if (record.subscription) {
    const subStatus = await env.TRIALS.get(`licsub:${record.subscription}`);
    if (subStatus && subStatus !== 'active') return { allowed: false, reason: 'invalid' };
  }
  // Single-tool key must be for line-studio or image-to-vector (or Full Access / Lifetime / Team)
  if (record.plan === 'tool' && record.tool && !['line-studio', 'image-to-vector'].includes(record.tool)) {
    return { allowed: false, reason: 'wrong_tool' };
  }

  const limit = PRO_MONTHLY_CREDITS[record.plan] ?? PRO_MONTHLY_CREDITS.default;
  const month = new Date().toISOString().slice(0, 7);
  const creditKey = `ai:cp:credits:${month}:${hash.slice(0, 24)}`;
  const used = Number(await env.TRIALS.get(creditKey)) || 0;
  if (used >= limit) {
    return { allowed: false, reason: 'exhausted', plan: record.plan, limit, used, remaining: 0 };
  }
  return { allowed: true, admin: false, plan: record.plan, limit, used, remaining: limit - used, creditKey };
}
const CACHE_TTL = 7 * 86400;
const TOOL_BY_SLUG = new Map(TOOLS.map((t) => [t.route?.replace(/^\//, '') ?? t.id, t]));
const toolName = (slug) => TOOL_BY_SLUG.get(slug)?.name ?? slug;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS_HEADERS } });
const sha = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const clip = (v, n) => String(v ?? '').slice(0, n);

/** True when this visitor still has AI calls left today (counted per hashed IP; no KV = no cap, e.g. tests). */
export async function underCap(request, env) {
  if (!env.TRIALS) return true;
  const day = new Date().toISOString().slice(0, 10);
  const who = await sha(`${request.headers.get('CF-Connecting-IP') || 'local'}|${env.TRIAL_SALT || 'ab'}`);
  const key = `ai:cap:${day}:${who.slice(0, 24)}`;
  const n = Number(await env.TRIALS.get(key)) || 0;
  if (n >= DAILY_CAP) return false;
  await env.TRIALS.put(key, String(n + 1), { expirationTtl: 2 * 86400 });
  return true;
}

/** Problems as the check sent them, cleaned: only known tool slugs, at most 12. */
function cleanProblems(list) {
  return (Array.isArray(list) ? list : []).slice(0, 12).map((p) => ({
    name: clip(p.name, 60), value: clip(p.value, 40), budget: clip(p.budget, 40),
    state: ['bad', 'warn'].includes(p.state) ? p.state : 'warn',
    tools: (Array.isArray(p.tools) ? p.tools : []).map(String).filter((s) => TOOL_BY_SLUG.has(s)).slice(0, 3),
  })).filter((p) => p.name && p.tools.length);
}

/** The plan with no AI: the worst problems first, one step each, with their first fixing tool (deduped). */
export function rulePlan(problems) {
  const seen = new Set();
  const steps = [];
  for (const p of [...problems].sort((a, b) => (a.state === 'bad' ? 0 : 1) - (b.state === 'bad' ? 0 : 1))) {
    const slug = p.tools.find((s) => !seen.has(s));
    if (!slug) continue;
    seen.add(slug);
    steps.push({ text: `${p.name} is ${p.value}${p.budget ? `, over the ${p.budget} budget` : ''}${p.state === 'warn' ? ' (close to the limit)' : ''}: fix it with ${toolName(slug)}.`, tool: slug, toolName: toolName(slug) });
    if (steps.length === 4) break;
  }
  return steps;
}

export async function fixPlan(request, env) {
  const body = await request.json().catch(() => ({}));
  const problems = cleanProblems(body.problems);
  const target = clip(body.target, 60);
  if (!problems.length) return json({ ok: true, steps: [], ai: false });
  const fallback = rulePlan(problems);
  const key = `ai:plan:v3:${await sha(JSON.stringify({ target, problems }))}`;
  const cached = env.TRIALS && (await env.TRIALS.get(key, 'json'));
  if (cached) return json({ ok: true, steps: cached, ai: true, cached: true });
  if (!env.AI || !(await underCap(request, env))) return json({ ok: true, steps: fallback, ai: false });
  const allowed = [...new Set(problems.flatMap((p) => p.tools))];
  try {
    const out = await env.AI.run(PLAN_MODEL, {
      messages: [
        { role: 'system', content: 'You help game and app developers make a 3D model fit a performance budget. Write a short fix plan: 2 to 4 steps, most important first. Each step is one plain sentence (max 20 words) saying what to change, quoting only the numbers given, in the pattern: Bring <problem> down from <value> to under <budget>. If a problem has no budget, give no target number at all (say what to do instead). Never calculate percentages or invent numbers. Do not mention tool names or slugs in the sentence (a button shows the tool); put the slug in the tool field, from the allowed list only. British English, no hype.' },
        { role: 'user', content: `Target: ${target || 'a realtime 3D app'}\nProblems:\n${problems.map((p) => `- ${p.name}: ${p.value} (budget ${p.budget || 'n/a'}, ${p.state === 'bad' ? 'over' : 'close'}) - tools: ${p.tools.join(', ')}`).join('\n')}\nAllowed tool slugs: ${allowed.join(', ')}` },
      ],
      response_format: { type: 'json_schema', json_schema: { type: 'object', properties: { steps: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, tool: { type: 'string' } }, required: ['text', 'tool'] } } }, required: ['steps'] } },
      max_tokens: 400,
    });
    const raw = typeof out?.response === 'string' ? JSON.parse(out.response) : out?.response;
    const steps = (raw?.steps ?? []).filter((s) => allowed.includes(s.tool) && s.text).slice(0, 4).map((s) => ({ text: clip(s.text, 220), tool: s.tool, toolName: toolName(s.tool) }));
    if (steps.length < 1) return json({ ok: true, steps: fallback, ai: false });
    if (env.TRIALS) await env.TRIALS.put(key, JSON.stringify(steps), { expirationTtl: CACHE_TTL });
    return json({ ok: true, steps, ai: true });
  } catch {
    return json({ ok: true, steps: fallback, ai: false });
  }
}

const VALID_OPTIMISER_STEPS = ['cleanup', 'animations', 'textures', 'geometry-compress', 'simplify', 'lods'];

/**
 * POST /api/ai/optimiser-advice
 * Explains what makes a 3D model heavy and suggests the step order for AI Game-Ready Optimiser.
 * Sees ONLY compact stats JSON (never the 3D model file); runs on free Workers AI with 24h KV cache.
 */
export async function optimiserAdvice(request, env) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || !body.stats || !body.preset) {
    return json({ error: 'Invalid request body: stats and preset are required.' }, 400);
  }
  const compact = { stats: body.stats, preset: body.preset };
  const raw = JSON.stringify(compact);
  if (raw.length > 32 * 1024) {
    return json({ error: 'Stats payload exceeds 32 KB limit.' }, 413);
  }
  const key = `ai:optadv:v1:${await sha(raw)}`;
  const cached = env.TRIALS && (await env.TRIALS.get(key, 'json'));
  if (cached) return json({ ...cached, cached: true });
  if (!env.AI || !(await underCap(request, env))) {
    return json({ error: 'Workers AI unavailable or daily cap reached.' }, 503);
  }
  try {
    const out = await env.AI.run(PLAN_MODEL, {
      messages: [
        {
          role: 'system',
          content:
            'You are a concise 3D technical artist advising a browser-based game asset optimiser. Analyse ONLY the JSON stats and target preset. Never invent metrics not present in the JSON. Write a crisp 3 sentence British English summary explaining what makes this asset heavy and the best optimisation order (cleanup, animations, textures, geometry-compress, simplify, lods).',
        },
        {
          role: 'user',
          content: `STATS: ${JSON.stringify(body.stats)}\nTARGET_PRESET: ${JSON.stringify(body.preset)}`,
        },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            recommendedSteps: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'recommendedSteps'],
        },
      },
      max_tokens: 320,
    });
    const parsed = typeof out?.response === 'string' ? JSON.parse(out.response) : out?.response;
    const summary = clip(parsed?.summary, 520).trim();
    const steps = (Array.isArray(parsed?.recommendedSteps) ? parsed.recommendedSteps : [])
      .filter((s) => VALID_OPTIMISER_STEPS.includes(s));
    if (!summary) return json({ error: 'Empty AI response' }, 503);
    const payload = {
      source: 'gemini',
      summary,
      recommendedSteps: steps.length ? [...new Set(steps)] : VALID_OPTIMISER_STEPS,
      textureLabels: [],
    };
    if (env.TRIALS) await env.TRIALS.put(key, JSON.stringify(payload), { expirationTtl: CACHE_TTL });
    return json(payload);
  } catch {
    return json({ error: 'Workers AI error' }, 503);
  }
}

// ---- plain-English tool search: one embedding per tool (made once, kept in KV), then cosine similarity
const toolText = (t) => `${t.name}. ${t.description ?? ''} ${(t.keywords ?? []).join(', ')}`.slice(0, 500);
const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };

async function toolVectors(env) {
  const list = TOOLS.filter((t) => t.route && t.status !== 'paused');
  const key = `ai:tools:${(await sha(list.map(toolText).join('|'))).slice(0, 16)}`; // new tools or wording = new vectors
  const cached = env.TRIALS && (await env.TRIALS.get(key, 'json'));
  if (cached) return cached;
  const out = await env.AI.run(EMBED_MODEL, { text: list.map(toolText) });
  const vectors = list.map((t, i) => ({ id: t.id, name: t.name, route: t.route, v: out.data[i] }));
  if (env.TRIALS) await env.TRIALS.put(key, JSON.stringify(vectors), { expirationTtl: 30 * 86400 });
  return vectors;
}

export async function routeQuery(request, env) {
  const body = await request.json().catch(() => ({}));
  const q = clip(body.q, 200).trim().toLowerCase();
  if (q.length < 3) return json({ ok: true, tools: [] });
  const key = `ai:route:v2:${await sha(q)}`;
  const cached = env.TRIALS && (await env.TRIALS.get(key, 'json'));
  if (cached) return json({ ok: true, tools: cached, cached: true });
  if (!env.AI || !(await underCap(request, env))) return json({ ok: true, tools: [], ai: false });
  try {
    const [vectors, out] = await Promise.all([toolVectors(env), env.AI.run(EMBED_MODEL, { text: [q] })]);
    const qv = out.data[0];
    const tools = vectors.map((t) => ({ id: t.id, name: t.name, route: t.route, score: +cosine(qv, t.v).toFixed(3) }))
      .sort((a, b) => b.score - a.score).filter((t, i) => i < 3 && t.score >= 0.5);
    if (env.TRIALS && tools.length) await env.TRIALS.put(key, JSON.stringify(tools), { expirationTtl: CACHE_TTL }); // nothing found is never cached
    return json({ ok: true, tools });
  } catch {
    return json({ ok: true, tools: [], ai: false });
  }
}

// ---- Free AI Artwork -> Colouring Page (@cf/black-forest-labs/flux-2-klein-4b on Workers AI) ----
async function underColouringCap(request, env) {
  if (!env.TRIALS) return true;
  const day = new Date().toISOString().slice(0, 10);
  const who = await sha(`${request.headers.get('CF-Connecting-IP') || 'local'}|${env.TRIAL_SALT || 'ab'}`);
  const key = `ai:cp:${day}:${who.slice(0, 24)}`;
  const n = Number(await env.TRIALS.get(key)) || 0;
  if (n >= COLOURING_DAILY_CAP) return false;
  await env.TRIALS.put(key, String(n + 1), { expirationTtl: 2 * 86400 });
  return true;
}

function snapDim(v, fallback = 768) {
  const n = Math.max(512, Math.min(1024, Math.round((Number(v) || fallback) / 16) * 16));
  return n;
}

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function underOpenAiCap(request, env, cap = OPENAI_DAILY_CAP, kind = 'openai') {
  if (!env.TRIALS) return true;
  const day = new Date().toISOString().slice(0, 10);
  const who = await sha(`${request.headers.get('CF-Connecting-IP') || 'local'}|${env.TRIAL_SALT || 'ab'}`);
  const key = `ai:cp:${kind}:${day}:${who.slice(0, 24)}`;
  const n = Number(await env.TRIALS.get(key)) || 0;
  if (n >= cap) return false;
  await env.TRIALS.put(key, String(n + 1), { expirationTtl: 2 * 86400 });
  return true;
}

export async function colouringPage(request, env) {
  let formIn;
  try {
    formIn = await request.formData();
  } catch {
    return json({ ok: false, error: 'Expected multipart/form-data with an image file.' }, 400);
  }

  const provider = String(formIn.get('provider') || 'cf').toLowerCase();
  const reqStyle = String(formIn.get('style') || 'clean').toLowerCase();
  const style = Object.prototype.hasOwnProperty.call(STYLE_PROMPTS, reqStyle) ? reqStyle : 'clean';
  const prompt = STYLE_PROMPTS[style];

  const file = formIn.get('image');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return json({ ok: false, error: 'Missing image file.' }, 400);
  }
  if (file.size > 6 * 1024 * 1024) {
    return json({ ok: false, error: 'Image too large (max 6 MB).' }, 413);
  }

  const width = snapDim(formIn.get('width'), 768);
  const height = snapDim(formIn.get('height'), 768);

  // ---- CLAUDE: SVG line art from the picture (the Robot Lair's AI rack only) ----
  if (provider === 'claude') {
    if (String(formIn.get('source') || '') !== 'lair') return json({ ok: false, error: 'Claude colouring pages are made in the Robot Lair on the Shop page.' }, 400);
    if (!env.ANTHROPIC_API_KEY) return json({ ok: false, needsKey: true, error: 'Claude is not set up yet (no ANTHROPIC_API_KEY).' }, 503);
    const admin = await isAdminKey(request, env, formIn);
    if (!admin) {
      if (!(await verifyTurnstileIfConfigured(request, env, formIn.get('cf-turnstile-response')))) {
        return json({ ok: false, error: 'Verification required before running Claude in the Robot Lair.' }, 403);
      }
      if (!(await underSiteCap(env, 'lair-claude', LAIR_SITE_CLAUDE_DAILY_CAP))) {
        return json({ ok: false, limit: true, siteLimit: true, error: `Today's Robot Lair Claude allowance is full (${LAIR_SITE_CLAUDE_DAILY_CAP}/day site-wide). Try Free AI or check back tomorrow.` }, 429);
      }
      if (!(await underOpenAiCap(request, env, LAIR_FREE_CLAUDE_DAILY_CAP, 'claude'))) {
        return json({ ok: false, limit: true, error: `Daily Claude limit reached (${LAIR_FREE_CLAUDE_DAILY_CAP}/day).` }, 429);
      }
    }
    const type = String(file.type || 'image/jpeg').toLowerCase();
    const mediaType = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type) ? type : 'image/jpeg';
    try {
      const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
      const stream = client.messages.stream({
        model: CLAUDE_COLOURING_MODEL,
        max_tokens: 32000,
        output_config: { effort: 'low' },
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: bytesToBase64(new Uint8Array(await file.arrayBuffer())) } },
            { type: 'text', text: CLAUDE_SVG_PROMPT },
          ],
        }],
      });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') return json({ ok: false, error: 'Claude would not draw that picture - try another one.' }, 422);
      const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const svg = cleanSvg(text);
      if (!svg) return json({ ok: false, error: msg.stop_reason === 'max_tokens' ? 'Claude ran out of room drawing it - try a simpler picture.' : 'Claude did not return a drawing.' }, 502);
      return json({
        ok: true,
        image: `data:image/svg+xml;base64,${bytesToBase64(new TextEncoder().encode(svg))}`,
        format: 'svg',
        width: 1024,
        height: 1536,
        provider: 'claude',
        model: CLAUDE_COLOURING_MODEL,
        credits: { admin },
        usage: msg.usage ? { input: msg.usage.input_tokens, output: msg.usage.output_tokens } : null,
      });
    } catch (err) {
      const status = err instanceof Anthropic.APIError && err.status ? err.status : 502;
      return json({ ok: false, error: err instanceof Error ? err.message : 'Claude request failed.' }, status >= 400 ? status : 502);
    }
  }

  // ---- PAID PRO OPTION: OpenAI gpt-image-2.6-sunburst / gpt-image-1-mini Image Edit API ----
  if (provider === 'openai') {
    const authHeader = request.headers.get('Authorization') || '';
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const licenseKey = String(formIn.get('license_key') || bearerKey || '').trim();
    let pro = await verifyProLicense(request, env, licenseKey);
    const lairFree = String(formIn.get('source') || '') === 'lair';
    if (!pro.allowed && lairFree) pro = { allowed: true, admin: false, plan: 'lair-free', limit: LAIR_FREE_OPENAI_DAILY_CAP, lair: true };

    if (!pro.allowed) {
      if (pro.reason === 'exhausted') {
        return json({
          ok: false,
          paywall: true,
          limit: true,
          credits: { used: pro.used, limit: pro.limit, remaining: 0, plan: pro.plan },
          error: `Monthly Pro AI credit limit reached (${pro.used}/${pro.limit}). Credits reset on the 1st of next month, or use Free AI.`,
        }, 429);
      }
      const msg = pro.reason === 'wrong_tool'
        ? 'Your single-tool licence is for a different tool. Unlock Line Studio, Full Access or Lifetime to use Pro AI (OpenAI).'
        : pro.reason === 'invalid'
          ? 'Licence key not recognised or no longer active. Enter a valid Asset Bench licence key to use Pro AI.'
          : 'Pro AI (OpenAI) is a paid feature. Enter your Asset Bench licence key or unlock access on the Pricing page.';
      return json({ ok: false, paywall: true, reason: pro.reason, error: msg }, 402);
    }

    if (!env.OPENAI_API_KEY) {
      return json({
        ok: false,
        error: 'OpenAI Pro AI is not configured yet. Add your key with: npx wrangler secret put OPENAI_API_KEY',
        needsKey: true,
      }, 503);
    }
    if (!pro.admin) {
      if (pro.lair) {
        if (!(await verifyTurnstileIfConfigured(request, env, formIn.get('cf-turnstile-response')))) {
          return json({ ok: false, error: 'Verification required before running Pro AI in the Robot Lair.' }, 403);
        }
        if (!(await underSiteCap(env, 'lair-openai', LAIR_SITE_OPENAI_DAILY_CAP))) {
          return json({ ok: false, limit: true, siteLimit: true, error: `Today's Robot Lair Pro AI allowance is full (${LAIR_SITE_OPENAI_DAILY_CAP}/day site-wide). Try Free AI or check back tomorrow.` }, 429);
        }
      }
      if (!(await underOpenAiCap(request, env, pro.lair ? LAIR_FREE_OPENAI_DAILY_CAP : OPENAI_DAILY_CAP, pro.lair ? 'lair-openai' : 'openai'))) {
        return json({ ok: false, error: `Daily Pro AI limit reached (${pro.lair ? LAIR_FREE_OPENAI_DAILY_CAP : OPENAI_DAILY_CAP}/day).`, limit: true }, 429);
      }
    }

    const reqModel = String(formIn.get('model') || OPENAI_COLOURING_MODEL);
    const model = reqModel === 'gpt-image-1-mini' ? reqModel : OPENAI_COLOURING_MODEL; // older pages asking for gpt-image-1.5 get Sunburst
    const reqQuality = String(formIn.get('quality') || 'medium').toLowerCase();
    const quality = ['low', 'medium', 'high'].includes(reqQuality) ? reqQuality : 'medium';
    const aspect = width / Math.max(1, height);
    const size = aspect > 1.2 ? '1536x1024' : aspect < 0.82 ? '1024x1536' : '1024x1024';

    const oaForm = new FormData();
    oaForm.append('model', model);
    oaForm.append('image', file, file.name || 'artwork.png');
    oaForm.append('prompt', prompt);
    oaForm.append('size', size);
    oaForm.append('quality', quality);
    oaForm.append('background', 'opaque');
    oaForm.append('output_format', 'png');
    oaForm.append('input_fidelity', 'high');

    try {
      const res = await fetch('https://api.openai.com/v1/images/edits', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
        body: oaForm,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return json({ ok: false, error: data?.error?.message || `OpenAI API returned ${res.status}` }, res.status >= 400 ? res.status : 502);
      }
      const b64 = data?.data?.[0]?.b64_json;
      if (!b64) return json({ ok: false, error: 'OpenAI returned no image data.' }, 502);

      // Deduct 1 monthly Pro credit on success
      let used = pro.used;
      let remaining = pro.remaining;
      if (!pro.admin && pro.creditKey && env.TRIALS) {
        used = pro.used + 1;
        remaining = Math.max(0, pro.limit - used);
        await env.TRIALS.put(pro.creditKey, String(used), { expirationTtl: 40 * 86400 });
      }

      const [ow, oh] = size.split('x').map(Number);
      return json({
        ok: true,
        image: `data:image/png;base64,${b64}`,
        width: ow,
        height: oh,
        model,
        quality,
        style,
        provider: 'openai',
        credits: { used, limit: pro.limit, remaining, plan: pro.plan, admin: pro.admin },
        usage: data?.usage || null,
      });
    } catch (err) {
      return json({ ok: false, error: err instanceof Error ? err.message : 'OpenAI colouring request failed.' }, 502);
    }
  }

  // ---- FREE OPTION: Cloudflare Workers AI FLUX.2 Klein 4B ----
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  const adminFree = await isAdminKey(request, env, formIn);
  if (!adminFree && !(await underColouringCap(request, env))) {
    return json({ ok: false, error: `Daily free AI limit reached (${COLOURING_DAILY_CAP}/day). Try again tomorrow or unlock Pro AI.`, limit: true }, 429);
  }

  const fileBytes = await file.arrayBuffer();
  const fileName = file.name || 'artwork.png';
  const fileType = file.type || 'image/png';

  const runCf = async (promptText) => {
    const aiForm = new FormData();
    aiForm.append('prompt', promptText);
    aiForm.append('input_image_0', new Blob([fileBytes], { type: fileType }), fileName);
    aiForm.append('width', String(width));
    aiForm.append('height', String(height));
    const formResponse = new Response(aiForm);
    const contentType = formResponse.headers.get('content-type') || 'multipart/form-data';
    return env.AI.run(COLOURING_MODEL, {
      multipart: {
        body: formResponse.body,
        contentType,
      },
    });
  };

  try {
    let out;
    // FLUX.2's safety filter (error 3030) sometimes trips on a prompt: retry with gentler ones; if it still says no,
    // it's the picture itself, and the visitor gets a plain message instead of "3030"
    const flagged = (e) => /3030|flagged|safety|nsfw/i.test(String(e?.message || e || ''));
    const tries = [prompt, ...(style === 'xmas' ? [XMAS_GENTLE_PROMPT] : []), SAFE_FALLBACK_PROMPT];
    for (let i = 0; i < tries.length; i++) {
      try {
        out = await runCf(tries[i]);
        break;
      } catch (e) {
        if (!flagged(e)) throw e;
        if (i === tries.length - 1) {
          return json({ ok: false, flagged: true, error: "The free AI's safety filter turned this picture down - please try a different picture." }, 422);
        }
      }
    }

    let b64 = '';
    let mime = 'image/jpeg';

    if (out && typeof out.image === 'string' && out.image.length > 0) {
      b64 = out.image;
      if (b64.startsWith('iVBOR')) mime = 'image/png';
    } else if (out instanceof Uint8Array) {
      b64 = bytesToBase64(out);
      if (out[0] === 0x89 && out[1] === 0x50) mime = 'image/png';
    } else if (out && typeof out.getReader === 'function') {
      const bytes = new Uint8Array(await new Response(out).arrayBuffer());
      b64 = bytesToBase64(bytes);
      if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = 'image/png';
    } else {
      return json({ ok: false, error: 'AI model returned an unexpected format.' }, 502);
    }

    return json({
      ok: true,
      image: `data:${mime};base64,${b64}`,
      width,
      height,
      model: COLOURING_MODEL,
    });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI colouring conversion failed.' }, 502);
  }
}

export function extractJsonObject(text) {
  const s = String(text || '');
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function runFluxTextToImage(env, prompt, width = 768, height = 768) {
  const aiForm = new FormData();
  aiForm.append('prompt', prompt);
  aiForm.append('width', String(width));
  aiForm.append('height', String(height));
  const formResponse = new Response(aiForm);
  const contentType = formResponse.headers.get('content-type') || 'multipart/form-data';
  const out = await env.AI.run(COLOURING_MODEL, {
    multipart: { body: formResponse.body, contentType },
  });
  let b64 = '';
  let mime = 'image/jpeg';
  if (out && typeof out.image === 'string' && out.image.length > 0) {
    b64 = out.image;
    if (b64.startsWith('iVBOR')) mime = 'image/png';
  } else if (out instanceof Uint8Array) {
    b64 = bytesToBase64(out);
    if (out[0] === 0x89 && out[1] === 0x50) mime = 'image/png';
  } else if (out && typeof out.getReader === 'function') {
    const bytes = new Uint8Array(await new Response(out).arrayBuffer());
    b64 = bytesToBase64(bytes);
    if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = 'image/png';
  } else {
    throw new Error('AI model returned an unexpected image format.');
  }
  return `data:${mime};base64,${b64}`;
}

/** 1. Free AI Pipeline Configurator for Asset Pipeline (Llama 3.1 8B) */
export async function pipelineConfig(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Bad JSON' }, 400); }
  const goal = clip(body?.goal, 280).trim();
  if (!goal) return json({ ok: false, error: 'Describe your target platform or goal.' }, 400);
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underCap(request, env))) return json({ ok: false, error: 'Daily free AI limit reached. Try again tomorrow.' }, 429);

  const summary = body?.summary || {};
  const prompt = [
    'You configure a 3D GLB batch optimisation pipeline.',
    `User goal: "${goal}"`,
    `Loaded batch summary: ${JSON.stringify(summary).slice(0, 400)}`,
    'Return ONLY a single JSON object with keys:',
    '- engine: one of "web" | "unity" | "unreal" | "godot" | "mobile" | "ar" | "custom"',
    '- mode: one of "safe" | "balanced" | "aggressive"',
    '- simplify: boolean (enable polygon reduction)',
    '- keepPercent: integer 20..100',
    '- allowDeforming: boolean (false if animated/skinned characters should stay safe)',
    '- textureMaxSize: one of 0 | 512 | 1024 | 2048 | 4096',
    '- generateLods: boolean',
    '- reason: short 1-2 sentence plain-English explanation of why these settings fit the goal.',
  ].join('\n');

  try {
    const out = await env.AI.run(PLAN_MODEL, {
      messages: [
        { role: 'system', content: 'Return strict JSON only. No markdown fences.' },
        { role: 'user', content: prompt },
      ],
      max_tokens: 260,
    });
    const parsed = extractJsonObject(out?.response);
    if (!parsed) return json({ ok: false, error: 'AI returned an unreadable config.' }, 502);
    const engines = new Set(['web', 'unity', 'unreal', 'godot', 'mobile', 'ar', 'custom']);
    const modes = new Set(['safe', 'balanced', 'aggressive']);
    const sizes = new Set([0, 512, 1024, 2048, 4096]);
    const config = {
      engine: engines.has(parsed.engine) ? parsed.engine : 'web',
      mode: modes.has(parsed.mode) ? parsed.mode : 'balanced',
      simplify: Boolean(parsed.simplify),
      keepPercent: Math.max(20, Math.min(100, Math.round(Number(parsed.keepPercent) || 65))),
      allowDeforming: Boolean(parsed.allowDeforming),
      textureMaxSize: sizes.has(Number(parsed.textureMaxSize)) ? Number(parsed.textureMaxSize) : 1024,
      generateLods: Boolean(parsed.generateLods),
      reason: clip(parsed.reason || 'Configured for your target platform.', 240),
    };
    return json({ ok: true, config, model: PLAN_MODEL });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI pipeline configuration failed.' }, 502);
  }
}

/** 2. Free AI Seamless PBR Albedo Generator for Pack PBR (FLUX.2 Klein 4B) */
export async function pbrTexture(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Bad JSON' }, 400); }
  const userPrompt = clip(body?.prompt, 240).trim();
  if (!userPrompt) return json({ ok: false, error: 'Describe a surface material first.' }, 400);
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underColouringCap(request, env))) {
    return json({ ok: false, error: 'Daily free AI image limit reached (20/day). Try again tomorrow.' }, 429);
  }
  const fullPrompt = `Top-down orthographic flat seamless tileable PBR diffuse albedo game texture of ${userPrompt}. Even diffuse studio lighting, zero cast shadows, zero perspective distortion, crisp realistic micro-detail, edge-to-edge full frame material swatch, no borders, no text.`;
  try {
    const image = await runFluxTextToImage(env, fullPrompt, 768, 768);
    return json({ ok: true, image, model: COLOURING_MODEL });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI texture generation failed.' }, 502);
  }
}

/** 3. Free AI Bone Auto-Mapper for Retarget Baker (Llama 3.1 8B) */
export async function boneMap(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Bad JSON' }, 400); }
  const bones = Array.isArray(body?.bones) ? body.bones.slice(0, 140) : [];
  const slots = Array.isArray(body?.slots) ? body.slots.slice(0, 40).map((s) => clip(s, 32)) : [];
  if (!bones.length || !slots.length) return json({ ok: false, error: 'Provide bones and target humanoid slots.' }, 400);
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underCap(request, env))) return json({ ok: false, error: 'Daily free AI limit reached. Try again tomorrow.' }, 429);

  const boneSet = new Set(bones.map((b) => String(b?.name ?? b)));
  const boneLines = bones.map((b) => (typeof b === 'string' ? b : `${b.name}${b.parent ? ` (parent:${b.parent})` : ''}`)).join(', ');
  const prompt = [
    'Map this 3D character skeleton to standard humanoid retarget slots.',
    `Target slots: ${slots.join(', ')}`,
    `Character bones: ${boneLines}`,
    'Return ONLY a JSON object: {"mapping": {"slotId": "exactBoneName"}, "notes": "short summary"}.',
    'Only use exact bone names from Character bones. Omit slots with no clear match.',
  ].join('\n');

  try {
    const out = await env.AI.run(PLAN_MODEL, {
      messages: [
        { role: 'system', content: 'You are a 3D rigging expert. Return strict JSON only, no markdown.' },
        { role: 'user', content: prompt },
      ],
      max_tokens: 500,
    });
    const parsed = extractJsonObject(out?.response);
    const rawMap = parsed?.mapping && typeof parsed.mapping === 'object' ? parsed.mapping : parsed;
    const mapping = {};
    if (rawMap && typeof rawMap === 'object') {
      for (const slot of slots) {
        const picked = rawMap[slot];
        if (typeof picked === 'string' && boneSet.has(picked)) mapping[slot] = picked;
      }
    }
    return json({ ok: true, mapping, matched: Object.keys(mapping).length, notes: clip(parsed?.notes || '', 180), model: PLAN_MODEL });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI bone mapping failed.' }, 502);
  }
}

/** 4. Free AI App / Game Icon Generator for Icon Generator (FLUX.2 Klein 4B) */
export async function iconGenerate(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Bad JSON' }, 400); }
  const userPrompt = clip(body?.prompt, 420).trim();
  if (!userPrompt) return json({ ok: false, error: 'Enter an icon prompt first.' }, 400);
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underColouringCap(request, env))) {
    return json({ ok: false, error: 'Daily free AI image limit reached (20/day). Try again tomorrow.' }, 429);
  }
  const fullPrompt = `${userPrompt}. Centered iconic emblem composition, clean crisp edges, studio lighting, high contrast, no text, no watermarks, square app icon artwork.`;
  try {
    const image = await runFluxTextToImage(env, fullPrompt, 768, 768);
    return json({ ok: true, image, model: COLOURING_MODEL });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI icon generation failed.' }, 502);
  }
}

/** 6. Free AI Colouring Book Front Cover Generator from Model/Character Image (FLUX.2 Klein 4B) */
export async function bookCover(request, env) {
  let formIn;
  try {
    formIn = await request.formData();
  } catch {
    return json({ ok: false, error: 'Expected multipart/form-data with an image file.' }, 400);
  }
  const file = formIn.get('image');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return json({ ok: false, error: 'Missing model/character image.' }, 400);
  }
  if (file.size > 6 * 1024 * 1024) {
    return json({ ok: false, error: 'Image too large (max 6 MB).' }, 413);
  }
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underColouringCap(request, env))) {
    return json({ ok: false, error: 'Daily free AI image limit reached (20/day). Try again tomorrow.' }, 429);
  }

  const userPrompt = clip(formIn.get('prompt'), 320).trim();
  const title = clip(formIn.get('title'), 80).trim();
  const width = snapDim(formIn.get('width'), 768);
  const height = snapDim(formIn.get('height'), 1024);

  const mainPrompt =
    `Vibrant, professional illustrated colouring book front cover artwork featuring this exact character in the center. ` +
    `${userPrompt ? `Scene and style: ${userPrompt}. ` : 'Rich fantasy storybook background with dramatic warm studio lighting. '}` +
    `${title ? `Leave clean open breathing space near the top for the book title "${title}". ` : 'Leave clean space near the top for a book title. '}` +
    `Preserve the exact character proportions, colours, and design. Crisp bold illustration style, rich colour, high contrast, no text, no letters, no watermarks.`;

  const safePrompt =
    'Vibrant illustrated storybook cover artwork featuring this exact character centered in a colourful scenic background, crisp illustration style, leave clean space at top, no text, no watermarks.';

  const fileBytes = await file.arrayBuffer();
  const fileName = file.name || 'model.png';
  const fileType = file.type || 'image/png';

  const runCf = async (promptText) => {
    const aiForm = new FormData();
    aiForm.append('prompt', promptText);
    aiForm.append('input_image_0', new Blob([fileBytes], { type: fileType }), fileName);
    aiForm.append('width', String(width));
    aiForm.append('height', String(height));
    const formResponse = new Response(aiForm);
    const contentType = formResponse.headers.get('content-type') || 'multipart/form-data';
    return env.AI.run(COLOURING_MODEL, {
      multipart: { body: formResponse.body, contentType },
    });
  };

  try {
    let out;
    try {
      out = await runCf(mainPrompt);
    } catch (firstErr) {
      if (/3030|flagged|safety/i.test(String(firstErr?.message || firstErr || ''))) {
        out = await runCf(safePrompt);
      } else {
        throw firstErr;
      }
    }
    let b64 = '';
    let mime = 'image/jpeg';
    if (out && typeof out.image === 'string' && out.image.length > 0) {
      b64 = out.image;
      if (b64.startsWith('iVBOR')) mime = 'image/png';
    } else if (out instanceof Uint8Array) {
      b64 = bytesToBase64(out);
      if (out[0] === 0x89 && out[1] === 0x50) mime = 'image/png';
    } else if (out && typeof out.getReader === 'function') {
      const bytes = new Uint8Array(await new Response(out).arrayBuffer());
      b64 = bytesToBase64(bytes);
      if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = 'image/png';
    } else {
      return json({ ok: false, error: 'AI model returned an unexpected image format.' }, 502);
    }
    return json({ ok: true, image: `data:${mime};base64,${b64}`, width, height, model: COLOURING_MODEL });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI cover generation failed.' }, 502);
  }
}

/** 7. Unbranded Optional AI Promotional Character Artwork for Chibi Isometric Sprite Packs */
export async function chibiPromoArt(request, env) {
  let formIn;
  try {
    formIn = await request.formData();
  } catch {
    return json({ ok: false, error: 'Expected multipart/form-data with an image file.' }, 400);
  }
  const file = formIn.get('image');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return json({ ok: false, error: 'Missing character reference image.' }, 400);
  }
  if (file.size > 6 * 1024 * 1024) {
    return json({ ok: false, error: 'Image too large (max 6 MB).' }, 413);
  }
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underColouringCap(request, env))) {
    return json({ ok: false, error: 'Daily free AI image limit reached.' }, 429);
  }

  const style = clip(formIn.get('style'), 24).trim().toLowerCase() || 'keyart';
  const promptText = style === 'portrait'
    ? 'Vibrant unbranded chibi RPG character promotional portrait artwork featuring this exact character with oversized cute head, chunky proportions, matching outfit and colours, clean colourful fantasy gradient backdrop, crisp cel-shaded game illustration, strictly no text, no letters, no logos, no watermarks, no branding.'
    : 'Vibrant unbranded chibi RPG promotional key art featuring this exact character with oversized cute head, chunky proportions, matching clothing and gear, colourful handheld RPG adventure backdrop, crisp cel-shaded game illustration, strictly no text, no letters, no logos, no watermarks, no branding.';

  const fileBytes = await file.arrayBuffer();
  const fileName = file.name || 'character.png';
  const fileType = file.type || 'image/png';

  try {
    const aiForm = new FormData();
    aiForm.append('prompt', promptText);
    aiForm.append('input_image_0', new Blob([fileBytes], { type: fileType }), fileName);
    aiForm.append('width', '768');
    aiForm.append('height', '768');
    const formResponse = new Response(aiForm);
    const contentType = formResponse.headers.get('content-type') || 'multipart/form-data';
    const out = await env.AI.run(COLOURING_MODEL, {
      multipart: { body: formResponse.body, contentType },
    });
    let b64 = '';
    let mime = 'image/jpeg';
    if (out && typeof out.image === 'string' && out.image.length > 0) {
      b64 = out.image;
      if (b64.startsWith('iVBOR')) mime = 'image/png';
    } else if (out instanceof Uint8Array) {
      b64 = bytesToBase64(out);
      if (out[0] === 0x89 && out[1] === 0x50) mime = 'image/png';
    } else if (out && typeof out.getReader === 'function') {
      const bytes = new Uint8Array(await new Response(out).arrayBuffer());
      b64 = bytesToBase64(bytes);
      if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = 'image/png';
    } else {
      return json({ ok: false, error: 'AI returned an unexpected image format.' }, 502);
    }
    return json({ ok: true, image: `data:${mime};base64,${b64}`, unbranded: true });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'Promo artwork generation failed.' }, 502);
  }
}

/** 5. Free AI Marketing Slide Copy for App Store Screenshot Generator (Llama 3.1 8B) */
export async function screenshotCopy(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Bad JSON' }, 400); }
  const pitch = clip(body?.pitch, 300).trim();
  if (!pitch) return json({ ok: false, error: 'Describe your app in a sentence first.' }, 400);
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  if (!(await underCap(request, env))) return json({ ok: false, error: 'Daily free AI limit reached. Try again tomorrow.' }, 429);

  const count = Math.max(1, Math.min(5, Number(body?.count) || 5));
  const prompt = [
    `Write ${count} high-converting Apple App Store screenshot headlines and subtitles for this app:`,
    `"${pitch}"`,
    'Rules: each headline 3-6 punchy words; each subtitle 6-12 words highlighting a clear benefit.',
    'Return ONLY a JSON object: {"slides":[{"headline":"...","subtitle":"..."}]}',
  ].join('\n');

  try {
    const out = await env.AI.run(PLAN_MODEL, {
      messages: [
        { role: 'system', content: 'You are an App Store ASO copywriter. Return strict JSON only, no markdown.' },
        { role: 'user', content: prompt },
      ],
      max_tokens: 420,
    });
    const parsed = extractJsonObject(out?.response);
    const slides = (Array.isArray(parsed?.slides) ? parsed.slides : [])
      .slice(0, count)
      .map((s) => ({
        headline: clip(s?.headline, 60).trim(),
        subtitle: clip(s?.subtitle, 110).trim(),
      }))
      .filter((s) => s.headline);
    if (!slides.length) return json({ ok: false, error: 'AI returned no slide copy.' }, 502);
    return json({ ok: true, slides, model: PLAN_MODEL });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'AI copy generation failed.' }, 502);
  }
}

/** 6. Multi-view AI 3D Part Segmentation for Variant Forge (POST /api/ai-segment) */
function stripDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  return m ? { mimeType: m[1], data: m[2] } : { mimeType: 'image/png', data: String(dataUrl || '') };
}

function clampBox(b) {
  const clamp = (n, fb) => Math.max(0, Math.min(1000, Math.round(Number.isFinite(Number(n)) ? Number(n) : fb)));
  const ymin = clamp(b?.ymin, 0);
  const xmin = clamp(b?.xmin, 0);
  const ymax = clamp(b?.ymax, 1000);
  const xmax = clamp(b?.xmax, 1000);
  return {
    visible: Boolean(b?.visible),
    ymin: Math.min(ymin, ymax),
    xmin: Math.min(xmin, xmax),
    ymax: Math.max(ymin, ymax),
    xmax: Math.max(xmin, xmax),
  };
}

function normalizeSegmentResult(parsed, fallbackName) {
  const rawParts = Array.isArray(parsed?.parts) ? parsed.parts : [];
  const parts = rawParts
    .slice(0, 10)
    .map((p) => {
      const hex = String(p?.dominantHex || '#888888').trim();
      return {
        name: clip(p?.name || 'Part', 48).trim() || 'Part',
        dominantHex: /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : '#888888',
        priority: Math.max(1, Math.min(10, Math.round(Number(p?.priority) || 5))),
        views: {
          front: clampBox(p?.views?.front),
          right: clampBox(p?.views?.right),
          back: clampBox(p?.views?.back),
          left: clampBox(p?.views?.left),
        },
      };
    })
    .filter((p) => p.name);
  return {
    objectSummary: clip(parsed?.objectSummary || fallbackName || '3D Object', 120).trim(),
    parts,
  };
}

export async function aiSegment(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request body.' }, 400); }

  const views = body?.views;
  const validViews = new Set(['front', 'right', 'back', 'left']);
  if (
    !Array.isArray(views) ||
    views.length !== 4 ||
    !views.every(
      (v) =>
        v &&
        typeof v.view === 'string' &&
        validViews.has(v.view) &&
        typeof v.dataUrl === 'string' &&
        v.dataUrl.length > 32
    )
  ) {
    return json({ error: 'Expected exactly 4 valid orthographic viewport images (front, right, back, left).' }, 400);
  }

  if (!env.GEMINI_API_KEY && !env.OPENAI_API_KEY) {
    return json({ error: 'AI vision segmentation is not configured on this server.' }, 503);
  }
  if (!(await underCap(request, env))) {
    return json({ error: 'Daily AI limit reached. Please try again tomorrow.' }, 429);
  }

  const trimmedTarget = typeof body?.targetQuery === 'string' ? body.targetQuery.trim().slice(0, 120) : '';
  const safeModelName =
    typeof body?.modelName === 'string' && body.modelName.trim()
      ? body.modelName.trim().slice(0, 120)
      : '3D Object';
  const isSinglePart = trimmedTarget.length > 0;

  const promptText = isSinglePart
    ? `You are a precision 3D mesh segmentation vision engine inspecting 4 orthographic renders (FRONT, RIGHT, BACK, LEFT) of a 3D model ("${safeModelName}").
Locate ONLY the specific requested part: "${trimmedTarget}".
Return a JSON object with a single entry in "parts" describing "${trimmedTarget}" with tight, accurate 2D bounding boxes [ymin, xmin, ymax, xmax] (integers 0..1000) in each of the 4 views (front, right, back, left), plus its dominant hex color (e.g. "#C82828") and whether it is visible in each view.
Be tight and accurate around ONLY "${trimmedTarget}" so 3D back-projection isolates it cleanly from adjacent parts (for example, a hat must NOT include the face, beard, or coat).`
    : `You are a precision 3D mesh segmentation vision engine inspecting 4 orthographic renders (FRONT, RIGHT, BACK, LEFT) of a 3D model ("${safeModelName}").
Identify all major distinct visual/semantic parts on this 3D object (between 4 and 8 parts — for example on a character: "Hat", "Face", "Coat", "Belt", "Boots"; on a bed: "Headboard", "Pillows", "Duvet", "Frame"; on a prop: its key visible components).
For EACH part, return:
- "name": short clear part name
- "dominantHex": main colour hex of that part as seen in the renders (e.g. "#C82828")
- "priority": integer 1 to 10 (give smaller/outer/accessory parts higher priority 7-10; give large central body lower priority 2-4 so smaller parts win cleanly at boundaries)
- "views": tight 2D bounding boxes [ymin, xmin, ymax, xmax] (integers 0..1000) for front, right, back, and left views, with "visible": true/false for each view.`;

  const boxJsonSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      visible: { type: 'boolean' },
      ymin: { type: 'integer' },
      xmin: { type: 'integer' },
      ymax: { type: 'integer' },
      xmax: { type: 'integer' },
    },
    required: ['visible', 'ymin', 'xmin', 'ymax', 'xmax'],
  };

  try {
    if (env.GEMINI_API_KEY) {
      const geminiModel = 'gemini-2.5-flash';
      const geminiParts = views.flatMap((v) => {
        const { mimeType, data } = stripDataUrl(v.dataUrl);
        return [
          { text: `VIEW: ${v.view.toUpperCase()} (orthographic, coordinates 0..1000 where 0 is top/left and 1000 is bottom/right)` },
          { inlineData: { mimeType, data } },
        ];
      });
      geminiParts.push({ text: promptText });

      const geminiBox = {
        type: 'OBJECT',
        properties: {
          visible: { type: 'BOOLEAN' },
          ymin: { type: 'INTEGER' },
          xmin: { type: 'INTEGER' },
          ymax: { type: 'INTEGER' },
          xmax: { type: 'INTEGER' },
        },
        required: ['visible', 'ymin', 'xmin', 'ymax', 'xmax'],
      };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: geminiParts }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: 'OBJECT',
                properties: {
                  objectSummary: { type: 'STRING' },
                  parts: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        dominantHex: { type: 'STRING' },
                        priority: { type: 'INTEGER' },
                        views: {
                          type: 'OBJECT',
                          properties: { front: geminiBox, right: geminiBox, back: geminiBox, left: geminiBox },
                          required: ['front', 'right', 'back', 'left'],
                        },
                      },
                      required: ['name', 'dominantHex', 'priority', 'views'],
                    },
                  },
                },
                required: ['objectSummary', 'parts'],
              },
            },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = extractJsonObject(rawText);
        if (parsed && Array.isArray(parsed.parts) && parsed.parts.length > 0) {
          return json({ ...normalizeSegmentResult(parsed, safeModelName), modelUsed: geminiModel });
        }
      }
      // Fall through to OpenAI if available
      if (!env.OPENAI_API_KEY) {
        return json({ error: `Gemini vision request failed (HTTP ${res.status}).` }, 502);
      }
    }

    // OpenAI gpt-4o-mini strict JSON vision
    const openaiModel = 'gpt-4o-mini';
    const content = views.flatMap((v) => [
      {
        type: 'text',
        text: `VIEW: ${v.view.toUpperCase()} (orthographic, coordinates 0..1000 where 0 is top/left and 1000 is bottom/right)`,
      },
      {
        type: 'image_url',
        image_url: { url: v.dataUrl, detail: 'low' },
      },
    ]);
    content.push({ type: 'text', text: promptText });

    const oaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: openaiModel,
        temperature: 0.1,
        max_tokens: 1800,
        messages: [
          {
            role: 'system',
            content: 'You are a precision 3D mesh segmentation vision engine. Return strict JSON matching the schema.',
          },
          { role: 'user', content },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'ai_segment',
            strict: true,
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                objectSummary: { type: 'string' },
                parts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      name: { type: 'string' },
                      dominantHex: { type: 'string' },
                      priority: { type: 'integer' },
                      views: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                          front: boxJsonSchema,
                          right: boxJsonSchema,
                          back: boxJsonSchema,
                          left: boxJsonSchema,
                        },
                        required: ['front', 'right', 'back', 'left'],
                      },
                    },
                    required: ['name', 'dominantHex', 'priority', 'views'],
                  },
                },
              },
              required: ['objectSummary', 'parts'],
            },
          },
        },
      }),
    });

    if (!oaiRes.ok) {
      const errText = await oaiRes.text().catch(() => '');
      return json({ error: `AI vision request failed (HTTP ${oaiRes.status}): ${clip(errText, 160)}` }, 502);
    }

    const oaiData = await oaiRes.json();
    const rawContent = oaiData?.choices?.[0]?.message?.content || '';
    const parsed = extractJsonObject(rawContent);
    if (!parsed || !Array.isArray(parsed.parts) || parsed.parts.length === 0) {
      return json({ error: 'AI did not detect any distinct parts for this model.' }, 502);
    }
    return json({ ...normalizeSegmentResult(parsed, safeModelName), modelUsed: openaiModel });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'AI multi-view segmentation failed.' }, 502);
  }
}

/**
 * Robot Lair colouring pipeline (user, 4 Dec 2026: "add a pipeline to the lair via button: image in - image analysis -
 * prompt for colouring page - generation"). All on the free Workers AI allowance:
 *   1. analyse  - a vision model describes the character in the picture (what it is, hair, face, outfit, colours)
 *   2. prompt   - a small text model writes the colouring page prompt: the Christmas brief with that character in it
 *                 (the lair), or a redraw of the picture in one of ColouringStudio's styles (user, 5 Dec 2026: "put the
 *                 ai pipeline from robot lair colouring page into colouring studio tool, it would use the style aswell")
 *   3. generate - FLUX.2 Klein draws the page from the picture + that prompt (titles are stamped on by the lair)
 * POST /api/ai/colouring-pipeline (multipart: image, style? = xmas|clean|kids|detailed|manga, width?, height?)
 *   -> NDJSON, one line per step as it finishes:
 *   {step:'analyse', text} {step:'prompt', text} {step:'generate', image, width, height} | {step, error}
 */
const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const PIPE_W = 688, PIPE_H = 1024;
// colour words in the description made FLUX paint the page (a blue cape, a pink bow): out they go, and every prompt
// ends with the ink-only rule
const COLOUR_WORDS = /\b(red|blue|green|yellow|orange|purple|violet|pink|brown|black|white|grey|gray|silver|golden|gold|teal|cyan|turquoise|beige|tan|cream|navy|maroon|crimson|bronze|brass|copper|colou?rful|colou?red|bright|dark|light|glowing|shiny)\b\s*/gi;
// say "line-art" for "black-and-white" before the colour words go, or it's left as "-and-"
// ("a golden, rounded pad" would also be left as "a , rounded pad")
const inkOnly = (t) => t.replace(/\bblack[- ]and[- ]white\b/gi, 'line-art').replace(COLOUR_WORDS, '')
  .replace(/[ \t]+([,.;])/g, '$1').replace(/\b(an?|the),\s*/gi, '$1 ');
const INK_ONLY = ' Pure black ink line art on pure white only: zero colour anywhere, every area left white to colour in, no grey, no shading, no tints.';
const ANALYSE_ASK =
  'Describe the main character in this picture for an illustrator who must redraw it recognisably. In 2-4 short ' +
  'sentences: what it is (person, robot, animal, creature...), body shape, head/face/hair, outfit or armour, ' +
  'held items, and 3-5 distinctive features. Shapes only: do not mention any colours. No opinions.';
const PROMPT_SYSTEM =
  'You write prompts for an AI that draws black-and-white children\'s colouring book pages. Given a character ' +
  'description, write ONE prompt of 90-140 words: the character (keep its distinctive features, described concretely) ' +
  'leaping joyfully toward the viewer, arms flung out, bursting through the open "25" door of a giant tilted Christmas ' +
  'advent calendar with numbered doors 21-24 and a big ribbon bow on top; wrapped gift boxes with bows, stripes and ' +
  'polka dots, ribbons, snowflakes, stars and comic starburst lines around it; boots in wavy snowdrifts. Style: thick ' +
  'clean closed black outlines on pure white, no shading, no grey, no gradients, no hatching, portrait 2:3. Leave the ' +
  'top 20% and bottom 12% of the page empty white, no words or letters. Never use any colour words. Reply with the prompt only.';

// how each ColouringStudio style should look, for the prompt writer
const STYLE_LOOKS = {
  clean: 'confident smooth vector-style outlines of even weight, crisp corners, a clean commercial colouring book look',
  kids: 'extra-thick chunky friendly marker outlines, tiny details simplified into big easy closed shapes for young children',
  detailed: 'fine-to-medium intricate technical-pen lines keeping every seam, trim, emblem and fold, for adult colouring books',
  manga: 'dynamic comic and manga ink: bold outer contours, tapered line weights, sharp clean edges',
};
const styleSystem = (look) =>
  'You write prompts for an AI that redraws a reference picture as a black-and-white colouring book page. Given a ' +
  'description, write ONE prompt of 90-140 words: redraw the entire reference picture — subject, foreground elements, ' +
  'and any background scenery — in the same positions and proportions, keeping every distinctive feature concretely as ' +
  `crisp pure black outlines on pure white. Line style: ${look}. Closed fillable white shapes, no shading, no grey, no ` +
  'gradients, no hatching, no solid black fills, no words or letters. Never use any colour words. Reply with the prompt only.';

/*
 * The lair's paid pipeline (user, 5 Dec 2026: "Astra plans each page. It looks at the customer's photo and writes the
 * prompt for it, in place of the current Llama steps. GPT Image draws it as clean black line art in the chosen style.
 * Free AI as backup. If OpenAI fails or runs out of credit, the current free Workers AI pipeline makes the page."):
 *   analyse + prompt - GPT-6 Astra (Responses API) looks at the picture and returns the description and the prompt
 *   generate         - GPT Image 2.6 Sunburst redraws the picture from that prompt (images/edits)
 * Paid from the site's OpenAI balance (Worker secret OPENAI_API_KEY); capped per visitor and for the whole site each
 * day. Models: Worker vars OPENAI_PLAN_MODEL / OPENAI_IMAGE_MODEL if set; else Astra (the newest the key can see) and Sunburst.
 */
const ASTRA_VISITOR_DAILY_CAP = LAIR_FREE_OPENAI_DAILY_CAP;
const ASTRA_SITE_DAILY_CAP = 20; // a hard ceiling on the day's OpenAI spend, whatever happens (user, 5 Dec 2026: "cap at 20")
const ASTRA_ASK =
  'You plan a children\'s Christmas colouring book page for the character in this picture. Reply with JSON only.\n' +
  '"description": 2-4 short sentences for an illustrator who must redraw the character recognisably: what it is, ' +
  'body shape, head/face/hair, outfit, held items, 3-5 distinctive features. Shapes only, no colours.\n' +
  '"prompt": the image-generation prompt (120-220 words) that redraws THIS character, its distinctive features named ' +
  'concretely, in the brief below. Never use colour words.\n\nThe brief:\n';
// 🎨 The Robot Lair's 8-Colour Action Scene + Colouring Pack (6 Dec 2026, user: "ASSETBENCH — 8 COLOUR ACTION SCENE GENERATOR"
// + "use this prompt in the robot lair on the shop page. change product to a zip with the colour copy and the copy we then
// only run through our colouring page tool"): Astra studies the uploaded subject and writes an intelligent 8-colour graphic-novel
// action scene prompt; GPT Image draws the colour master; the lair quantises it to EXACTLY 8 distinct RGB colours, runs it ONLY
// through ColouringStudio for the colouring page copy, and bundles both into a downloadable ZIP.
const COLOUR8_BRIEF = `Transform the uploaded image into an EXPLOSIVE, high-energy graphic novel / comic cover / gaming ACTION SCENE using EXACTLY FIVE DISTINCT COLOURS.

CRITICAL ACTION TRANSFORMATION (DO NOT keep the original static pose or plain/white background):
- Intelligently identify the main subject and keep its recognisable likeness, face, proportions, outfit and key features, BUT COMPLETELY RE-POSE it into a dramatic, mid-motion heroic action pose (leaping toward the viewer, sprinting, lunging, charging into battle, drifting at speed, soaring mid-air, arms/limbs in bold foreshortened movement).
- COMPLETELY REPLACE the background with a rich, cinematic action environment tailored to the subject:
  - A person becomes a heroic action protagonist leaping through sparks, crashing debris, rooftops, storm skies or cinematic adventure ruins.
  - An animal or dog becomes a daring adventure hero bounding across rocky cliffs, rushing rapids, forest trails or dramatic storm-lit terrain.
  - A car or vehicle becomes the centre of an explosive high-speed racing chase with flying gravel, drift smoke plumes, banked track barriers and dramatic sky.
  - A robot becomes a futuristic combat warrior blasting through a sci-fi battlefield with energy arcs, armoured structures, clouds and flying fragments.
  - A fantasy creature becomes the star of an epic battle amid mountains, lightning, castle battlements and magical energy bursts.
  - An ordinary object or product becomes the dramatic centrepiece of a thrilling stylised adventure scene bursting with environmental action and movement.
- Use a dynamic low-angle tilted cinematic camera, dramatic rim lighting, foreground/midground/background depth, flying particles/debris/clouds/splashes and strong directional movement.

Art direction & colour rules:
- Bold graphic novel / screen-print action poster illustration — dramatic and detailed, NOT photorealistic.
- Select an intelligent 5-colour palette tailored to the subject and action scene covering: (1) dark outline / deep shadow, (2) main subject colour, (3) secondary subject colour, (4) environmental colour, (5) bright highlight / accent colour.
- Sharp crisp contours, strong silhouettes, controlled shadows, zero gradients, zero soft blending, zero muddy or washed-out colours.
- Keep region sizes sensible for clean colouring: NO large solid block colours (1 cm² maximum per contiguous colour area — never leave an empty solid-colour sky or big solid black shadow pit; fill skies with stylized clouds, smoke plumes, rays, lightning or distant skyline and give shadows crisp lit facets) and NO microscopic clutter/tiny spaces under 1/5 cm² (0.2 cm² minimum).
- NO text, NO words, NO captions, NO watermarks, NO added logos.
- Full-bleed vertical portrait 2:3 action poster with zero white margins.`;
const COLOUR8_ASK =
  'You are a top comic-book and video-game action cover art director turning the uploaded subject into an explosive 5-colour ACTION SCENE. Reply with JSON only.\n' +
  '"description": 2-4 concise sentences identifying the exact main subject (person, animal, vehicle, robot, creature, character or object), its recognisable features, key colours and the thrilling action scenario you are putting it into.\n' +
  '"prompt": a vivid 150-240 word image-generation prompt that preserves THIS exact subject\'s likeness while COMPLETELY RE-POSING it out of any static pose into a dynamic mid-motion action pose and REPLACING the background with a full, dramatic cinematic action environment (low-angle camera, motion, flying debris/sparks/clouds/scenery). Name the exact 5 flat solid palette colours (dark outline / deep shadow, main subject, secondary subject, environment, bright highlight / accent). Keep colour shapes clean and well-sized: NO large block colours (1 cm² max) and NO tiny spaces under 1/5 cm² (0.2 cm² min). No text, no watermarks, no gradients.\n\nThe brief:\n';
const COLOUR8_SUFFIX = ' Dramatic mid-motion graphic novel ACTION SCENE, dynamic re-posed subject bursting forward in an explosive cinematic environment (NOT a static portrait or plain background), bold screen-print illustration, exactly 5 distinct flat solid colours, crisp sharp contours, sensible clean colour regions (1 cm² max, no tiny spaces under 1/5 cm²), no gradients, no photorealism, no text, no watermarks.';
async function openAiModels(env) {
  const key = 'oa:models:v1';
  const cached = env.TRIALS && (await env.TRIALS.get(key, 'json'));
  if (cached) return cached;
  const res = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` } });
  if (!res.ok) throw Object.assign(new Error(`OpenAI models ${res.status}`), { status: res.status });
  const ids = ((await res.json())?.data || []).map((m) => String(m.id));
  if (env.TRIALS) await env.TRIALS.put(key, JSON.stringify(ids), { expirationTtl: 6 * 3600 });
  return ids;
}
const versionOf = (id) => Number((/(\d+(?:\.\d+)?)/.exec(id) || [])[1]) || 0;
async function astraModels(env) {
  const ids = await openAiModels(env);
  const newest = (list) => list.sort((a, b) => versionOf(b) - versionOf(a) || a.length - b.length)[0];
  // the newest Astra (gpt-6.2-astra on 5 Dec 2026), not the healthcare editions or dated snapshots
  const plan = env.OPENAI_PLAN_MODEL || newest(ids.filter((i) => /^gpt-[\d.]+-astra$/.test(i)));
  const image = env.OPENAI_IMAGE_MODEL || OPENAI_COLOURING_MODEL;
  return { plan, image };
}
export async function underSiteCap(env, kind, cap) {
  if (!env.TRIALS) return true;
  const key = `ai:cp:${kind}:${new Date().toISOString().slice(0, 10)}:site`;
  const n = Number(await env.TRIALS.get(key)) || 0;
  if (n >= cap) return false;
  await env.TRIALS.put(key, String(n + 1), { expirationTtl: 2 * 86400 });
  return true;
}
async function astraPlan(env, model, bytes, type, ask = COLOUR8_ASK + COLOUR8_BRIEF) {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_output_tokens: 4000,
      input: [{ role: 'user', content: [
        { type: 'input_text', text: ask },
        { type: 'input_image', image_url: `data:${type};base64,${bytesToBase64(bytes)}` },
      ] }],
      text: { format: { type: 'json_schema', name: 'colouring_plan', strict: true, schema: {
        type: 'object', additionalProperties: false, required: ['description', 'prompt'],
        properties: { description: { type: 'string' }, prompt: { type: 'string' } },
      } } },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || `OpenAI ${res.status}`), { status: res.status });
  const text = data.output_text || (data.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
  const plan = JSON.parse(text);
  if (!plan?.prompt || plan.prompt.length < 60) throw new Error('Astra returned no prompt');
  return { description: String(plan.description || '').slice(0, 900), prompt: String(plan.prompt).slice(0, 3000) };
}
async function gptImageDraw(env, model, bytes, type, prompt) {
  const send = async (fidelity) => {
    const f = new FormData();
    f.append('model', model);
    f.append('image', new Blob([bytes], { type }), type === 'image/png' ? 'artwork.png' : 'artwork.jpg');
    f.append('prompt', prompt);
    f.append('size', '1024x1536');
    f.append('quality', 'medium');
    f.append('background', 'opaque');
    f.append('output_format', 'png');
    if (fidelity) f.append('input_fidelity', 'high');
    const res = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: f });
    return { res, data: await res.json().catch(() => ({})) };
  };
  let { res, data } = await send(true);
  // newer models may not take input_fidelity: once more without it
  if (res.status === 400 && /fidelity/i.test(data?.error?.message || '')) ({ res, data } = await send(false));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || `OpenAI ${res.status}`), { status: res.status });
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new Error('GPT Image returned no picture');
  return b64;
}

export async function colouringPipeline(request, env) {
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: 'Expected multipart/form-data with an image.' }, 400); }
  const file = form.get('image');
  if (!file || typeof file.arrayBuffer !== 'function') return json({ ok: false, error: 'Missing image file.' }, 400);
  if (file.size > 6 * 1024 * 1024) return json({ ok: false, error: 'Image too large (max 6 MB).' }, 413);
  if (!env.AI) return json({ ok: false, error: 'Workers AI is not enabled on this deployment.' }, 503);
  const adminPipe = await isAdminKey(request, env, form);
  if (!adminPipe && !(await underColouringCap(request, env))) return json({ ok: false, limit: true, error: `Daily free AI limit reached (${COLOURING_DAILY_CAP}/day). Try again tomorrow.` }, 429);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = file.type || 'image/jpeg';
  const hasStudioStyle = Boolean(STYLE_LOOKS[form.get('style')]);
  const style = hasStudioStyle ? String(form.get('style')) : 'action8';
  const side = (v, d) => { const n = Number(v); return n ? Math.max(512, Math.min(1024, Math.round(n / 16) * 16)) : d; };
  const outW = side(form.get('width'), PIPE_W), outH = side(form.get('height'), PIPE_H);
  const system = hasStudioStyle ? styleSystem(STYLE_LOOKS[style]) : PROMPT_SYSTEM;
  const template = STYLE_PROMPTS[style] || COLOUR8_BRIEF;
  // the lair asks for engine=astra (no studio style, or look=colour8): always 8-Colour Action Scene, never Christmas
  const wantColour8 = !hasStudioStyle || form.get('look') === 'colour8';
  const wantAstra = !hasStudioStyle && form.get('engine') === 'astra' && Boolean(env.OPENAI_API_KEY);
  const colour8 = wantAstra && wantColour8;
  const astraOk = wantAstra && (adminPipe || ((await underOpenAiCap(request, env, ASTRA_VISITOR_DAILY_CAP, 'astra')) && (await underSiteCap(env, 'astra', ASTRA_SITE_DAILY_CAP))));

  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  const enc = new TextEncoder();
  const send = (o) => w.write(enc.encode(`${JSON.stringify(o)}\n`));
  const textOf = (out) => String(out?.response ?? out?.result?.response ?? out?.description ?? '').trim();

  (async () => {
    // 0. the paid pipeline first (Astra plans, GPT Image draws); anything that goes wrong drops to the free one below
    let astraPrompt = '';
    if (astraOk) {
      try {
        const models = await astraModels(env);
        if (!models.plan) throw new Error('no Astra model on this key');
        const plan = await astraPlan(env, models.plan, bytes, type, colour8 ? COLOUR8_ASK + COLOUR8_BRIEF : undefined);
        await send({ step: 'analyse', text: (colour8 ? plan.description : inkOnly(plan.description)).replace(/\s+/g, ' ').trim(), engine: models.plan });
        astraPrompt = plan.prompt.replace(/\s+/g, ' ').trim() + (colour8 ? COLOUR8_SUFFIX : INK_ONLY);
        await send({ step: 'prompt', text: astraPrompt, engine: models.plan });
        const b64 = await gptImageDraw(env, models.image, bytes, type, astraPrompt);
        await send({ step: 'generate', image: `data:image/png;base64,${b64}`, width: 1024, height: 1536, style, engine: models.image, provider: 'openai', ...(colour8 ? { look: 'colour8' } : {}) });
        return;
      } catch (e) {
        console.warn('colouring-pipeline astra -> free AI:', String(e?.message || e).slice(0, 300));
        if (astraPrompt) await send({ step: 'fallback', text: 'OpenAI could not draw it - the free AI is drawing it instead' });
      }
    } else if (wantAstra) {
      await send({ step: 'fallback', text: 'Daily OpenAI limit reached - the free AI is making it' });
    }
    // planned by Astra already: only the drawing falls back (keep the 8-colour action prompt when look=colour8!)
    if (astraPrompt) return freeDraw(astraPrompt, wantColour8);

    // 1. analyse
    let description = '';
    let visionErr = '';
    try {
      const ask = { prompt: wantColour8 ? 'Describe the main subject in this picture in 2-3 sentences: what it is (person, animal, vehicle, robot, creature or object), its recognisable features, pose and main colours.' : ANALYSE_ASK, image: [...bytes], max_tokens: 220 };
      let out;
      try { out = await env.AI.run(VISION_MODEL, ask); } catch (e) {
        // Meta's model wants its licence accepted once per account
        if (!/agree/i.test(String(e?.message || e))) throw e;
        await env.AI.run(VISION_MODEL, { prompt: 'agree' }).catch(() => {});
        out = await env.AI.run(VISION_MODEL, ask);
      }
      const rawDesc = textOf(out).replace(/\*/g, '');
      description = (wantColour8 ? rawDesc : inkOnly(rawDesc)).replace(/\s+/g, ' ').trim().slice(0, 700);
    } catch (e) { visionErr = String(e?.message || e).slice(0, 300); }
    const seen = Boolean(description); // only a real description goes to the prompt writer (it invents otherwise)
    if (!description) description = 'the subject from the reference picture, with its recognisable silhouette, details and characteristics';
    if (visionErr) console.warn('colouring-pipeline vision:', visionErr);
    await send({ step: 'analyse', text: description });

    // 2. prompt
    let prompt = '';
    if (wantColour8) {
      if (seen) try {
        const out = await env.AI.run(PLAN_MODEL, {
          messages: [
            { role: 'system', content: 'Write ONE vivid 130-190 word image-generation prompt transforming the uploaded subject into an EXPLOSIVE 5-colour graphic-novel ACTION SCENE. Keep the subject recognisable, BUT COMPLETELY RE-POSE it into a dynamic mid-motion action pose (leaping, charging, racing, soaring) and REPLACE the background with a full dramatic cinematic action environment (low-angle camera, motion, flying sparks/debris/clouds/scenery). Name 5 flat solid colours (dark outline / deep shadow, main subject, secondary subject, environment, bright highlight / accent). Keep colour shapes clean and well-sized (no large block colours over 1 cm², no tiny spaces under 1/5 cm²). Sharp contours, NO gradients, NO photorealism, NO text, NO watermarks. Reply with the prompt only.' },
            { role: 'user', content: `Subject: ${description}` },
          ],
          max_tokens: 320,
        });
        prompt = textOf(out).replace(/^["'\s]+|["'\s]+$/g, '').slice(0, 1400);
      } catch { /* fallback below */ }
      if (prompt.length < 60) prompt = `${COLOUR8_BRIEF}\nMain subject: ${description}`;
      prompt = prompt.replace(/[ \t]+/g, ' ').trim() + COLOUR8_SUFFIX;
      await send({ step: 'prompt', text: prompt });
      return freeDraw(prompt, true);
    }
    if (seen) try {
      const out = await env.AI.run(PLAN_MODEL, {
        messages: [{ role: 'system', content: system }, { role: 'user', content: `Character: ${description}` }],
        max_tokens: 320,
      });
      prompt = textOf(out).replace(/^["'\s]+|["'\s]+$/g, '').slice(0, 1400);
    } catch { /* template below */ }
    if (prompt.length < 60) prompt = `${template}\nThe character: ${description}`;
    prompt = inkOnly(prompt).replace(/[ \t]+/g, ' ').trim() + INK_ONLY;
    await send({ step: 'prompt', text: prompt });

    return freeDraw(prompt, false);
  })().catch((e) => send({ step: 'error', error: String(e?.message || e) })).finally(() => w.close());

  // 3. generate (same FLUX.2 call as the colouring page; gentler prompts if the safety filter trips)
  async function freeDraw(prompt, isColour8 = false) {
    const run = async (p) => {
      const f = new FormData();
      f.append('prompt', p);
      f.append('input_image_0', new Blob([bytes], { type }), file.name || 'artwork.jpg');
      f.append('width', String(outW));
      f.append('height', String(outH));
      const r = new Response(f);
      return env.AI.run(COLOURING_MODEL, { multipart: { body: r.body, contentType: r.headers.get('content-type') || 'multipart/form-data' } });
    };
    const flagged = (e) => /3030|flagged|safety|nsfw/i.test(String(e?.message || e || ''));
    let out = null;
    let failed = false;
    const fallbacks = isColour8
      ? [prompt, `Explosive 5-colour graphic novel screen-print ACTION SCENE re-posing the uploaded subject into a heroic mid-motion leap with a full dramatic adventure environment, flying energy and dynamic low-angle composition, crisp contours, clean colour shapes (1 cm² max, no tiny spaces under 1/5 cm²), no gradients, no text, no watermarks.`]
      : [prompt, template, SAFE_FALLBACK_PROMPT];
    for (const p of fallbacks) {
      try { out = await run(p); break; } catch (e) {
        if (!flagged(e)) { failed = true; await send({ step: 'generate', error: 'The free AI could not draw it - please try again.' }); break; }
      }
    }
    if (out) {
      let b64 = '', mime = 'image/jpeg';
      if (typeof out.image === 'string') { b64 = out.image; if (b64.startsWith('iVBOR')) mime = 'image/png'; }
      else if (out instanceof Uint8Array) { b64 = bytesToBase64(out); if (out[0] === 0x89) mime = 'image/png'; }
      else if (typeof out?.getReader === 'function') { const u = new Uint8Array(await new Response(out).arrayBuffer()); b64 = bytesToBase64(u); if (u[0] === 0x89) mime = 'image/png'; }
      await send(b64 ? { step: 'generate', image: `data:${mime};base64,${b64}`, width: outW, height: outH, style, ...(isColour8 ? { look: 'colour8' } : {}) } : { step: 'generate', error: 'The free AI returned no picture.' });
    } else if (!failed) {
      await send({ step: 'generate', error: "The free AI's safety filter turned this picture down - please try a different picture." });
    }
  }

  return new Response(readable, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', ...CORS_HEADERS } });
}
