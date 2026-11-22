// The print designs for Vault merch, as SVG strings, in the Vault's blue and gold (brand.json).
// Each layout is drawn in its own native size and scaled into the product's print file (lib/products.mjs), so
// the badge looks the same on a tee, a hoodie and a tote. Solid colours and hard edges print best; the only soft
// edges are the art's own alpha. Gold "metal" is a stepped gradient, never a glow.
//   designSvg(layout, { art, title, sub, W, H, brand }) -> '<svg …>'
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function designSvg(layout, { art, title = 'THE VAULT', sub = 'ASSET BENCH · THE VAULT', W, H, brand }) {
  const C = brand.colours;
  const font = brand.type.display;
  title = String(title).toUpperCase();
  sub = String(sub).toUpperCase();
  const metal = (id = 'metal') => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${brand.gradients['gold-metal'].map((c, i, l) => `<stop offset="${i / (l.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const type = (x, y, size, text, fill = 'url(#metal)', track = 0.12, weight = 900, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${font}" font-weight="${weight}" font-size="${size}" letter-spacing="${size * track}" fill="${fill}" stroke="${C['navy-950']}" stroke-width="${size * 0.06}" paint-order="stroke">${esc(text)}</text>`;
  const rays = (cx, cy, n, r, spread, fill, op) => [...Array(n)].map((_, i) => `<path transform="rotate(${(i * 360) / n} ${cx} ${cy})" d="M ${cx} ${cy} L ${cx - spread} ${cy - r} L ${cx + spread} ${cy - r} Z" fill="${fill}" opacity="${op}"/>`).join('');
  const star = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-24 6-6 24 0 6 6 0 24-6 6-24 0-6-6Z" fill="url(#metal)"/>`;
  const wrap = (vw, vh, body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid meet"><defs>${metal()}${defs}</defs>${body}</svg>`;
  const titleSize = (base, max = 10) => (title.length > max ? Math.round(base * (max / title.length) ** 0.6) : base);

  if (layout === 'badge') {
    const cx = 2250;
    return wrap(4500, 5400, `
      <circle cx="${cx}" cy="2050" r="2050" fill="${C['navy-900']}"/>
      <circle cx="${cx}" cy="2050" r="1990" fill="none" stroke="url(#metal)" stroke-width="70"/>
      <circle cx="${cx}" cy="2050" r="1540" fill="none" stroke="url(#metal)" stroke-width="40"/>
      <circle cx="${cx}" cy="2050" r="1480" fill="${C['royal-700']}"/>
      <g clip-path="url(#disc)">${rays(cx, 2050, 12, 1550, 260, C['royal-500'], 0.45)}
        <image href="${art}" x="${cx - 1300}" y="750" width="2600" height="2600" preserveAspectRatio="xMidYMid meet"/></g>
      <text font-family="${font}" font-weight="900" font-size="${titleSize(230, 14)}" letter-spacing="40" fill="url(#metal)"><textPath href="#arcTop" startOffset="50%" text-anchor="middle">${esc(title)}</textPath></text>
      <text font-family="${font}" font-weight="800" font-size="130" letter-spacing="34" fill="${C['gold-300']}"><textPath href="#arcBot" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">${esc(sub)}</textPath></text>
      ${star(cx - 1660, 2050, 5)}${star(cx + 1660, 2050, 5)}
      ${type(cx, 4700, 300, 'EST. 2026', C['gold-300'], 0.3)}`,
    `<clipPath id="disc"><circle cx="${cx}" cy="2050" r="1480"/></clipPath>
      <path id="arcTop" d="M ${cx - 1780} 2050 A 1780 1780 0 0 1 ${cx + 1780} 2050"/>
      <path id="arcBot" d="M ${cx - 1880} 2050 A 1880 1880 0 0 0 ${cx + 1880} 2050"/>`);
  }

  if (layout === 'stack') {
    const cx = 2250;
    return wrap(4500, 5400, `
      <path d="M ${cx} 200 L ${cx + 1900} 1400 L ${cx} 3400 L ${cx - 1900} 1400 Z" fill="${C['royal-700']}"/>
      <path d="M ${cx} 200 L ${cx + 1900} 1400 L ${cx} 3400 L ${cx - 1900} 1400 Z" fill="none" stroke="url(#metal)" stroke-width="60"/>
      <image href="${art}" x="${cx - 1500}" y="250" width="3000" height="3000" preserveAspectRatio="xMidYMid meet"/>
      <rect x="${cx - 2100}" y="3560" width="4200" height="24" fill="url(#metal)"/>
      ${type(cx, 4180, titleSize(560), title)}
      ${type(cx, 4560, 170, sub, C['gold-300'], 0.3)}
      <rect x="${cx - 2100}" y="4720" width="4200" height="24" fill="url(#metal)"/>`);
  }

  if (layout === 'poster') { // 3:4, fills the sheet
    const [vw, vh] = [5400, 7200], cx = vw / 2;
    return wrap(vw, vh, `
      <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
      <g opacity="0.9">${rays(cx, 3000, 24, 4200, 320, C['royal-500'], 0.18)}</g>
      <circle cx="${cx}" cy="3000" r="2350" fill="none" stroke="${C['gold-500']}" stroke-width="10" opacity="0.5"/>
      <circle cx="${cx}" cy="3000" r="2550" fill="none" stroke="${C['gold-500']}" stroke-width="4" opacity="0.35"/>
      <image href="${art}" x="${cx - 2300}" y="${3000 - 2300}" width="4600" height="4600" preserveAspectRatio="xMidYMid meet"/>
      <rect x="160" y="160" width="${vw - 320}" height="${vh - 320}" fill="none" stroke="url(#metal)" stroke-width="40"/>
      <rect x="230" y="230" width="${vw - 460}" height="${vh - 460}" fill="none" stroke="${C['gold-700']}" stroke-width="10"/>
      ${type(cx, 640, 150, 'ASSET BENCH · THE VAULT', C['gold-300'], 0.42, 800)}
      <rect x="${cx - 2200}" y="5720" width="4400" height="16" fill="url(#metal)"/>
      ${type(cx, 6300, titleSize(520, 12), title)}
      ${type(cx, 6660, 160, sub === 'ASSET BENCH · THE VAULT' ? 'COLLECTOR PRINT · NO. 001' : sub, C['gold-300'], 0.34, 800)}
      ${star(cx - 2400, 6200, 4)}${star(cx + 2400, 6200, 4)}`,
    `<radialGradient id="bg" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="${C['royal-700']}"/><stop offset="0.6" stop-color="${C['navy-900']}"/><stop offset="1" stop-color="${C['navy-950']}"/></radialGradient>`);
  }

  if (layout === 'wrap') { // mug: the art faces you, the title runs round both sides
    const [vw, vh] = [2700, 1100], cx = vw / 2;
    return wrap(vw, vh, `
      <rect width="${vw}" height="${vh}" fill="${C['navy-900']}"/>
      <rect y="0" width="${vw}" height="36" fill="url(#metal)"/><rect y="${vh - 36}" width="${vw}" height="36" fill="url(#metal)"/>
      <g clip-path="url(#mid)">${rays(cx, 560, 16, 900, 110, C['royal-500'], 0.3)}</g>
      <circle cx="${cx}" cy="550" r="430" fill="${C['royal-700']}" stroke="url(#metal)" stroke-width="26"/>
      <image href="${art}" x="${cx - 400}" y="150" width="800" height="800" preserveAspectRatio="xMidYMid meet"/>
      ${[cx - 870, cx + 870].map((x) => `${type(x, 560, titleSize(150, 9), title)}${type(x, 680, 52, 'ASSET BENCH · THE VAULT', C['gold-300'], 0.3, 800)}`).join('')}
      ${star(cx - 520, 550, 1.6)}${star(cx + 520, 550, 1.6)}`,
    `<clipPath id="mid"><circle cx="${cx}" cy="550" r="430"/></clipPath>`);
  }

  if (layout === 'cover') { // phone case back, 1:2; the camera sits top left, so the art sits lower
    const [vw, vh] = [1300, 2600], cx = vw / 2;
    return wrap(vw, vh, `
      <rect width="${vw}" height="${vh}" fill="url(#bg)"/>
      <g>${rays(cx, 1450, 20, 1500, 120, C['royal-500'], 0.22)}</g>
      <circle cx="${cx}" cy="1450" r="560" fill="none" stroke="url(#metal)" stroke-width="16"/>
      <image href="${art}" x="${cx - 600}" y="850" width="1200" height="1200" preserveAspectRatio="xMidYMid meet"/>
      ${type(cx, 2280, titleSize(120, 10), title)}
      ${type(cx, 2390, 40, 'ASSET BENCH · THE VAULT', C['gold-300'], 0.3, 800)}`,
    `<radialGradient id="bg" cx="50%" cy="56%" r="70%"><stop offset="0" stop-color="${C['royal-700']}"/><stop offset="1" stop-color="${C['navy-950']}"/></radialGradient>`);
  }

  if (layout === 'patch') { // cap front: an embroidered patch
    const [vw, vh] = [1800, 750];
    return wrap(vw, vh, `
      <rect x="20" y="20" width="${vw - 40}" height="${vh - 40}" rx="120" fill="${C['navy-900']}" stroke="url(#metal)" stroke-width="34"/>
      <rect x="62" y="62" width="${vw - 124}" height="${vh - 124}" rx="90" fill="none" stroke="${C['gold-700']}" stroke-width="8" stroke-dasharray="26 16"/>
      <circle cx="370" cy="375" r="250" fill="${C['royal-700']}"/>
      <image href="${art}" x="140" y="145" width="460" height="460" preserveAspectRatio="xMidYMid meet"/>
      ${type(1180, 400, titleSize(170, 9), title)}
      ${type(1180, 520, 54, 'THE VAULT', C['gold-300'], 0.4, 800)}`);
  }

  // sheet: kiss-cut stickers on a transparent sheet, each with a white die-cut border
  const [vw, vh] = [2550, 3300];
  const cut = 'filter="url(#diecut)"';
  return wrap(vw, vh, `
    <g ${cut}><image href="${art}" x="225" y="200" width="2100" height="1700" preserveAspectRatio="xMidYMid meet"/></g>
    <g ${cut}><circle cx="620" cy="2400" r="420" fill="${C['navy-900']}"/><circle cx="620" cy="2400" r="390" fill="none" stroke="url(#metal)" stroke-width="22"/>
      <image href="${art}" x="320" y="2100" width="600" height="600" preserveAspectRatio="xMidYMid meet"/></g>
    <g ${cut}><rect x="1160" y="2090" width="1200" height="300" rx="150" fill="${C['navy-900']}" stroke="url(#metal)" stroke-width="18"/>
      ${type(1760, 2290, titleSize(130, 9), title)}</g>
    <g ${cut}><rect x="1260" y="2530" width="1000" height="230" rx="40" fill="url(#metal)"/>
      ${type(1760, 2690, 96, 'THE VAULT', C['navy-900'], 0.3, 900).replace(/stroke-width="[^"]+"/, 'stroke-width="0"')}</g>
    <g ${cut}>${star(1450, 3000, 7)}</g>
    <g ${cut}>${star(1900, 3010, 5)}</g>
    <g ${cut}><circle cx="2250" cy="2980" r="150" fill="${C['royal-500']}"/>${type(2250, 3020, 110, '★', C['gold-300'], 0, 900)}</g>`,
  `<filter id="diecut" x="-10%" y="-10%" width="120%" height="120%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="34" result="grow"/>
      <feFlood flood-color="#ffffff"/><feComposite in2="grow" operator="in" result="border"/>
      <feMerge><feMergeNode in="border"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>`);
}
