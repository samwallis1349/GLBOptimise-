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
    '30 free-to-try browser tools for game-ready assets: compress and convert GLB/FBX models, reduce polygons, generate LODs, pack PBR textures, make isometric sprites and more. Nothing is uploaded — 3 free downloads per tool.',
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
    path: '/2d-games',
    name: '2D & Isometric Game Tools',
    title: `Isometric Sprite Sheets from 3D Models — 2D & Iso Game Tools | ${SITE_NAME}`,
    description:
      'Turn 3D models into 2:1 isometric sprite sheets (8 directions, animated, sheet + JSON) for Godot, Unity and Phaser, build iso scenes and cut sprite sheets in your browser. £3 per tool, nothing uploaded.',
    changefreq: 'weekly',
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
      'What Asset Bench is, which tools it offers, how files are processed in your browser, and how the free downloads and All Access work.',
    changefreq: 'yearly',
    priority: '0.5',
  },
  {
    path: '/pricing',
    name: 'Pricing',
    title: `Pricing — All Access £15 once, every tool forever (+ Cloud API) | ${SITE_NAME}`,
    description: 'All Access unlocks every current and future Asset Bench browser tool plus the Cloud API (1,000 operations/month) for £15 once, no subscription. Every tool gives you 3 free downloads first.',
    changefreq: 'monthly',
    priority: '0.6',
  },
  {
    path: '/media',
    name: 'Media',
    title: `Media — Logos, images and press contact | ${SITE_NAME}`,
    description: 'Asset Bench logos, promo images, tool artwork and browser extension links for press, reviewers and partners, plus a press contact.',
    changefreq: 'monthly',
    priority: '0.4',
  },
  {
    path: '/vault',
    name: 'Vault',
    title: `Vault — Premium isometric game asset libraries | ${SITE_NAME}`,
    description: 'Premium game asset libraries from Asset Bench: buildings, props, VFX, icons and tiles sorted by camera angle (25–30° isometric, front, top-down), plus free CC0 starter libraries by Kenney and merch.',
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
    description: 'The terms for using Asset Bench: tools and results, your files, free downloads, All Access, payments and acceptable use.',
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
  // Vault model product sheets (/vault/models/<id>): each is its own page with the model's name.
  const model = MODEL_ASSETS().find((a) => `/vault/models/${a.id}` === path && a.model);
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
