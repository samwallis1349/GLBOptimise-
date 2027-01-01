/** Two-tone icons for the account page's tool cards (26 Dec 2026). Tools without their own share one by the job they do. */
const G = '#f0a63a'; const D = '#9c6119'; const B = '#7fa8d9'; const L = '#ffe0a6';
const cube = (x, y, r) => { const h = r / 2; return `<path fill="${G}" d="M${x} ${y - r}l${r * 0.9} ${h}-${r * 0.9} ${h}-${r * 0.9}-${h}z"/><path fill="${D}" d="M${x - r * 0.9} ${y - h}l${r * 0.9} ${h}v${r}l-${r * 0.9}-${h}z"/><path fill="${B}" d="M${x + r * 0.9} ${y - h}l-${r * 0.9} ${h}v${r}l${r * 0.9}-${h}z"/>`; };
const line = (d, w = 2.4, c = L) => `<path fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const ART = {
  optimise: cube(24, 24, 20) + line('M24 27v9m-4-4 4 4 4-4'),
  polys: `<path fill="${D}" d="M24 4 4 38l20-4z"/><path fill="${G}" d="M24 4l20 34-20-4z"/><path fill="${B}" d="M4 38l20-4 20 4-20 5z"/>${line('M24 4v39M14 21l10 13 10-13')}`,
  layers: `<path fill="${G}" d="M24 4l19 10-19 10L5 14z"/><path fill="${D}" d="M5 20l19 10 19-10v5L24 35 5 25z"/><path fill="${B}" d="M5 30l19 10 19-10v5L24 45 5 35z"/>`,
  run: `<circle cx="27" cy="8" r="5" fill="${G}"/><path fill="${G}" d="M19 15l11-1 2 15-9 2z"/>${line('M20 16 9 24M30 15l10 7M24 30 17 36 9 45M30 28l7 7-2 10')}`,
  shield: `<path fill="${D}" d="M24 4 7 9v14c0 10 7 17 17 21z"/><path fill="${G}" d="M24 4l17 5v14c0 10-7 17-17 21z"/>${line('M24 13v21M16 19h16')}`,
  blocks: cube(24, 13, 10) + cube(12.5, 33, 10) + cube(35.5, 33, 10),
  texture: `<path fill="${G}" d="M5 5h19v19H5zM24 24h19v19H24z"/><path fill="${D}" d="M24 5h19v19H24z"/><path fill="${B}" d="M5 24h19v19H5z"/>${line('M29 19l9-9m-7 0h7v7')}`,
  inspect: `${cube(22, 23, 18)}<circle cx="29" cy="30" r="8" fill="${B}" stroke="${L}" stroke-width="2.4"/>${line('M35 36l8 8')}`,
  bones: `${line('M13 35 35 13', 5, G)}<circle cx="9" cy="33" r="5" fill="${D}"/><circle cx="15" cy="39" r="5" fill="${D}"/><circle cx="33" cy="9" r="5" fill="${B}"/><circle cx="39" cy="15" r="5" fill="${B}"/>`,
  view: `<path fill="${D}" d="M2 24C8 14 15 9 24 9s16 5 22 15c-6 10-13 15-22 15S8 34 2 24z"/><circle cx="24" cy="24" r="10" fill="${G}"/><circle cx="24" cy="24" r="4.5" fill="${B}"/>`,
  picture: `<path fill="${D}" d="M4 7h40v34H4z"/><circle cx="33" cy="16" r="4" fill="${L}"/><path fill="${G}" d="M4 37l13-17 15 21H4z"/><path fill="${B}" d="M26 33l8-9 10 13v4H32z"/>`,
  phone: `<path fill="${D}" d="M11 3h26v42H11z"/><path fill="${G}" d="M15 8h18v13H15z"/><path fill="${B}" d="M15 21h18v13H15z"/>${line('M21 40h6')}`,
  play: `<path fill="${D}" d="M4 8h40v32H4z"/><path fill="${G}" d="M18 15l16 9-16 9z"/><path fill="${B}" d="M4 8h6v32H4zM38 8h6v32h-6z"/>`,
  convert: `<path fill="${G}" d="M4 12h26V5l14 11-14 11v-7H4z"/><path fill="${B}" d="M44 30H18v-6L4 34.500l14 10V38h26z"/>`,
  draw: `<path fill="${D}" d="M5 5h38v38H5z"/>${line('M11 34c8-22 14 4 26-20', 4, G)}<circle cx="11" cy="34" r="4" fill="${B}"/><circle cx="37" cy="14" r="4" fill="${B}"/>`,
  shirt: `<path fill="${G}" d="M15 5 3 13l5 10 5-2v23h22V21l5 2 5-10-12-8-9 6z"/><path fill="${D}" d="M15 5l9 6 9-6-4 11H19z"/><path fill="${B}" d="M18 24h12v11H18z"/>`,
};
const BY_TOOL = {
  'optimise-glb': 'optimise', 'asset-pipeline': 'optimise', 'ai-game-ready-optimiser': 'optimise',
  'reduce-polys': 'polys', retopolab: 'polys', 'generate-lods': 'layers', 'pack-pbr': 'layers', 'texture-rewrapper': 'layers',
  'fbx-retarget-animation': 'run', 'motion-forge': 'run', 'palm-bake': 'run', 'character-workshop': 'run',
  'character-equipment-animator': 'shield', 'glb-builder': 'blocks', 'model-splitter': 'blocks', 'small-physics-engine': 'blocks', 'isometric-world-animator': 'blocks', 'iso-scene-builder': 'blocks', 'model-to-iso-sprites': 'blocks',
  'texture-resizer': 'texture', 'compress-textures': 'texture', 'ktx2-texture-encoder': 'texture',
  'inspect-glb': 'inspect', 'asset-report': 'inspect', 'asset-compare': 'inspect', 'rig-inspector': 'bones', rigforge: 'bones',
  '3d-model-viewer': 'view', 'thumbnail-maker': 'picture', 'alpha-cutout': 'picture', 'image-to-vector': 'draw', 'line-studio': 'draw',
  'app-icon-generator': 'phone', 'xcassets-generator': 'phone', 'mobile-ready-checker': 'phone',
  'strip-animations': 'play', 'animation-optimiser': 'play', 'animation-inspector': 'play', 'convert-files': 'convert', 'merch-studio': 'shirt',
};
const BY_CATEGORY = { build: 'blocks', animation: 'run', optimise: 'optimise', inspect: 'inspect' };
export const toolIcon = (tool) => `<svg viewBox="0 0 48 48" width="42" height="42" aria-hidden="true" focusable="false">${ART[BY_TOOL[tool.id] ?? BY_CATEGORY[tool.category] ?? 'blocks']}</svg>`;
