// The Vault's merch products: what each one is, its print file, the designs it takes and its colours.
// Plain data (no browser), so Habitat's Vault Artist can read it for his Templates tab and form.
//   print   the print file the shop needs, px at 300 dpi (PNG, transparent unless the layout fills it)
//   layouts the print designs that suit it (lib/design.mjs)
//   colours the product colours the mockup can show (the print file doesn't change)
//   sub     the Vault page's Merch type it is filed under; kind = the MERCH `kind` line
export const PRODUCTS = {
  tee: {
    name: 'T-shirt', kind: 'T-shirt', sub: 'T-shirts', icon: '👕',
    print: [4500, 5400], inches: '15 × 18 in', method: 'DTG print, front',
    layouts: ['badge', 'stack'],
    colours: { navy: '#111c31', black: '#0b0b0d', royal: '#1d3b8b', sand: '#e9dcc3', white: '#f4f5f7', heather: '#8d939c' },
  },
  hoodie: {
    name: 'Hoodie', kind: 'Hoodie', sub: 'Hoodies', icon: '🧥',
    print: [4200, 4200], inches: '14 × 14 in', method: 'DTG print, chest',
    layouts: ['badge', 'stack'],
    colours: { navy: '#111c31', black: '#0b0b0d', royal: '#1d3b8b', heather: '#8d939c', forest: '#1f3a2b' },
  },
  mug: {
    name: 'Mug', kind: 'Mug', sub: 'Mugs', icon: '☕',
    print: [2700, 1100], inches: '9 × 3.7 in wrap', method: 'Sublimation, full wrap (11 oz)',
    layouts: ['wrap'],
    colours: { white: '#f6f6f4', black: '#121214', navy: '#111c31' },
  },
  poster: {
    name: 'Art print', kind: 'Art print', sub: 'Art prints & posters', icon: '🖼',
    print: [5400, 7200], inches: '18 × 24 in', method: 'Giclée on matte paper',
    layouts: ['poster'],
    colours: { black: '#141416', oak: '#b88a57', white: '#f1f1ee', gold: '#c9982e' },
  },
  stickers: {
    name: 'Sticker sheet', kind: 'Sticker sheet', sub: 'Sticker sheets', icon: '✨',
    print: [2550, 3300], inches: '8.5 × 11 in', method: 'Kiss-cut vinyl, white border',
    layouts: ['sheet'],
    colours: { white: '#f7f7f5', holo: '#d9e4ff' },
  },
  tote: {
    name: 'Tote bag', kind: 'Tote bag', sub: 'Tote bags', icon: '👜',
    print: [3600, 3600], inches: '12 × 12 in', method: 'DTG print, one side',
    layouts: ['badge', 'stack'],
    colours: { natural: '#e8dcc2', black: '#151517', navy: '#14203a' },
  },
  phone: {
    name: 'Phone case', kind: 'Phone case', sub: 'Phone cases', icon: '📱',
    print: [1300, 2600], inches: 'tough case, full back', method: 'Full-wrap print',
    layouts: ['cover'],
    colours: { gloss: '#0a1120', matte: '#121826' },
  },
  cap: {
    name: 'Cap', kind: 'Cap', sub: 'Caps', icon: '🧢',
    print: [1800, 750], inches: '6 × 2.5 in patch', method: 'Embroidered front patch',
    layouts: ['patch'],
    colours: { navy: '#111c31', black: '#0b0b0d', sand: '#d9c9a6', white: '#eeeeea' },
  },
};

export const LAYOUT_NAMES = {
  badge: 'Badge · round gold emblem', stack: 'Stack · art over lettering', wrap: 'Wrap · all round the mug',
  poster: 'Poster · full bleed, framed', sheet: 'Sheet · die-cut stickers', cover: 'Cover · full back', patch: 'Patch · embroidered front',
};

/** The merch id the files are saved under: tee-drone-hangar, mug-garden-coin… */
export const merchId = (product, art) => `${product}-${String(art).split(/[\\/]/).pop().replace(/\.\w+$/, '')}`;
