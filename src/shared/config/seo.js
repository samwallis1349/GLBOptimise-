/**
 * Per-page search metadata. Shared by the build (scripts/seo-pages.mjs writes
 * a static HTML file per route, plus sitemap.xml, so crawlers get the right
 * title/description/canonical without running JS) and by the router (which
 * keeps document.title and the meta tags in step during in-app navigation).
 *
 * A tool can override its search title/description with an `seo` field in
 * the registry; otherwise both are derived from its name and description.
 */

import { TOOLS } from './tools.js';
import { GUIDES, getGuideBySlug } from './guides.js';
import { NEWS_CATEGORIES, SEED_NEWS_ARTICLES, normalizeNewsCategorySlug } from '../news/seedNews.js';
import { getImagePack, imagePackDescription } from './imagePacks.js';
import { FREE_ALLOWANCES } from './pricing.js';

/**
 * Vault model listings, for the /vault/models/<id> pages' metadata. Filled by the build
 * (scripts/seo-pages.mjs) before it renders those pages, so the worker bundle never imports them.
 */
let VAULT_MODELS = [];
export function setVaultModels(list) { VAULT_MODELS = Array.isArray(list) ? list : []; }
const MODEL_ASSETS = () => VAULT_MODELS;

export const SITE_URL = 'https://www.assetbench.co.uk';
export const SITE_NAME = 'Asset Bench';
const DEFAULT_IMAGE = `${SITE_URL}/branding/assetbench-og-1200x630.png`;

const LIVE_TOOL_COUNT = TOOLS.filter((t) => t.status !== 'paused').length;

/** Must match the homepage tags in index.html. */
export const HOME_SEO = {
  path: '/',
  title: 'GLB Optimiser, 3D Converters & Game Asset Tools — Asset Bench',
  description:
    `${LIVE_TOOL_COUNT} browser tools for game-ready 3D & 2D assets: optimise GLB/FBX models, cut polys, encode KTX2, bake animations & make sprites. ${FREE_ALLOWANCES.toolDownloads} free downloads per tool.`,
};

/** Non-tool pages, in sitemap order. */
export const STATIC_PAGES = [
  { ...HOME_SEO, changefreq: 'weekly', priority: '1.0' },
  {
    path: '/tools',
    name: 'All Tools',
    title: `All Tools — Browser-based asset tools | ${SITE_NAME}`,
    description:
      'Every Asset Bench tool in one place: optimise GLBs, reduce polys, compress textures, clean up line art, make sprites and thumbnails — try them free in your browser, nothing uploaded.',
    changefreq: 'weekly',
    priority: '0.9',
  },
  {
    path: '/desktop',
    name: 'AssetBench Desktop',
    title: `AssetBench Desktop — Windows Editions (£9.99 One-Time) | ${SITE_NAME}`,
    description:
      'Download standalone Windows 10 & Windows 11 desktop editions of AssetBench creative tools. £9.99 one-time payment per tool, 100% local offline processing, native file workflows and verified updates.',
    changefreq: 'weekly',
    priority: '0.9',
  },
  {
    path: '/guides',
    name: '3D & Game Asset Guides',
    title: `3D & Game Asset Guides — GLB, KTX2, LODs & Isometric Sprites | ${SITE_NAME}`,
    description:
      'Practical guides on shrinking GLB files under 10 MB, optimising rigged characters, choosing Draco vs Meshopt vs KTX2, mobile/Quest polygon budgets and rendering 2:1 isometric sprites.',
    changefreq: 'weekly',
    priority: '0.8',
  },
  {
    path: '/news',
    name: 'AssetBench Newsroom',
    title: `AssetBench Newsroom — Technology, 3D Pipelines & Game Dev News | ${SITE_NAME}`,
    description:
      'Technology, creativity and the future of game development. Independent reporting, WebGPU & 3D pipeline dispatches, and official platform updates from AssetBench.co.uk.',
    changefreq: 'daily',
    priority: '0.8',
  },
  {
    path: '/tripo-to-game-ready',
    name: 'Make Tripo Models Game-Ready',
    title: `Make Tripo AI Models Game-Ready — Reduce Polys & Textures | ${SITE_NAME}`,
    description:
      'Take a Tripo AI model from text or image prompt to game-ready: check it against phone, VR and web budgets, cut triangles, compress textures to KTX2 and add LODs, all in your browser.',
    changefreq: 'monthly',
    priority: '0.7',
  },
  {
    path: '/about',
    name: 'About Asset Bench',
    title: `About — Browser-based 3D and game asset tools | ${SITE_NAME}`,
    description:
      'What Asset Bench is, which tools it offers, how files are processed in your browser, and how Basic, Individual tool, Full Access and Lifetime plans work.',
    changefreq: 'yearly',
    priority: '0.5',
  },
  {
    path: '/pricing',
    name: 'Pricing',
    title: `Pricing — Free, £4.99 Tool, £7.99/mo & £39.99 | ${SITE_NAME}`,
    description: 'Start free with 3 downloads per tool. Unlock one tool for £4.99 once, Full Access for £7.99/mo, or Lifetime for £39.99 with 1,000 API ops & 50 Pro AI credits/mo.',
    changefreq: 'monthly',
    priority: '0.6',
  },
  {
    path: '/shop',
    name: 'Shop',
    title: `Shop — 30° Isometric Game Maps, 3D Models & Sprite Packs | ${SITE_NAME}`,
    description: 'Shop Asset Bench: 30° true isometric edgeless game map packs (ready to animate, dark doorways, lights off), rigged 3D character kits for Unity/Unreal/Godot, free colouring pages & Merch Studio.',
    changefreq: 'daily',
    priority: '0.9',
  },
  {
    path: '/robot-lair',
    name: 'Robot Lair',
    title: `Robot Lair — Interactive Asset Bench Workshop | ${SITE_NAME}`,
    description: 'Watch BenchBot and the 6-axis workshop arm build Studio orders in the Asset Bench Robot Lair, or generate a free 5-colour action colouring page.',
    changefreq: 'monthly',
    priority: '0.6',
  },
  {
    path: '/vault',
    name: 'Vault Archive',
    canonicalPath: '/shop', // SEO-02: /vault duplicates /shop; consolidate canonical to /shop
    title: `Asset Bench Vault — 3D Characters & Asset Packs | ${SITE_NAME}`,
    description: 'Browse the Asset Bench Vault: 3D game characters, static GLB models, free CC0 isometric sprite libraries and printable colouring pages.',
    changefreq: 'monthly',
    priority: '0.5',
  },
  {
    path: '/contact',
    name: 'Contact',
    title: `Contact | ${SITE_NAME}`,
    description: 'How to contact Asset Bench about support, bug reports, licence keys, payments and feedback.',
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: '/terms',
    name: 'Terms of Use',
    title: `Terms of Use | ${SITE_NAME}`,
    description: 'The terms for using Asset Bench: tools and results, your files, free downloads, Full Access, Lifetime, Individual tool licences, payments and acceptable use.',
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: '/refunds',
    name: 'Refund Policy',
    title: `Refund Policy | ${SITE_NAME}`,
    description: 'Asset Bench licences are digital and delivered instantly, so sales are final — with help if a key or tool is faulty. Try every tool before buying.',
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: '/privacy',
    name: 'Privacy Policy',
    title: `Privacy Policy | ${SITE_NAME}`,
    description: 'How Asset Bench handles information: your files stay in your browser, what the free downloads, licence checks and visitor statistics use, browser storage, and Google AdSense consent choices.',
    changefreq: 'yearly',
    priority: '0.3',
  },
];

/** @param {import('./tools.js').TOOLS[number]} tool */
export function toolSeo(tool) {
  return {
    path: tool.route,
    name: tool.name,
    title: tool.seo?.title ?? `${tool.name} — Runs in your browser, no upload | ${SITE_NAME}`,
    description: tool.seo?.description ?? `${tool.description} Runs in your browser — nothing is uploaded.`,
    image: tool.thumbnail ? `${SITE_URL}${tool.thumbnail}` : DEFAULT_IMAGE,
  };
}

/** Metadata for any route; unknown routes fall back to the homepage's tags. */
export function pageSeo(path) {
  const tool = TOOLS.find((t) => t.route === path);
  // Technical guides (/guides/<slug>)
  if (path.startsWith('/guides/')) {
    const guide = getGuideBySlug(path.slice('/guides/'.length));
    if (guide) {
      return {
        path,
        name: guide.title,
        title: `${guide.title} | ${SITE_NAME}`,
        description: guide.description,
        image: DEFAULT_IMAGE,
        url: `${SITE_URL}${path}`,
      };
    }
  }
  // Newsroom categories (/news/category/<slug>)
  if (path.startsWith('/news/category/')) {
    const rawSlug = path.slice('/news/category/'.length);
    const canonical = normalizeNewsCategorySlug(rawSlug);
    const cat = canonical ? NEWS_CATEGORIES.find((c) => c.slug === canonical) : null;
    if (cat) {
      return {
        path: `/news/category/${cat.slug}`,
        name: `${cat.shortName} News`,
        title: `${cat.shortName} News — AssetBench Newsroom`,
        description: cat.description,
        image: DEFAULT_IMAGE,
        url: `${SITE_URL}/news/category/${cat.slug}`,
      };
    }
  }
  // Newsroom articles (/news/<slug>)
  if (path.startsWith('/news/')) {
    const slug = path.slice('/news/'.length);
    const article = SEED_NEWS_ARTICLES.find((a) => a.slug === slug && a.status === 'published');
    if (article) {
      return {
        path,
        name: article.title,
        title: `${article.title} — AssetBench Newsroom`,
        description: article.summary || article.subtitle || '',
        image: article.heroImage ? `${SITE_URL}${article.heroImage}` : DEFAULT_IMAGE,
        url: `${SITE_URL}${path}`,
      };
    }
  }
  // AI Image Packs (/shop/ai-images-*)
  if (path.startsWith('/shop/')) {
    const slug = path.slice('/shop/'.length);
    const imgPack = getImagePack(slug);
    if (imgPack) {
      return {
        path,
        name: imgPack.name,
        title: `${imgPack.name} — ${imgPack.count} AI Images (£${Number(imgPack.priceGbp).toFixed(0)}) | ${SITE_NAME}`,
        description: imagePackDescription(imgPack).slice(0, 160),
        image: `${SITE_URL}${imgPack.cover}`,
        url: `${SITE_URL}${path}`,
      };
    }
  }
  // Vault / Shop model product sheets (/vault/models/<id> or /shop/<id>): each is its own page with the model's name.
  const model = MODEL_ASSETS().find((a) => (`/vault/models/${a.id}` === path || `/shop/${a.id}` === path) && (a.model || a.kind === 'character-kit'));
  if (model) {
    const isRigged = Boolean(model.clips?.length || model.sub === 'rigged' || model.kind === 'character-kit');
    const isFree = Number(model.price) === 0;
    const priceLabel = isFree ? 'Free' : `£${Number(model.price ?? 3).toFixed(2)}`;
    // SEO-07: Prerendered title matches live free/paid price so search results match the rendered page.
    const title = isRigged
      ? (isFree ? `${model.name} — Free Rigged 3D Character | ${SITE_NAME}` : `${model.name} — 3D Character Pack (${priceLabel}) | ${SITE_NAME}`)
      : `${model.name} — Free 3D Model (GLB) | ${SITE_NAME}`;
    const rawDesc = isRigged
      ? (model.tagline || model.description || '')
      : `${model.tagline || model.name} Free game-ready static GLB (${Number(model.specs?.triangles || 0).toLocaleString('en-GB')} tris, PBR textures) for Unity, Unreal & Godot.`;
    return {
      path,
      name: model.name,
      title,
      description: rawDesc.slice(0, 160),
      image: `${SITE_URL}/vault/${model.id}.webp`,
      url: `${SITE_URL}${path}`,
    };
  }
  const page = tool ? toolSeo(tool) : (STATIC_PAGES.find((p) => p.path === path) ?? HOME_SEO);
  return { image: DEFAULT_IMAGE, ...page, url: `${SITE_URL}${page.canonicalPath ?? page.path}` };
}

export { GUIDES };
