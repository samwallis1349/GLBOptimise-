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
import { SEED_NEWS_ARTICLES } from '../news/seedNews.js';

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

/** Must match the homepage tags in index.html. */
export const HOME_SEO = {
  path: '/',
  title: 'GLB Optimiser, 3D Converters & Game Asset Tools — Asset Bench',
  description:
    '30+ free-to-try browser tools for game-ready assets: compress and convert GLB/FBX models, reduce polygons, generate LODs, pack PBR textures, make isometric sprites and more. Nothing is uploaded — 3 free downloads on every tool.',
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
    title: `Pricing — Basic Free, Individual Tool £4.99, Full Access £7.99/mo & Lifetime £39.99 | ${SITE_NAME}`,
    description: 'Start free on Basic (3 downloads per tool, no card). Unlock an Individual tool forever for £4.99 once, get Full Access for £7.99/month (cancel any time), or pay once for Lifetime (£39.99) — every tool, extensions & 1,000 Cloud API ops/month.',
    changefreq: 'monthly',
    priority: '0.6',
  },
  {
    path: '/shop',
    name: 'Shop',
    title: `Shop — 3D Models, Free Colouring Pages & Merch Studio | ${SITE_NAME}`,
    description: 'Shop Asset Bench: rigged & static 3D models ready for Unity, Unreal, Godot, Blender and Visual Studio, free printable colouring pages, Studio orders and Merch Studio.',
    changefreq: 'weekly',
    priority: '0.8',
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
    title: `Asset Bench Vault — 3D Characters & Isometric Asset Packs | ${SITE_NAME}`,
    description: 'Browse the Asset Bench Vault archive: 3D game characters, static GLB models, free CC0 isometric sprite libraries and printable colouring pages.',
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
  // Vault / Shop model product sheets (/vault/models/<id> or /shop/<id>): each is its own page with the model's name.
  const model = MODEL_ASSETS().find((a) => (`/vault/models/${a.id}` === path || `/shop/${a.id}` === path) && a.model);
  if (model) {
    return {
      path,
      name: model.name,
      // 21 Nov: un-rigged models (no clips) are free GLB models, not character packs.
      title: (model.clips?.length || model.sub === 'rigged') ? `${model.name} — 3D character pack | ${SITE_NAME}` : `${model.name} — free 3D model (GLB) | ${SITE_NAME}`,
      description: ((model.clips?.length || model.sub === 'rigged') ? (model.description || model.tagline || '') : `${model.tagline || model.name} A free, game-ready static GLB model (${Number(model.specs?.triangles || 0).toLocaleString('en-GB')} triangles, PBR textures, no rig) for Unity, Unreal, Godot, Blender and three.js.`).slice(0, 300),
      image: `${SITE_URL}/vault/${model.id}.webp`,
      url: `${SITE_URL}${path}`,
    };
  }
  const page = tool ? toolSeo(tool) : (STATIC_PAGES.find((p) => p.path === path) ?? HOME_SEO);
  return { image: DEFAULT_IMAGE, ...page, url: `${SITE_URL}${page.path}` };
}

export { GUIDES };
