/**
 * AI name & real-world size for models dropped into the Asset Arranger (GLB Builder).
 * (23 Dec 2026, user picked "4": auto-scale and name on import.)
 *
 * POST /api/ai/asset-identify
 *   { items: [{ id, image: 'data:image/webp;base64,…' (the library thumbnail), size: [x, y, z] metres, filename }] }
 *   -> { ok, items: [{ id, name, category, humanoid, heightM, confidence }] }
 *
 * One look at each thumbnail: what is it, and how tall is that kind of thing in real life. The Arranger scales the
 * model when its height is far off (a 40 m chair, a 2 cm house). Free: counted against the visitor's daily AI
 * allowance (underCap) and a site-wide daily ceiling, and answers are cached by picture + size so the same model is
 * never asked about twice. OpenAI gpt-4o-mini with strict JSON (as the AI segment tool), else Claude.
 */
import Anthropic from '@anthropic-ai/sdk';
import { underCap, underSiteCap } from './ai.js';

const SITE_DAILY_CAP = 3000; // identify calls per day across the site
const MAX_ITEMS = 8;
const OPENAI_MODEL = 'gpt-4o-mini';
const CLAUDE_MODEL = 'claude-haiku-5-5';
const CATEGORIES = ['character', 'creature', 'vehicle', 'building', 'furniture', 'prop', 'plant', 'terrain', 'weapon', 'food', 'other'];

const HEADERS = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const sha = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

const PROMPT = `You name 3D models for a scene builder and say how big they are in real life.
For each numbered picture (a 3D model's thumbnail; its file name and current size are given) return:
- name: a short, plain name, 1-3 words, Title Case ("Office Chair", "Oak Tree", "Robot"). Use the file name only if the picture is unclear.
- category: one of ${CATEGORIES.join(', ')}.
- humanoid: true only for a person or humanoid figure (two arms, two legs) that could be rigged with a human skeleton.
- heightM: the typical real-world HEIGHT in metres of that kind of object, standing as shown (adult human 1.75, office chair 1.0, car 1.5, oak tree 12, house 7, sword 1.0, coffee mug 0.1). For a game asset of a building or vehicle use a realistic real-world size. For ground tiles, terrain or floors, give 0.
- confidence: 0-1, how sure you are what it is.
Base the height on what the object IS, not on its current size.`;

function itemSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'name', 'category', 'humanoid', 'heightM', 'confidence'],
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      category: { type: 'string', enum: CATEGORIES },
      humanoid: { type: 'boolean' },
      heightM: { type: 'number' },
      confidence: { type: 'number' },
    },
  };
}

function clean(item, wanted) {
  if (!item || !wanted.has(String(item.id))) return null;
  const name = String(item.name || '').replace(/[^\p{L}\p{N} '&-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const heightM = Number(item.heightM);
  return {
    id: String(item.id),
    name: name || null,
    category: CATEGORIES.includes(item.category) ? item.category : 'other',
    humanoid: item.humanoid === true,
    heightM: Number.isFinite(heightM) && heightM > 0 && heightM < 1000 ? Math.round(heightM * 1000) / 1000 : 0,
    confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0)),
  };
}

async function askOpenAI(env, items) {
  const content = [{ type: 'text', text: PROMPT }];
  items.forEach((it, i) => {
    content.push({ type: 'text', text: `Picture ${i + 1}: id "${it.id}", file "${it.filename}", current size ${it.size.map((n) => n.toFixed(2)).join(' x ')} m (x, y=height, z)` });
    content.push({ type: 'image_url', image_url: { url: it.image, detail: 'low' } });
  });
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.1,
      max_tokens: 900,
      messages: [{ role: 'user', content }],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'asset_identify',
          strict: true,
          schema: { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: itemSchema() } } },
        },
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI ${res.status}`);
  return JSON.parse(data.choices?.[0]?.message?.content || '{}').items || [];
}

async function askClaude(env, items) {
  const content = [];
  items.forEach((it, i) => {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(it.image);
    if (!m) return;
    content.push({ type: 'text', text: `Picture ${i + 1}: id "${it.id}", file "${it.filename}", current size ${it.size.map((n) => n.toFixed(2)).join(' x ')} m (x, y=height, z)` });
    content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  });
  content.push({ type: 'text', text: `${PROMPT}\nReturn ONLY JSON: {"items":[{"id","name","category","humanoid","heightM","confidence"}]}` });
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({ model: CLAUDE_MODEL, max_tokens: 900, messages: [{ role: 'user', content }] });
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const m = text.match(/\{[\s\S]*\}/);
  return m ? JSON.parse(m[0]).items || [] : [];
}

/** POST /api/ai/asset-identify */
export async function assetIdentify(request, env) {
  if (!env.OPENAI_API_KEY && !env.ANTHROPIC_API_KEY) return json({ ok: false, error: 'not_configured' }, 503);
  const body = await request.json().catch(() => null);
  const items = (Array.isArray(body?.items) ? body.items : [])
    .slice(0, MAX_ITEMS)
    .map((it) => ({
      id: String(it?.id ?? '').slice(0, 24),
      image: String(it?.image || ''),
      filename: String(it?.filename || '').replace(/[^\w .()-]/g, '').slice(0, 80),
      size: (Array.isArray(it?.size) ? it.size : []).slice(0, 3).map((n) => Math.max(0, Number(n) || 0)),
    }))
    .filter((it) => it.id && it.size.length === 3 && /^data:image\/(png|jpeg|webp);base64,/.test(it.image) && it.image.length < 400000);
  if (!items.length) return json({ ok: false, error: 'no_items' }, 400);

  // answers cached by picture + size: the same model is only ever asked about once
  const keys = await Promise.all(items.map((it) => sha(`${it.image}|${it.size.map((n) => n.toFixed(3)).join(',')}`)));
  const out = [];
  const ask = [];
  for (let i = 0; i < items.length; i++) {
    const hit = env.TRIALS ? await env.TRIALS.get(`ai:assetid:v1:${keys[i]}`, 'json') : null;
    if (hit) out.push({ ...hit, id: items[i].id, cached: true });
    else ask.push(i);
  }
  if (ask.length) {
    if (!(await underCap(request, env))) return json({ ok: true, items: out, limited: true });
    if (!(await underSiteCap(env, 'asset-identify', SITE_DAILY_CAP))) return json({ ok: true, items: out, limited: true });
    const batch = ask.map((i) => items[i]);
    const wanted = new Set(batch.map((it) => it.id));
    let answers;
    try {
      answers = env.OPENAI_API_KEY ? await askOpenAI(env, batch) : await askClaude(env, batch);
    } catch (e) {
      if (!out.length) return json({ ok: false, error: 'ai_failed', message: String(e.message || e).slice(0, 200) }, 502);
      answers = [];
    }
    for (const raw of answers) {
      const item = clean(raw, wanted);
      if (!item) continue;
      out.push(item);
      const i = ask.find((k) => items[k].id === item.id);
      const { id, ...keep } = item;
      if (env.TRIALS && i != null) await env.TRIALS.put(`ai:assetid:v1:${keys[i]}`, JSON.stringify(keep), { expirationTtl: 30 * 86400 });
    }
  }
  return json({ ok: true, items: out });
}
