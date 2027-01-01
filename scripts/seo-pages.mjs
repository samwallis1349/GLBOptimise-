/**
 * Build-time SEO pages. The site is a single-page app, so without this every
 * URL is served the homepage's index.html — same title, same description and
 * a canonical pointing at "/", which tells search engines each tool page is
 * a duplicate of the homepage.
 *
 * After `vite build`, this writes dist/<route>.html for every tool and page
 * (Cloudflare serves /line-studio from line-studio.html) with its own title,
 * description, canonical and social tags, plus a plain-HTML summary inside
 * #app for crawlers and no-JS visitors — App.js clears #app on start, so real
 * visitors never see it. It also writes dist/sitemap.xml from the registry,
 * so new tools are listed automatically, and dist/llms.txt + dist/llms-full.txt
 * (plain-Markdown site guides for AI assistants and answer engines, see
 * https://llmstxt.org) from the same registry and tool guides.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseHTML } from 'linkedom';
import { TOOLS, CATEGORIES, getToolById } from '../src/shared/config/tools.js';
import { SITE_URL, SITE_NAME, STATIC_PAGES, HOME_SEO, pageSeo } from '../src/shared/config/seo.js';
import { GUIDES, getGuideBySlug, guideArticleMarkup } from '../src/shared/config/guides.js';
import { getToolGuide } from '../src/shared/config/toolGuides.js';
import { toolGuideMarkup } from '../src/shared/components/ToolGuide.js';
import { engineNotesMarkup } from '../src/shared/config/game2d.js';
import { TRIPO_GUIDE_PATH, tripoStepsMarkup } from '../src/shared/config/tripo.js';
import { PLANS_LINE } from '../src/shared/config/pricing.js';
import { FACTORY_PACKS } from '../src/shared/config/factory.js';
import { setVaultModels } from '../src/shared/config/seo.js';
import { ASSETS, MERCH, PACKS, CATEGORIES as VAULT_CATEGORIES } from '../src/pages/vault/vaultCatalog.js';
import { SHOP_PRODUCTS } from '../src/shared/config/shopProducts.js';
import { IMAGE_PACKS } from '../src/shared/config/imagePacks.js';
import { FREE_PACKS, LIBRARY, LIBRARY_PATHS, PAID_PACKS, packFiles } from '../src/pages/assets/librarySeo.js';
import PYTHON from '../src/pages/assets/pythonScripts.json' with { type: 'json' };
import { NEWS_CATEGORIES, SEED_NEWS_ARTICLES } from '../src/shared/news/seedNews.js';

// /vault/models/<id> & /shop/<id> 3D product sheets get real metadata (pageSeo reads these).
setVaultModels(ASSETS.filter((a) => a.model || a.kind === 'character-kit'));

const LIVE = new Set(['available', 'beta']);

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function setMeta(html, attr, key, value) {
  const re = new RegExp(`(<meta\\s+${attr}="${key}"\\s+content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`seo-pages: <meta ${attr}="${key}"> not found in index.html`);
  return html.replace(re, `$1${esc(value)}$2`);
}

/**
 * index.html's SoftwareApplication JSON-LD describes the whole site. Left as
 * is, every tool page would tell Google it's "Asset Bench" at "/", so tool
 * pages get their own entry, keeping the site's offer and linking back to it.
 */
const JSON_LD_RE = /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/;

/** The homepage's JSON-LD, replaced wholesale: a site-level WebSite entry with the organisation's logo. */
function setHomeJsonLd(html) {
  const home = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    description: HOME_SEO.description,
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/branding/asset-bench-logo-1024.png` },
    },
  };
  // "<" escaped so a description can never close the script tag.
  const json = JSON.stringify(home, null, 2).replace(/</g, '\\u003c');
  return html.replace(JSON_LD_RE, () => `<script type="application/ld+json">\n${json}\n    </script>`);
}

function setToolJsonLd(html, tool, seo) {
  const match = html.match(JSON_LD_RE);
  if (!match) throw new Error('seo-pages: application/ld+json not found in index.html');
  const site = JSON.parse(match[2]);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: tool.name,
    applicationCategory: site.applicationCategory,
    operatingSystem: site.operatingSystem,
    description: seo.description,
    url: seo.url,
    image: seo.image,
    ...(tool.searchTerm ? { alternateName: tool.searchTerm } : {}),
    ...(tool.keywords?.length ? { keywords: [tool.searchTerm, ...tool.keywords].filter(Boolean).join(', ') } : {}),
    ...(tool.features?.length ? { featureList: tool.features.map((f) => f.label).join(', ') } : {}),
    // The Character Factory is sold per character, outside the free plan
    offers: tool.id === 'character-factory'
      ? Object.values(FACTORY_PACKS).map((p) => ({ '@type': 'Offer', price: (p.pence / 100).toFixed(2), priceCurrency: 'GBP' }))
      : site.offers,
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
  };
  // "<" escaped so a description can never close the script tag.
  const json = JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
  return html.replace(JSON_LD_RE, () => `${match[1]}\n${json}\n    ${match[3]}`);
}

/**
 * FAQPage JSON-LD from a tool's guide FAQs. Google can show these questions
 * and answers directly in search results for the tool's page.
 */
function faqJsonLd(tool) {
  const guide = getToolGuide(tool.id);
  const faqs = guide?.faqs?.filter((f) => f.q && f.a) ?? [];
  if (!faqs.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

/** Where the page sits: Home > Tools > this tool. */
function crumbJsonLd(tool, seo) {
  const items = [['Home', `${SITE_URL}/`], ['Tools', `${SITE_URL}/tools`], [tool.name, seo.url]];
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
}

/** Static page modules that export `render(container)` without CSS side-effect imports. */
const STATIC_RENDERERS = {
  '/about': () => import('../src/pages/about/AboutPage.js'),
  '/privacy': () => import('../src/pages/privacy/PrivacyPage.js'),
  '/terms': () => import('../src/pages/terms/TermsPage.js'),
  '/contact': () => import('../src/pages/contact/ContactPage.js'),
  '/refunds': () => import('../src/pages/refunds/RefundsPage.js'),
  '/pricing': () => import('../src/pages/pricing/PricingPage.js'),
  '/tripo-to-game-ready': () => import('../src/pages/tripo/TripoPage.js'),
  '/tools': () => import('../src/pages/tools/ToolsPage.js'),
};

/** Clean HTML captured from a DOM-rendered page: strip scripts and interactive-only form/button noise. */
function sanitizePrerenderedHtml(rawHtml) {
  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<input[^>]*>/gi, '')
    .replace(/<select[\s\S]*?<\/select>/gi, '')
    .replace(/<button[^>]*>[\s\S]*?<\/button>/gi, '')
    .replace(/\s+data-[a-z0-9-]+="[^"]*"/gi, '')
    .trim();
}

/** Fallback HTML for /tools if ToolsPage throws in the lightweight DOM. */
function renderToolsDirectoryHtml() {
  const sections = CATEGORIES.map((cat) => {
    const list = TOOLS.filter((t) => t.category === cat.id && LIVE.has(t.status));
    if (!list.length) return '';
    return `<section><h2>${esc(cat.label)}</h2><p>${esc(cat.blurb || '')}</p><ul>${list
      .map((t) => `<li><a href="${t.route}">${esc(t.name)}</a> — ${esc(t.description)}</li>`)
      .join('')}</ul></section>`;
  }).join('');
  return `<section><h1>All Asset Bench Tools</h1><p>Every browser-based 3D, texture and 2D game asset tool in one place. Every tool runs locally on your device — your models and textures are never uploaded.</p>${sections}</section>`;
}

/** Rich static HTML for /vault (libraries, categories, isometric maps & featured 3D characters). */
function renderVaultIndexHtml(liveMaps = []) {
  const models = ASSETS.filter((a) => a.model);
  const packList = PACKS.map(
    (p) => `<li><strong>${esc(p.name)}</strong> — ${esc(p.blurb || '')}</li>`,
  ).join('');
  const catList = VAULT_CATEGORIES.map(
    (c) => `<li><strong>${esc(c.name)}</strong>: ${esc(c.blurb || '')} (${(c.subs ?? []).map((s) => esc(s.name)).join(', ')})</li>`,
  ).join('');
  const modelList = models
    .map(
      (m) =>
        `<li><a href="/vault/models/${esc(m.id)}">${esc(m.name)}</a> — ${esc(m.tagline || m.description || '')} (${(m.clips ?? []).length} animation clips: ${(m.clips ?? []).join(', ')})</li>`,
    )
    .join('');
  const mapList = liveMaps
    .map((m) => `<li><a href="/shop/${esc(m.id)}">${esc(m.name)}</a> (£${Number(m.price || 0).toFixed(2)}) — ${esc(m.tagline || m.description || '30° true isometric edgeless game map pack ready to animate')}</li>`)
    .join('');
  return `<section>
    <h1>Asset Bench Shop — 30° Isometric Game Map Packs, 3D Models &amp; Sprite Assets</h1>
    <p>Download strict 30° true isometric edgeless game map packs (ready to animate — dark doorways, lights off for animation), rigged 3D character kits with Mixamo animations for Unity, Unreal Engine 5, Godot 4, Blender and Three.js, free printable colouring pages, and 3D Merch Mockup Generator mockups.</p>
    ${mapList ? `<h2>30° True Isometric Game Map Packs (${liveMaps.length} Packs)</h2><ul>${mapList}</ul>` : ''}
    <h2>3D Rigged &amp; Static Models</h2>
    <ul>${modelList}</ul>
    <h2>Asset Libraries &amp; Free Colouring Pages</h2>
    <ul>${packList}</ul>
    <h2>Categories</h2>
    <ul>${catList}</ul>
    <p>Need matching character sprites for your isometric maps? Try <a href="/model-to-iso-sprites">Model &rarr; Isometric Sprites</a>. Explore <a href="/tools">all browser tools</a> or read our <a href="/guides">3D &amp; game asset guides</a>.</p>
  </section>`;
}

/** Rich static HTML for /vault/models/<id> (real H1 + 250+ word factual breakdown). */
/** 🧊 An un-rigged model's crawlable page text: what it is, its numbers, and how to use it - no rig or clip talk. */
function renderStaticModelHtml(model) {
  const s = model.specs ?? {};
  const tris = Number(s.triangles || 0).toLocaleString('en-GB');
  return `<article>
    <h1>${esc(model.name)}</h1>
    <p>${esc(model.tagline || '')} ${esc(model.name)} is a free, game-ready static 3D model in GLB format from the Asset Bench Vault: ${tris} triangles, ${esc(s.textures || 'PBR textures')}, Meshopt-compressed geometry and no rig or animations, so it drops straight into a scene as a prop.</p>
    <h2>Specifications</h2>
    <ul><li>Triangles: ${tris}</li><li>Textures: ${esc(s.textures || 'PBR')}</li><li>Format: ${esc(s.formats || 'GLB')}</li><li>Rig: none (static model)</li><li>Licence: ${esc(s.licenceTerms || 'Commercial use, royalty-free')}</li></ul>
    <h2>Using it in your engine</h2>
    <p>Import the GLB into Unity (with glTFast), Unreal Engine 5 (glTF importer), Godot 4, Blender or three.js. Need FBX? <a href="/convert-files">3D Model Converter</a> turns the GLB into one in your browser, and <a href="/reduce-polys">Polygon Reducer</a> lowers the triangle count further for mobile.</p>
    ${model.tags?.length ? `<p>Tags: ${model.tags.map(esc).join(', ')}</p>` : ''}
    <p><a href="/vault">Browse the Asset Bench Vault</a></p>
  </article>`;
}

function renderVaultModelHtml(model) {
  if (!(model.clips?.length) && model.sub !== 'rigged') return renderStaticModelHtml(model); // 🧊 un-rigged (21 Nov)
  const clips = model.clips ?? [];
  const specs = model.specs ?? {};
  const features = model.features ?? [];
  const includes = model.includes ?? [];
  const desc = model.description || model.hook || model.tagline || '';
  const hasFbx = /\bFBX\b/i.test(specs.formats || 'GLB, FBX, PNG');
  const importSteps = hasFbx
    ? 'In <strong>Unity</strong>, drag the FBX (or GLB with glTFast) into your Assets folder, set the Rig tab to Humanoid (or Generic), and tick Loop Time on looping locomotion clips such as Idle, Walk and Run. In <strong>Unreal Engine 5</strong>, import the FBX as a Skeletal Mesh with Import Animations enabled and assign the linear Roughness, Metallic and Normal maps in your material instance. In <strong>Godot 4</strong>, drop the GLB straight into your project to import the scene, skeleton and AnimationPlayer clips automatically. In <strong>Three.js</strong> or WebGL, load the GLB via GLTFLoader and drive the embedded clips with THREE.AnimationMixer.'
    : 'Import the GLB into <strong>Unity</strong> with a glTF importer, into <strong>Unreal Engine 5</strong> with a glTF importer, or directly into <strong>Godot 4</strong> and <strong>Blender</strong>. In <strong>Three.js</strong> or WebGL, load the file through GLTFLoader and play its embedded clips with THREE.AnimationMixer.';

  return `<article>
    <h1>${esc(model.name)}</h1>
    <p>${esc(model.tagline || '')}</p>
    <p>${esc(desc)}</p>
    ${model.hook && model.hook !== desc ? `<p>${esc(model.hook)}</p>` : ''}
    <h2>What the ${esc(model.name)} pack contains</h2>
    <ul>
      ${
        includes.length
          ? includes.map((inc) => `<li><strong>${esc(inc.name)}:</strong> ${esc(inc.note)}</li>`).join('')
          : `<li>Rigged and animated <strong>GLB</strong> and <strong>FBX</strong> character models ready for realtime engines</li>
             <li>Embedded PBR textures (Base Colour, Normal, Metallic, Roughness) with clean non-overlapping UVs</li>
             <li>${clips.length} skeletal animation clips (${esc(clips.join(', ') || 'standard humanoid animations')})</li>
             <li>Preview renders and integration notes for major game engines</li>`
      }
    </ul>
    ${features.length ? `<h2>Key highlights</h2><ul>${features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    <h2>Technical specifications &amp; formats</h2>
    <ul>
      <li><strong>Formats:</strong> ${esc(specs.formats || 'GLB (glTF 2.0 binary), FBX, PNG PBR textures')}</li>
      ${specs.triangles ? `<li><strong>Geometry:</strong> ${esc(specs.polygons || `${specs.triangles.toLocaleString('en-GB')} triangles`)}</li>` : ''}
      ${specs.bones ? `<li><strong>Skeleton:</strong> ${esc(specs.rigDetails || `${specs.bones}-bone rigged humanoid skeleton`)}</li>` : ''}
      ${specs.height ? `<li><strong>Scale &amp; orientation:</strong> ${esc(specs.height)}</li>` : ''}
      ${specs.textures ? `<li><strong>Textures:</strong> ${esc(specs.textures)}</li>` : ''}
      <li><strong>Animation clips (${clips.length}):</strong> ${esc(clips.join(', ') || 'Included in GLB/FBX')}</li>
    </ul>
    <h2>How to use ${esc(model.name)} in Unity, Unreal Engine, Godot &amp; Three.js</h2>
    <p>${importSteps}</p>
    <p>Before shipping to mobile or standalone VR, you can inspect the skeleton in <a href="/rig-inspector">3D Rig Checker</a>, preview or trim animation curves in <a href="/animation-inspector">GLB & FBX Animation Viewer</a>, attach custom hand weapons in <a href="/palm-bake">Weapon Attach & Bake</a>, or compress textures for phones in <a href="/compress-textures">GLB Texture Compressor</a>.</p>
    <h2>Licence</h2>
    <p>${esc(specs.licenceTerms || 'Commercial and non-commercial use in unlimited games, apps, films and renders — royalty-free with no attribution required. You may modify the character for your projects, but you may not resell or redistribute the raw asset files on their own.')}</p>
    <p><a href="/vault">Back to Asset Bench Vault</a> · <a href="/tools">Explore 3D optimisation tools</a></p>
  </article>`;
}

/** Static HTML for /free-assets and each /free-assets/<id> page. */
function renderAssetsHtml() {
  return `<section>
    <h1>Assets</h1>
    <p>Free files for your own projects, and sorted packs to buy.</p>
    <h2>Free 3D models</h2>
    <ul>${LIBRARY.map((m) => `<li><a href="/free-assets/${m.id}">${esc(m.name)}</a>: ${esc(m.tagline)} By ${esc(m.source.by)}, CC0.</li>`).join('')}</ul>
    <h2>Free 2D art, effects and sounds</h2>
    <ul>${FREE_PACKS.map((p) => `<li><a href="/free-assets/${p.id}">${esc(p.name)}</a>: ${packFiles(p)}. By ${esc(p.by)}, CC0.</li>`).join('')}</ul>
    <h2>Packs to buy</h2>
    <ul>${PAID_PACKS.map((p) => `<li><a href="/free-assets/${p.id}">${esc(p.name)}</a>: ${esc(p.tagline)} £${p.price}.</li>`).join('')}</ul>
    <h2>Python scripts</h2>
    <p><a href="/free-assets?tab=python">${PYTHON.scripts.length} small open-source scripts</a>, free under their own MIT or GPL-3.0 licences: ${PYTHON.topics.map(([, name]) => esc(name.toLowerCase())).join(', ')}.</p>
  </section>`;
}
function renderFreePackHtml(p) {
  return `<article>
    <h1>${esc(p.name)}</h1>
    <p>Free download: ${packFiles(p, 5)}.</p>
    <ul><li>Made by: ${esc(p.by)}</li><li>Source: <a href="${esc(p.url)}">${esc(p.site)}</a></li><li>Licence: <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>, free for any use</li></ul>
    <p>Asset Bench didn’t make this pack.</p>
    <p><a href="/free-files/${p.id}.zip">Download the ZIP</a> · <a href="/free-assets">More free assets</a></p>
  </article>`;
}
function renderPaidPackHtml(p) {
  return `<article>
    <h1>${esc(p.name)}</h1>
    <p>£${p.price}. ${esc(p.tagline)}</p>
    <p>A ready-to-use collection of CC0 work. Asset Bench didn’t make the originals.</p>
    <ul>${p.items.map((i) => `<li>${esc(i.name)}, by ${esc(i.by)}</li>`).join('')}</ul>
    <p><a href="/buy?pack=${p.id}">Buy for £${p.price}</a> · <a href="/free-assets">Free assets</a></p>
  </article>`;
}
function renderLibraryModelHtml(m) {
  return `<article>
    <h1>${esc(m.name)}</h1>
    <p>${esc(m.tagline)}</p>
    <ul><li>Triangles: ${m.specs.triangles.toLocaleString('en-GB')}</li><li>Textures: ${esc(m.specs.textures)}</li><li>Format: ${esc(m.specs.formats)}</li><li>Size: ${esc(m.specs.size)}</li><li>Made by: ${esc(m.source.by)}</li><li>Source: <a href="${m.source.url}">${esc(m.source.site)}</a></li><li>Licence: <a href="${m.source.licenceUrl}">CC0</a>, free for any use</li></ul>
    <p>Asset Bench didn’t make this model. We converted the original from ${esc(m.source.format ?? 'FBX')} to GLB, with its textures inside the file.</p>
    <p><a href="${m.download}">Download the GLB</a> · <a href="/free-assets">More free assets</a></p>
  </article>`;
}

/** Rich static HTML for /guides index and /guides/<slug> articles. */
function renderGuidesHtml(path) {
  if (path === '/guides') {
    return `<section>
      <h1>3D &amp; Game Asset Guides</h1>
      <p>Practical, factual guides from Asset Bench on shrinking GLB files under 10 MB, optimising rigged characters without breaking animations, choosing between Draco, Meshopt and KTX2 compression, setting polygon budgets for mobile and Quest VR, preparing AI-generated Tripo and Meshy models, and rendering 2:1 isometric sprite sheets.</p>
      <ul>
        ${GUIDES.map(
          (g) =>
            `<li><h2><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a></h2><p>${esc(g.description)}</p><p>${esc(g.summary)}</p></li>`,
        ).join('')}
      </ul>
      <p><a href="/tools">Browse all Asset Bench browser tools</a> · <a href="/pricing">Pricing</a></p>
    </section>`;
  }
  const guide = getGuideBySlug(path.slice('/guides/'.length));
  if (!guide) return '';
  const tools = (guide.tools ?? []).map(getToolById).filter((t) => t && t.status !== 'paused');
  return `<article>
    <p><a href="/guides">Guides</a> / ${esc(guide.category)} · ${esc(guide.readTime)} · Updated ${esc(guide.updated)}</p>
    <h1>${esc(guide.title)}</h1>
    <p>${esc(guide.summary)}</p>
    ${guideArticleMarkup(guide, esc)}
    ${
      tools.length
        ? `<h2>Tools used in this guide</h2><ul>${tools
            .map((t) => `<li><a href="${t.route}">${esc(t.name)}</a> — ${esc(t.description)}</li>`)
            .join('')}</ul>`
        : ''
    }
    <p><a href="/guides">All Asset Bench guides</a> · <a href="/tools">All browser tools</a></p>
  </article>`;
}

/**
 * Pre-renders every static page module into a lightweight linkedom DOM at build time.
 * Falls back cleanly if a page module throws during SSR.
 */
export async function preRenderStaticPages() {
  const rendered = new Map();
  const { window: win } = parseHTML('<!doctype html><html><body><div id="ssr-root"></div></body></html>');

  const makeStorage = () => {
    const store = new Map();
    return {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  };

  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    location: globalThis.location,
    matchMedia: globalThis.matchMedia,
    fetch: globalThis.fetch,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    CustomEvent: globalThis.CustomEvent,
    IntersectionObserver: globalThis.IntersectionObserver,
    ResizeObserver: globalThis.ResizeObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
  };

  const noopObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  const localStorageStub = makeStorage();
  const sessionStorageStub = makeStorage();
  const matchMediaStub = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const fetchStub = () => Promise.resolve({ ok: false, status: 503, json: async () => ({}), text: async () => '' });

  Object.assign(globalThis, {
    window: win,
    document: win.document,
    localStorage: localStorageStub,
    sessionStorage: sessionStorageStub,
    location: { pathname: '/', search: '', hash: '', href: `${SITE_URL}/`, origin: SITE_URL },
    matchMedia: matchMediaStub,
    fetch: fetchStub,
    HTMLElement: win.HTMLElement,
    Node: win.Node,
    CustomEvent: win.CustomEvent ?? class CustomEvent extends Event { constructor(t, o) { super(t); this.detail = o?.detail; } },
    IntersectionObserver: noopObserver,
    ResizeObserver: noopObserver,
    requestAnimationFrame: () => 0,
  });
  Object.assign(win, {
    localStorage: localStorageStub,
    sessionStorage: sessionStorageStub,
    location: globalThis.location,
    matchMedia: matchMediaStub,
    fetch: fetchStub,
    IntersectionObserver: noopObserver,
    ResizeObserver: noopObserver,
    requestAnimationFrame: () => 0,
  });

  try {
    for (const [routePath, loadMod] of Object.entries(STATIC_RENDERERS)) {
      try {
        globalThis.location.pathname = routePath;
        globalThis.location.href = `${SITE_URL}${routePath}`;
        const container = win.document.createElement('div');
        const mod = await loadMod();
        await mod.render(container);
        const clean = sanitizePrerenderedHtml(container.innerHTML);
        if (clean.length > 80) {
          rendered.set(routePath, clean);
        }
      } catch (err) {
        if (routePath === '/tools') {
          rendered.set('/tools', renderToolsDirectoryHtml());
        } else {
          console.warn(`seo-pages: SSR fallback for ${routePath}: ${err?.message ?? err}`);
        }
      }
    }
  } finally {
    for (const [k, v] of Object.entries(prevGlobals)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  }

  // Ensure /tools always has rich tool listing even if ToolsPage returned minimal HTML
  if (!rendered.has('/tools') || rendered.get('/tools').length < 600) {
    rendered.set('/tools', renderToolsDirectoryHtml());
  }

  // Shop/Vault index, Vault 3D model sheets, and Guides (which import CSS in the browser bundle)
  let liveMaps = [];
  try {
    const res = await fetch(`${SITE_URL}/api/vault/listings`, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const data = await res.json();
      liveMaps = (data.listings || []).filter((a) => a && a.cat === 'maps' && a.sub === 'maps' && !a.testing && a.status !== 'testing');
    }
  } catch {}
  const vaultHtml = renderVaultIndexHtml(liveMaps);
  rendered.set('/shop', vaultHtml);
  rendered.set('/vault', vaultHtml);
  for (const model of ASSETS.filter((a) => a.model)) {
    rendered.set(`/vault/models/${model.id}`, renderVaultModelHtml(model));
  }
  rendered.set('/free-assets', renderAssetsHtml());
  for (const m of LIBRARY) rendered.set(`/free-assets/${m.id}`, renderLibraryModelHtml(m));
  for (const p of FREE_PACKS) rendered.set(`/free-assets/${p.id}`, renderFreePackHtml(p));
  for (const p of PAID_PACKS) rendered.set(`/free-assets/${p.id}`, renderPaidPackHtml(p));
  rendered.set('/guides', renderGuidesHtml('/guides'));
  for (const guide of GUIDES) {
    rendered.set(`/guides/${guide.slug}`, renderGuidesHtml(`/guides/${guide.slug}`));
  }

  return rendered;
}

/** Returns index.html rewritten for one route (a tool, a STATIC_PAGES entry, a guide, or a Vault model). */
export function renderPage(indexHtml, path, preRendered = null) {
  const seo = pageSeo(path);
  const tool = TOOLS.find((t) => t.route === path);
  let html = indexHtml.replace(/<title>[^<]*<\/title>/, `<title>${esc(seo.title)}</title>`);
  html = setMeta(html, 'name', 'description', seo.description);
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${seo.url}$2`);
  html = setMeta(html, 'property', 'og:title', seo.title);
  html = setMeta(html, 'property', 'og:description', seo.description);
  html = setMeta(html, 'property', 'og:url', seo.url);
  html = setMeta(html, 'property', 'og:image', seo.image);
  html = setMeta(html, 'name', 'twitter:title', seo.title);
  html = setMeta(html, 'name', 'twitter:description', seo.description);
  html = setMeta(html, 'name', 'twitter:image', seo.image);
  if (tool?.thumbnail) html = setMeta(html, 'name', 'twitter:card', 'summary_large_image');
  if (tool?.keywords?.length && !/<meta name="keywords"/.test(html)) {
    html = html.replace('</title>', () => `</title>
    <meta name="keywords" content="${esc(tool.keywords.join(', '))}" />`);
  }
  if (tool) {
    html = setToolJsonLd(html, tool, seo);
    const crumbs = JSON.stringify(crumbJsonLd(tool, seo), null, 2).replace(/</g, '\\u003c');
    html = html.replace('</head>', () => `    <script type="application/ld+json">\n${crumbs}\n    </script>\n  </head>`);
    const faq = faqJsonLd(tool);
    if (faq) {
      // "<" escaped so a description can never close the script tag.
      const json = JSON.stringify(faq, null, 2).replace(/</g, '\\u003c');
      html = html.replace('</head>', () => `    <script type="application/ld+json">\n${json}\n    </script>\n  </head>`);
    }
  }

  // Tool pages link their category neighbours; the rest link every live tool.
  const links = TOOLS.filter((t) => t !== tool && LIVE.has(t.status) && (!tool || t.category === tool.category))
    .map((t) => `<li><a href="${t.route}">${esc(t.name)}</a></li>`)
    .join('');

  const ssrHtml = preRendered instanceof Map ? preRendered.get(path) : null;
  const modelAsset = path.startsWith('/vault/models/')
    ? ASSETS.find((a) => a.model && `/vault/models/${a.id}` === path)
    : null;

  const summary = ssrHtml
    ? `<div id="app"><main data-prerender>${ssrHtml}</main></div>`
    : path === '/guides' || path.startsWith('/guides/')
      ? `<div id="app"><main data-prerender>${renderGuidesHtml(path)}</main></div>`
    : path === '/vault' || path === '/shop'
      ? `<div id="app"><main data-prerender>${renderVaultIndexHtml()}</main></div>`
    : modelAsset
      ? `<div id="app"><main data-prerender>${renderVaultModelHtml(modelAsset)}</main></div>`
    : path === '/'
      ? `<div id="app">
        <main data-prerender>
          <h1>Asset Bench — browser tools for game-ready 2D and 3D assets</h1>
          <p>${esc(seo.description)}</p>
          <p>Optimise, convert, inspect and create: compress GLB and FBX models, reduce polygons, generate LODs, convert between 24 3D formats, pack PBR textures, animate models, render isometric sprite sheets and more. Every tool runs in your browser — your files are processed on your device and are never uploaded.</p>
          <h2>The tools</h2>
          <ul>${TOOLS.filter((t) => LIVE.has(t.status)).map((t) => `<li><a href="${t.route}">${esc(t.name)}</a>: ${esc(t.description)}</li>`).join('')}</ul>
          <h2>Why Asset Bench</h2>
          <ul>
            <li>Nothing is uploaded — every tool processes files on your device, so unreleased work stays private.</li>
            <li>Nothing to install — open a tool and drop a file in. You sign in when you save.</li>
            <li>${esc(PLANS_LINE)}</li>
            <li>A free Cloud API, with 100 operations a month for your own code.</li>
          </ul>
          <h2>Start here</h2>
          <ul>
            <li><a href="/tools">All ${TOOLS.filter((t) => LIVE.has(t.status)).length} tools</a></li>
            <li><a href="/guides">3D &amp; game asset guides</a></li>
            <li><a href="/pricing">Pricing — Free and the 7-day pass</a></li>
          </ul>
        </main>
      </div>`
    : `<div id="app">
        <main data-prerender>
          <h1>${esc(seo.name ?? SITE_NAME)}</h1>
          <p>${esc(seo.description)}</p>
          ${tool?.features?.length ? `<ul>${tool.features.map((f) => `<li>${esc(f.label)}</li>`).join('')}</ul>` : ''}
          ${tool && getToolGuide(tool.id) ? toolGuideMarkup(getToolGuide(tool.id)) : ''}
          ${path === '/2d-games' ? `<p>${esc(PLANS_LINE)}</p>
          <h2>Ready for your engine</h2>${engineNotesMarkup(esc)}` : ''}
          ${path === TRIPO_GUIDE_PATH ? tripoStepsMarkup(esc) : ''}
          <p><a href="/tools">All ${SITE_NAME} tools</a></p>
          ${links ? `<ul>${links}</ul>` : ''}
        </main>
      </div>`;
  if (!html.includes('<div id="app"></div>')) throw new Error('seo-pages: <div id="app"></div> not found');
  html = html.replace('<div id="app"></div>', summary);
  return path === '/' ? setHomeJsonLd(html) : html;
}

function newestMtimeIso(paths) {
  let latest = 0;
  const walk = (p) => {
    if (!existsSync(p)) return;
    let st;
    try { st = statSync(p); } catch { return; }
    if (st.isDirectory()) {
      for (const entry of readdirSync(p)) walk(join(p, entry));
    } else if (st.mtimeMs > latest) {
      latest = st.mtimeMs;
    }
  };
  for (const p of paths) walk(p);
  return latest ? new Date(latest).toISOString().slice(0, 10) : null;
}

/**
 * Last real change to a page, as YYYY-MM-DD from the newest of git history or
 * local file mtime (so freshly edited pages get updated <lastmod> on deploy).
 */
function lastModified(paths) {
  let gitDate = null;
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...paths], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(out)) gitDate = out;
  } catch {}
  const fsDate = newestMtimeIso(paths);
  if (gitDate && fsDate) return fsDate > gitDate ? fsDate : gitDate;
  return fsDate || gitDate;
}

/** Source files behind each sitemap URL. */
const PAGE_SOURCES = {
  '/': ['src/pages/home', 'src/shared/config/tools.js'],
  '/tools': ['src/pages/tools', 'src/shared/config/tools.js'],
  '/tripo-to-game-ready': ['src/pages/tripo', 'src/shared/config/tripo.js'],
  '/shop': ['src/pages/vault'],
  '/vault': ['src/pages/vault'],
  '/pricing': ['src/pages/pricing', 'src/shared/config/billing.js'],
  '/docs/': ['public/docs', 'worker/api/plans.js'],
  '/free-assets': ['src/pages/assets'],
  '/guides': ['src/pages/guides', 'src/shared/config/guides.js'],
};
const sourcesFor = (path, tool) =>
  tool
    ? [`src/tools/${tool.id}`, `public/tools/${tool.id}`, `public/thumbnails/${tool.id}.webp`, `public/thumbnails/${tool.id}-wide.webp`, 'src/shared/config/tools.js']
    : path.startsWith('/guides/')
      ? ['src/shared/config/guides.js', 'src/pages/guides']
      : path.startsWith('/free-assets/')
        ? ['src/pages/assets/libraryModels.js', 'src/pages/assets/library.json', 'src/pages/assets/paidPacks.json']
      : path.startsWith('/vault/models/')
        ? ['src/pages/vault/ModelPage.js', 'src/pages/vault/vaultCatalog.js']
        : path.startsWith('/shop/')
          ? ['src/pages/vault/ShopItemPage.js', 'src/shared/config/imagePacks.js', 'src/shared/config/shopProducts.js']
          : path.startsWith('/news/')
            ? ['src/shared/news/seedNews.js']
            : PAGE_SOURCES[path] ?? [`src/pages${path}`];

/**
 * The page served with a real 404 status for unknown URLs (wrangler.jsonc:
 * not_found_handling "404-page"), plus pages that exist in the app but
 * shouldn't be indexed. Same app shell, so the router still renders its own
 * not-found screen; noindex and no canonical so it never competes with "/".
 */
export function renderNoindexPage(indexHtml, title) {
  let html = indexHtml.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(/<meta name="robots" content="[^"]*"\s*\/?>/, '<meta name="robots" content="noindex, follow" />');
  html = html.replace(/\s*<link rel="canonical" href="[^"]*"\s*\/?>/, '');
  if (!html.includes('content="noindex, follow"')) throw new Error('seo-pages: robots meta not found in index.html');
  return html;
}

/** App routes that aren't in the sitemap but must still load on a direct visit. */
const UNLISTED_ROUTES = ['/wizard-compare', '/thanks', '/vault/thanks', '/basket/thanks', '/keys', '/account', '/account/purchases', '/account/exports', '/account/licence-keys', '/account/billing', '/account/settings', '/buy', '/illustration']; // /illustration: off-topic portfolio, noindexed (21 Nov 2026)

export function renderSitemap({ lastmod = lastModified } = {}) {
  const url = (path, changefreq, priority, tool) => {
    const date = lastmod(sourcesFor(path, tool));
    return `  <url>\n    <loc>${SITE_URL}${path}</loc>\n${date ? `    <lastmod>${date}</lastmod>\n` : ''}    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
  };
  const shopSitemapSlugs = [
    ...new Set([
      ...ASSETS.filter((a) => a.kind === 'character-kit').map((a) => a.id),
      ...IMAGE_PACKS.map((p) => p.id),
      ...SHOP_PRODUCTS.map((p) => p.id),
      ...MERCH.map((m) => m.id),
    ]),
  ];
  const newsSlugs = SEED_NEWS_ARTICLES.filter((a) => a.status === 'published' && a.slug).map((a) => a.slug);
  const entries = [
    // SEO-02: omit /vault duplicate from sitemap (/vault canonicals to /shop; /vault/models/* stay indexed).
    ...STATIC_PAGES.filter((p) => p.path !== '/vault').map((p) => url(p.path, p.changefreq, p.priority)),
    // The API docs are a standalone page (public/docs/), not an SPA route, so they're listed here rather than in STATIC_PAGES.
    url('/docs/', 'weekly', '0.8'),
    // Technical guides (/guides/<slug>).
    ...GUIDES.map((g) => url(`/guides/${g.slug}`, 'monthly', '0.8')),
    // Newsroom category tabs (/news/category/<slug>).
    ...NEWS_CATEGORIES.map((c) => url(`/news/category/${c.slug}`, 'weekly', '0.7')),
    // Published newsroom articles (/news/<slug>) (SEO-06).
    ...newsSlugs.map((slug) => url(`/news/${slug}`, 'monthly', '0.7')),
    ...TOOLS.filter((t) => LIVE.has(t.status)).map((t) => url(t.route, 'monthly', t.id === 'optimise-glb' ? '0.9' : '0.8', t)),
    // Vault model product sheets: a buyable page per character.
    ...ASSETS.filter((a) => a.model).map((a) => url(`/vault/models/${a.id}`, 'monthly', '0.7')),
    ...LIBRARY_PATHS.map((path) => url(path, 'monthly', '0.6')),
    // Shop product pages including AI image packs (/shop/<slug>) (SEO-06).
    ...shopSitemapSlugs.map((slug) => url(`/shop/${slug}`, 'monthly', '0.7')),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

// ---------------------------------------------------------------- llms.txt
/** Markdown-safe one-liner (no newlines; brackets can't break link syntax). */
const md = (value) => String(value ?? '').replace(/\s+/g, ' ').replace(/[[\]]/g, '').trim();
const liveTools = () => TOOLS.filter((t) => LIVE.has(t.status));
const pagesFor = (paths) => paths.map((path) => STATIC_PAGES.find((p) => p.path === path)).filter(Boolean);

/**
 * /llms.txt: a short Markdown map of the site for AI assistants, grouped by
 * category, every live tool with its link and one-line description.
 */
export function renderLlmsTxt() {
  const out = [
    `# ${SITE_NAME}`,
    '',
    `> ${md(HOME_SEO.description)}`,
    '',
    'Every tool runs in the browser: files are processed on the visitor\'s device and are not uploaded. Tools marked (beta) are new and still changing. Each tool page has a how-to guide and FAQs.',
    '',
  ];
  for (const cat of CATEGORIES) {
    const tools = liveTools().filter((t) => t.category === cat.id);
    if (!tools.length) continue;
    out.push(`## ${cat.label}`, '');
    for (const t of tools) {
      out.push(`- [${md(t.name)}](${SITE_URL}${t.route})${t.status === 'beta' ? ' (beta)' : ''}: ${md(t.description)}`);
    }
    out.push('');
  }
  out.push('## Pages', '');
  for (const p of pagesFor(['/tools', '/pricing', '/about', '/contact'])) {
    out.push(`- [${md(p.name)}](${SITE_URL}${p.path}): ${md(p.description)}`);
  }
  out.push(
    '',
    '## Cloud API',
    '',
    `- [API docs](${SITE_URL}/docs/): HTTP API for optimising GLB models, encoding KTX2 textures and simplifying meshes on the server.`,
    `- [OpenAPI spec](${SITE_URL}/api/v1/openapi.json): machine-readable description of every endpoint.`,
    '',
    '## Optional',
    '',
    `- [Full tool guide](${SITE_URL}/llms-full.txt): every tool with its features, steps and FAQs in one file.`,
    `- [Sitemap](${SITE_URL}/sitemap.xml)`,
    '',
  );
  return out.join('\n');
}

/** /llms-full.txt: every live tool with its features, keywords, how-to steps and FAQs. */
export function renderLlmsFull() {
  const out = [
    `# ${SITE_NAME}: all tools in full`,
    '',
    `> ${md(HOME_SEO.description)}`,
    '',
    `Short index: ${SITE_URL}/llms.txt. Pricing: ${md(pageSeo('/pricing').description)}`,
    '',
  ];
  for (const cat of CATEGORIES) {
    const tools = liveTools().filter((t) => t.category === cat.id);
    if (!tools.length) continue;
    out.push(`## ${cat.label}`, '');
    for (const t of tools) {
      const seo = pageSeo(t.route);
      const guide = getToolGuide(t.id);
      out.push(`### ${md(t.name)}${t.status === 'beta' ? ' (beta)' : ''}`, '', `URL: ${SITE_URL}${t.route}`, '', md(seo.description || t.description), '');
      if (t.features?.length) out.push(`Features: ${t.features.map((f) => md(f.label)).join(', ')}`, '');
      if (t.keywords?.length) out.push(`Keywords: ${t.keywords.map(md).join(', ')}`, '');
      if (guide) {
        if (guide.heading) out.push(`#### ${md(guide.heading)}`, '');
        for (const para of guide.intro ?? []) out.push(md(para), '');
        if (guide.steps?.length) { guide.steps.forEach((step, i) => out.push(`${i + 1}. ${md(step)}`)); out.push(''); }
        for (const f of guide.faqs ?? []) out.push(`**${md(f.q)}** ${md(f.a)}`, '');
      }
    }
  }
  return out.join('\n');
}

/** Vite plugin: runs once after the production bundle is written. */
export function seoPages() {
  let outDir = 'dist';
  return {
    name: 'asset-bench-seo-pages',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle(error) {
      if (error) return;
      const indexPath = join(outDir, 'index.html');
      if (!existsSync(indexPath)) return;
      const indexHtml = await readFile(indexPath, 'utf8');
      const preRendered = await preRenderStaticPages();
      const modelPaths = ASSETS.filter((a) => a.model).map((a) => `/vault/models/${a.id}`);
      const shopSlugs = [
        ...ASSETS.filter((a) => a.model || a.kind === 'character-kit' || a.sub === 'colouring-pages').map((a) => a.id),
        ...IMAGE_PACKS.map((p) => p.id),
        ...SHOP_PRODUCTS.map((p) => p.id),
        ...MERCH.map((m) => m.id),
      ];
      const shopItemPaths = [...new Set(shopSlugs)].map((slug) => `/shop/${slug}`);
      const guidePaths = GUIDES.map((g) => `/guides/${g.slug}`);
      const newsCategoryPaths = NEWS_CATEGORIES.map((c) => `/news/category/${c.slug}`);
      const paths = [
        ...STATIC_PAGES.map((p) => p.path).filter((p) => p !== '/'),
        ...guidePaths,
        ...newsCategoryPaths,
        ...TOOLS.map((t) => t.route),
        ...modelPaths,
        ...LIBRARY_PATHS,
        ...shopItemPaths,
      ];
      await mkdir(join(outDir, 'guides'), { recursive: true });
      await mkdir(join(outDir, 'news', 'category'), { recursive: true });
      await mkdir(join(outDir, 'vault', 'models'), { recursive: true });
      await mkdir(join(outDir, 'shop'), { recursive: true });
      await mkdir(join(outDir, 'free-assets'), { recursive: true });
      await mkdir(join(outDir, 'basket'), { recursive: true });
      for (const path of paths) {
        // /vault/models/brass-knight → vault/models/brass-knight.html; /shop/<slug> → shop/<slug>.html; /guides/<slug> → guides/<slug>.html; /news/category/<slug> → news/category/<slug>.html
        const file = path.startsWith('/vault/models/')
          ? join(outDir, 'vault', 'models', `${path.slice('/vault/models/'.length)}.html`)
          : path.startsWith('/shop/')
            ? join(outDir, 'shop', `${path.slice('/shop/'.length)}.html`)
            : path.startsWith('/guides/')
              ? join(outDir, 'guides', `${path.slice('/guides/'.length)}.html`)
              : path.startsWith('/news/category/')
                ? join(outDir, 'news', 'category', `${path.slice('/news/category/'.length)}.html`)
                : join(outDir, `${path.slice(1)}.html`);
        const paused = TOOLS.find((t) => t.route === path && t.status === 'paused');
        await writeFile(file, paused ? renderNoindexPage(indexHtml, `${paused.name} - temporarily unavailable | ${SITE_NAME}`) : renderPage(indexHtml, path, preRendered));
      }
      await mkdir(join(outDir, 'account'), { recursive: true });
      for (const path of UNLISTED_ROUTES) {
        await writeFile(join(outDir, `${path.slice(1)}.html`), renderNoindexPage(indexHtml, `${SITE_NAME}`));
      }
      // The homepage itself: same tags, its own WebSite JSON-LD and the crawler summary in #app
      // (App.js clears #app on start, so real visitors never see it).
      await writeFile(join(outDir, 'index.html'), renderPage(indexHtml, '/', preRendered));
      await writeFile(join(outDir, '404.html'), renderNoindexPage(indexHtml, `Page not found | ${SITE_NAME}`));
      await writeFile(join(outDir, 'sitemap.xml'), renderSitemap());
      await writeFile(join(outDir, 'llms.txt'), renderLlmsTxt());
      await writeFile(join(outDir, 'llms-full.txt'), renderLlmsFull());
    },
  };
}
