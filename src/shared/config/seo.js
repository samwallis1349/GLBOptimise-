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

export const SITE_URL = 'https://www.assetbench.co.uk';
export const SITE_NAME = 'Asset Bench';
const DEFAULT_IMAGE = `${SITE_URL}/branding/assetbench-og-1200x630.png`;

/** Must match the homepage tags in index.html. */
export const HOME_SEO = {
  path: '/',
  title: 'Asset Bench — Browser tools and isometric art for game-ready assets',
  description:
    '30 browser tools to optimise, convert and inspect GLB/glTF models and 2D sprites, plus isometric game art libraries. The tools run on your device. 10 free downloads per tool.',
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
    path: '/2d-games',
    name: '2D & Isometric Game Tools',
    title: `Isometric Sprite Sheets from 3D Models — 2D & Iso Game Tools | ${SITE_NAME}`,
    description:
      'Turn 3D models into 2:1 isometric sprite sheets (8 directions, animated, sheet + JSON) for Godot, Unity and Phaser, build iso scenes and cut sprite sheets in your browser. 99p per tool, nothing uploaded.',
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
    title: `Pricing — All Access £10 once, every tool forever (+ Cloud API) | ${SITE_NAME}`,
    description: 'All Access unlocks every current and future Asset Bench browser tool plus the Cloud API (1,000 operations/month) for £10 once, no subscription. Every tool gives you 10 free downloads first.',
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
    description: 'How Asset Bench handles information: your files stay in your browser, what the free downloads, licence checks and visitor statistics use, browser storage, and our plans for advertising.',
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: '/illustration',
    name: 'Sam — Graphic Design & Illustration',
    title: 'Sam — Graphic Design, Vector Identity & Illustration',
    description: 'Original graphic design, logo design, vector identity and visual storytelling for businesses, games and ambitious creative projects.',
    changefreq: 'weekly',
    priority: '0.9',
  },
  {
    path: '/illustrator',
    name: 'Sam — Graphic Design & Illustration',
    title: 'Sam — Graphic Design, Vector Identity & Illustration',
    description: 'Original graphic design, logo design, vector identity and visual storytelling for businesses, games and ambitious creative projects.',
    changefreq: 'weekly',
    priority: '0.9',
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
  const page = tool ? toolSeo(tool) : (STATIC_PAGES.find((p) => p.path === path) ?? HOME_SEO);
  return { image: DEFAULT_IMAGE, ...page, url: `${SITE_URL}${page.path}` };
}
