/**
 * The free Character Factory (25 Dec 2026): BenchBot plus quick characters, all in the browser. Source in
 * /character-factory/free, built to /public/tools/character-factory with `cd character-factory && npm run build:free`.
 * The paid AI version (character-factory/src/App.tsx + server.ts) is not live: it still needs real Stripe payments,
 * separate accounts and Meshy limits.
 */
export const CHARACTER_FACTORY_URL = '/tools/character-factory/index.html';

/*
 * OFF THE SITE since 25 Dec 2026 (user: "remove char fact. 4 now"). To bring it back:
 *   1. cd character-factory && npm run build:free
 *   2. put this first in TOOLS (tools.js), and 'character-factory' back in that file's three order lists
 *   3. put the second line back in pages/home/ToolChooser.js
 *   4. take the /character-factory lines out of public/_redirects
 *
  {
    id: 'character-factory',
    name: 'Character Factory',
    route: '/character-factory',
    description: 'Make a quick rigged character in your own colours, or play with BenchBot. Animate it and download a GLB, pixel sprites, isometric sprites and GIFs, free.',
    keywords: ['character', 'character maker', 'character creator', 'rig', 'rigged', 'animate', 'sprites', 'sprite sheet', 'pixel art', 'isometric', 'gif', 'glb', 'npc', 'hero', 'benchbot', 'free'],
    icon: 'bone',
    thumbnail: '/thumbnails/character-factory.webp?v=2',
    banner: '/thumbnails/character-factory-wide.webp?v=2',
    seo: {
      title: 'Free Game Character Maker — Rigged GLB & Sprites | Asset Bench',
      description:
        'Make a simple rigged 3D game character in your own colours, free in your browser. Idle, walk and run, with GLB, pixel sprite sheets, isometric sprites and GIFs.',
    },
    features: [
      { icon: 'bone', label: 'Rigged' },
      { icon: 'play-circle', label: 'Idle, walk & run' },
      { icon: 'package-open', label: 'GLB, sprites & GIFs' },
    ],
    status: 'available',
    free: true,
    category: 'animation',
    bento: { order: 1 },
  },

  'character-factory': { group: 'animate', does: 'Make a quick rigged character in your colours, with sprites.', badge: 'Free', keywords: 'character maker rig animate sprites pixel gif free' },
 */
