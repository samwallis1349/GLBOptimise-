// Generate 10 bespoke T-shirt graphic vector illustrations (.svg) + Vault previews + photorealistic studio T-shirt mockups
// with real fabric displacement mapping, cotton weave lighting, and woven neck labels.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ROOT, launch, save, dataUrl } from './lib/browser.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Ensure studio blank T-shirt photographs are stored in public/vault/merch/blanks/
const BLANKS_DIR = resolve(ROOT, 'public/vault/merch/blanks');
await mkdir(BLANKS_DIR, { recursive: true });

const ARTIFACT_BLANKS = {
  navy: 'C:/Users/samwa/.gemini/antigravity/brain/69be46ca-8ec5-4cc3-be3c-b77095b8a144/tshirt_mockup_dark_navy_1794945623612.jpg',
  sand: 'C:/Users/samwa/.gemini/antigravity/brain/69be46ca-8ec5-4cc3-be3c-b77095b8a144/tshirt_mockup_vintage_sand_1794945661586.jpg',
  forest: 'C:/Users/samwa/.gemini/antigravity/brain/69be46ca-8ec5-4cc3-be3c-b77095b8a144/tshirt_mockup_deep_forest_1794945644168.jpg',
};

const BLANK_PATHS = {};
for (const [key, src] of Object.entries(ARTIFACT_BLANKS)) {
  const dest = resolve(BLANKS_DIR, `tee-blank-${key}.webp`);
  if (existsSync(src)) {
    await sharp(src).resize(1400, 1400, { fit: 'cover' }).webp({ quality: 92 }).toFile(dest);
  }
  BLANK_PATHS[key] = await dataUrl(dest);
}

const SHARED_DEFS = `
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#fff3c4"/>
    <stop offset="35%" stop-color="#ffd36b"/>
    <stop offset="70%" stop-color="#e8a917"/>
    <stop offset="100%" stop-color="#9e6b0b"/>
  </linearGradient>
  <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#ffe7a3"/>
    <stop offset="50%" stop-color="#d4942a"/>
    <stop offset="100%" stop-color="#7c4f0c"/>
  </linearGradient>
  <linearGradient id="teal" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#7ef7f0"/>
    <stop offset="50%" stop-color="#14b8a6"/>
    <stop offset="100%" stop-color="#0d5c63"/>
  </linearGradient>
  <linearGradient id="cyber" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#ff5e7e"/>
    <stop offset="50%" stop-color="#e63946"/>
    <stop offset="100%" stop-color="#7a1021"/>
  </linearGradient>
  <linearGradient id="emerald" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#d9f99d"/>
    <stop offset="50%" stop-color="#84cc16"/>
    <stop offset="100%" stop-color="#365314"/>
  </linearGradient>
  <linearGradient id="royal" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#93c5fd"/>
    <stop offset="50%" stop-color="#2563eb"/>
    <stop offset="100%" stop-color="#172554"/>
  </linearGradient>
  <linearGradient id="sunset" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#fde047"/>
    <stop offset="45%" stop-color="#f97316"/>
    <stop offset="100%" stop-color="#be123c"/>
  </linearGradient>
  <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#ffffff"/>
    <stop offset="48%" stop-color="#cbd5e1"/>
    <stop offset="52%" stop-color="#475569"/>
    <stop offset="100%" stop-color="#f1f5f9"/>
  </linearGradient>
`;

const rays = (cx, cy, count, r0, r1, spread, fill, opacity = 0.25) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i * 360) / count;
    return `<polygon transform="rotate(${a} ${cx} ${cy})" points="${cx},${cy - r0} ${cx - spread},${cy - r1} ${cx + spread},${cy - r1}" fill="${fill}" opacity="${opacity}"/>`;
  }).join('');

const gearTeeth = (cx, cy, count, rInner, rOuter, w, fill) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i * 360) / count;
    return `<rect transform="rotate(${a} ${cx} ${cy})" x="${cx - w / 2}" y="${cy - rOuter}" width="${w}" height="${rOuter - rInner + 8}" rx="4" fill="${fill}"/>`;
  }).join('');

const star4 = (x, y, s, fill = 'url(#gold)') =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-20 L5-5 L20 0 L5 5 L0 20 L-5 5 L-20 0 L-5-5 Z" fill="${fill}"/>`;

const wrapSvg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1080" width="900" height="1080"><defs>${SHARED_DEFS}</defs>${body}</svg>`;

export const TEE_VECTORS = [
  // 1. Brass Knight: Clockwork Vanguard
  {
    id: 'tee-vec-brass-vanguard',
    title: 'Clockwork Vanguard',
    blank: 'navy',
    svg: wrapSvg(`
      ${gearTeeth(450, 440, 16, 300, 348, 36, 'url(#brass)')}
      <circle cx="450" cy="440" r="308" fill="#091224" stroke="url(#gold)" stroke-width="14"/>
      <circle cx="450" cy="440" r="276" fill="none" stroke="#14b8a6" stroke-width="4" stroke-dasharray="16 10"/>
      ${rays(450, 440, 18, 40, 268, 18, '#14b8a6', 0.16)}
      <g stroke="#060a13" stroke-width="6" stroke-linejoin="round">
        <g transform="rotate(-38 450 440)">
          <polygon points="450,70 468,140 462,640 438,640 432,140" fill="url(#chrome)"/>
          <rect x="370" y="630" width="160" height="24" rx="8" fill="url(#gold)"/>
          <rect x="436" y="654" width="28" height="90" rx="6" fill="#7c2d12"/>
          <circle cx="450" cy="756" r="22" fill="url(#gold)"/>
        </g>
        <g transform="rotate(38 450 440)">
          <polygon points="450,70 468,140 462,640 438,640 432,140" fill="url(#chrome)"/>
          <rect x="370" y="630" width="160" height="24" rx="8" fill="url(#gold)"/>
          <rect x="436" y="654" width="28" height="90" rx="6" fill="#7c2d12"/>
          <circle cx="450" cy="756" r="22" fill="url(#gold)"/>
        </g>
      </g>
      <path d="M230,520 Q260,360 450,360 Q640,360 670,520 L620,665 Q450,715 280,665 Z" fill="url(#teal)" stroke="#060a13" stroke-width="10"/>
      <path d="M205,495 Q255,410 345,445 L320,555 Q235,550 205,495 Z" fill="url(#brass)" stroke="#060a13" stroke-width="9"/>
      <path d="M695,495 Q645,410 555,445 L580,555 Q665,550 695,495 Z" fill="url(#brass)" stroke="#060a13" stroke-width="9"/>
      <path d="M450,150 L472,210 L428,210 Z" fill="url(#gold)" stroke="#060a13" stroke-width="8"/>
      <path d="M295,380 C295,240 360,200 450,200 C540,200 605,240 605,380 L612,505 C612,565 540,605 450,605 C360,605 288,565 288,505 Z" fill="url(#brass)" stroke="#060a13" stroke-width="12"/>
      <path d="M450,202 L450,355" stroke="#fff3c4" stroke-width="8" stroke-linecap="round"/>
      <rect x="322" y="348" width="256" height="96" rx="44" fill="#050b16" stroke="url(#gold)" stroke-width="8"/>
      <ellipse cx="392" cy="396" rx="34" ry="26" fill="#7ef7f0"/>
      <ellipse cx="392" cy="396" rx="18" ry="14" fill="#ffffff"/>
      <ellipse cx="508" cy="396" rx="34" ry="26" fill="#7ef7f0"/>
      <ellipse cx="508" cy="396" rx="18" ry="14" fill="#ffffff"/>
      <g stroke="#060a13" stroke-width="7" stroke-linecap="round">
        <line x1="370" y1="490" x2="370" y2="555"/><line x1="410" y1="495" x2="410" y2="565"/>
        <line x1="450" y1="498" x2="450" y2="570"/><line x1="490" y1="495" x2="490" y2="565"/>
        <line x1="530" y1="490" x2="530" y2="555"/>
      </g>
      <path d="M130,740 L770,740 L740,835 L160,835 Z" fill="#091224" stroke="url(#gold)" stroke-width="10"/>
      <text x="450" y="804" text-anchor="middle" font-family="Inter, Impact, sans-serif" font-weight="900" font-size="48" letter-spacing="6" fill="url(#gold)">CLOCKWORK VANGUARD</text>
      <text x="450" y="910" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="72" letter-spacing="10" fill="#ffffff" stroke="#060a13" stroke-width="10" paint-order="stroke">BRASS KNIGHT</text>
      <text x="450" y="968" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="26" letter-spacing="10" fill="#7ef7f0">ASSET BENCH · 24-BONE AUTOMATON</text>
      ${star4(150, 890, 1.4)}${star4(750, 890, 1.4)}
    `),
  },

  // 2. Orbital Drone Corps · Sector 07
  {
    id: 'tee-vec-drone-corps',
    title: 'Orbital Drone Corps',
    blank: 'navy',
    svg: wrapSvg(`
      <polygon points="450,60 790,255 790,645 450,840 110,645 110,255" fill="#081121" stroke="url(#teal)" stroke-width="12"/>
      <polygon points="450,92 762,272 762,628 450,808 138,628 138,272" fill="none" stroke="url(#gold)" stroke-width="4" stroke-dasharray="22 12"/>
      ${rays(450, 450, 24, 80, 340, 12, '#2563eb', 0.22)}
      <circle cx="450" cy="450" r="210" fill="#0d1f3c" stroke="#38bdf8" stroke-width="5"/>
      <ellipse cx="450" cy="450" rx="210" ry="78" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.65"/>
      <ellipse cx="450" cy="450" rx="78" ry="210" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.65"/>
      <line x1="240" y1="450" x2="660" y2="450" stroke="#38bdf8" stroke-width="3" opacity="0.65"/>
      <g stroke="#060a13" stroke-width="8" stroke-linejoin="round">
        <line x1="250" y1="290" x2="650" y2="610" stroke="url(#chrome)" stroke-width="22"/>
        <line x1="650" y1="290" x2="250" y2="610" stroke="url(#chrome)" stroke-width="22"/>
        ${[[240, 280], [660, 280], [240, 620], [660, 620]].map(([x, y]) => `
          <circle cx="${x}" cy="${y}" r="74" fill="#091224" stroke="url(#gold)" stroke-width="10"/>
          <circle cx="${x}" cy="${y}" r="54" fill="none" stroke="#7ef7f0" stroke-width="5" stroke-dasharray="24 14"/>
          <circle cx="${x}" cy="${y}" r="20" fill="url(#cyber)"/>
        `).join('')}
        <polygon points="450,310 560,390 530,560 370,560 340,390" fill="url(#cyber)"/>
        <polygon points="450,340 520,395 500,520 400,520 380,395" fill="#1e293b"/>
        <circle cx="450" cy="445" r="42" fill="url(#teal)"/>
        <circle cx="450" cy="445" r="18" fill="#ffffff"/>
      </g>
      <path d="M180,150 L130,150 L130,210 M720,150 L770,150 L770,210" fill="none" stroke="url(#gold)" stroke-width="8"/>
      <text x="450" y="918" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="68" letter-spacing="8" fill="#ffffff" stroke="#060a13" stroke-width="10" paint-order="stroke">DRONE PORT · 07</text>
      <text x="450" y="976" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="28" letter-spacing="12" fill="url(#gold)">AUTONOMOUS ORBITAL LOGISTICS</text>
      <rect x="200" y="1002" width="500" height="6" fill="url(#teal)"/>
    `),
  },

  // 3. Greenfolk Botanical Guild
  {
    id: 'tee-vec-greenfolk-guild',
    title: 'Greenfolk Guild',
    blank: 'forest',
    svg: wrapSvg(`
      <path d="M190,770 L190,390 A260,260 0 0,1 710,390 L710,770 Z" fill="#071a12" stroke="url(#gold)" stroke-width="14"/>
      <path d="M216,746 L216,390 A234,234 0 0,1 684,390 L684,746 Z" fill="none" stroke="#84cc16" stroke-width="4" stroke-dasharray="12 10"/>
      ${rays(450, 380, 20, 30, 230, 14, '#84cc16', 0.18)}
      <circle cx="450" cy="260" r="64" fill="url(#gold)"/>
      <path d="M320,220 A42,42 0 1,0 320,300 A32,32 0 1,1 320,220 Z" fill="#fff3c4"/>
      ${star4(585, 255, 1.1)}
      <g stroke="#05130d" stroke-width="9" stroke-linejoin="round">
        <polygon points="310,560 590,560 545,715 355,715" fill="#d97706"/>
        <rect x="290" y="520" width="320" height="46" rx="12" fill="#f59e0b"/>
        <path d="M350,620 L400,660 L450,620 L500,660 L550,620" fill="none" stroke="url(#gold)" stroke-width="8"/>
        <path d="M450,520 L450,270" stroke="url(#emerald)" stroke-width="18" stroke-linecap="round"/>
        <path d="M450,470 C340,460 260,390 280,310 C360,310 430,380 450,470 Z" fill="url(#emerald)"/>
        <path d="M450,470 C560,460 640,390 620,310 C540,310 470,380 450,470 Z" fill="url(#emerald)"/>
        <path d="M450,380 C365,360 315,295 335,230 C400,240 440,305 450,380 Z" fill="#a3e635"/>
        <path d="M450,380 C535,360 585,295 565,230 C500,240 460,305 450,380 Z" fill="#a3e635"/>
        <path d="M450,310 C415,260 415,200 450,155 C485,200 485,260 450,310 Z" fill="#ecfccb"/>
      </g>
      <circle cx="275" cy="645" r="42" fill="url(#gold)" stroke="#05130d" stroke-width="7"/>
      <circle cx="625" cy="645" r="42" fill="url(#gold)" stroke="#05130d" stroke-width="7"/>
      <text x="450" y="868" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="72" letter-spacing="8" fill="url(#gold)" stroke="#05130d" stroke-width="10" paint-order="stroke">GREENFOLK</text>
      <text x="450" y="932" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="30" letter-spacing="12" fill="#d9f99d" stroke="#05130d" stroke-width="6" paint-order="stroke">BOTANICAL MERCHANTS GUILD</text>
      <text x="450" y="984" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="22" letter-spacing="8" fill="#a3e635">CULTIVATE · HARVEST · PROSPER</text>
    `),
  },

  // 4. Outpost 99 · Wasteland Nomad
  {
    id: 'tee-vec-wasteland-nomad',
    title: 'Wasteland Outpost 99',
    blank: 'sand',
    svg: wrapSvg(`
      <polygon points="310,70 590,70 790,270 790,550 590,750 310,750 110,550 110,270" fill="#18120b" stroke="url(#sunset)" stroke-width="14"/>
      ${rays(450, 410, 16, 60, 310, 22, '#f97316', 0.25)}
      <circle cx="450" cy="390" r="215" fill="url(#sunset)"/>
      <g fill="#18120b">
        <rect x="220" y="450" width="460" height="14"/>
        <rect x="220" y="485" width="460" height="18"/>
        <rect x="220" y="525" width="460" height="24"/>
        <rect x="220" y="570" width="460" height="30"/>
      </g>
      <g stroke="#18120b" stroke-width="10" fill="url(#chrome)">
        <rect transform="rotate(-42 450 420)" x="424" y="130" width="52" height="580" rx="18"/>
        <rect transform="rotate(42 450 420)" x="424" y="130" width="52" height="580" rx="18"/>
      </g>
      <g stroke="#18120b" stroke-width="10" stroke-linejoin="round">
        <path d="M310,360 C310,230 375,190 450,190 C525,190 590,230 590,360 L575,495 L450,595 L325,495 Z" fill="#f8fafc"/>
        <circle cx="382" cy="375" r="52" fill="#0f172a" stroke="url(#gold)" stroke-width="10"/>
        <circle cx="382" cy="375" r="28" fill="#ef4444"/>
        <circle cx="518" cy="375" r="52" fill="#0f172a" stroke="url(#gold)" stroke-width="10"/>
        <circle cx="518" cy="375" r="28" fill="#ef4444"/>
        <polygon points="450,435 535,515 495,605 405,605 365,515" fill="#334155"/>
        <circle cx="330" cy="545" r="54" fill="url(#sunset)"/>
        <circle cx="330" cy="545" r="26" fill="#18120b"/>
        <circle cx="570" cy="545" r="54" fill="url(#sunset)"/>
        <circle cx="570" cy="545" r="26" fill="#18120b"/>
      </g>
      <rect x="130" y="790" width="640" height="36" fill="url(#sunset)" stroke="#18120b" stroke-width="6"/>
      <text x="450" y="915" text-anchor="middle" font-family="Inter, Impact, sans-serif" font-weight="900" font-size="80" letter-spacing="8" fill="#18120b" stroke="#fde047" stroke-width="8" paint-order="stroke">OUTPOST 99</text>
      <text x="450" y="975" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="30" letter-spacing="11" fill="#7c2d12">WASTELAND SURVIVAL DIVISION</text>
    `),
  },

  // 5. 26.6° Isometric Architect
  {
    id: 'tee-vec-iso-architect',
    title: 'Isometric Architect',
    blank: 'navy',
    svg: wrapSvg(`
      <circle cx="450" cy="430" r="330" fill="#070d19" stroke="url(#gold)" stroke-width="10"/>
      <circle cx="450" cy="430" r="302" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="6 12"/>
      <g stroke="#1e3a8a" stroke-width="3" opacity="0.75">
        ${[-3, -2, -1, 0, 1, 2, 3].map((k) => `
          <line x1="170" y1="${430 + k * 55 - 140}" x2="730" y2="${430 + k * 55 + 140}"/>
          <line x1="170" y1="${430 + k * 55 + 140}" x2="730" y2="${430 + k * 55 - 140}"/>
        `).join('')}
      </g>
      <g stroke="#060a13" stroke-width="8" stroke-linejoin="round">
        <polygon points="450,150 690,270 450,390 210,270" fill="url(#gold)"/>
        <polygon points="210,270 450,390 450,670 210,550" fill="url(#royal)"/>
        <polygon points="690,270 690,550 450,670 450,390" fill="#0f296b"/>
        <polygon points="450,240 590,310 450,380 310,310" fill="#091224"/>
        <polygon points="310,310 450,380 450,550 310,480" fill="url(#teal)"/>
        <polygon points="590,310 590,480 450,550 450,380" fill="#0d9488"/>
        <polygon points="450,190 505,365 450,395 395,365" fill="#fff3c4"/>
        <polygon points="450,190 505,365 450,395" fill="url(#gold)"/>
      </g>
      <rect x="290" y="715" width="320" height="58" rx="29" fill="#091224" stroke="url(#teal)" stroke-width="6"/>
      <text x="450" y="754" text-anchor="middle" font-family="Inter, monospace" font-weight="900" font-size="30" letter-spacing="4" fill="#7ef7f0">26.6° · 2:1 PIXEL ISO</text>
      <text x="450" y="882" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="64" letter-spacing="7" fill="#ffffff" stroke="#060a13" stroke-width="10" paint-order="stroke">ISO ARCHITECT</text>
      <text x="450" y="945" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="27" letter-spacing="11" fill="url(#gold)">DRAWN AT YOUR GAME'S ANGLE</text>
    `),
  },

  // 6. Low-Poly Alchemist · 1 Draw Call
  {
    id: 'tee-vec-poly-alchemist',
    title: 'Low-Poly Alchemist',
    blank: 'navy',
    svg: wrapSvg(`
      <circle cx="450" cy="450" r="320" fill="#090d18" stroke="url(#gold)" stroke-width="8"/>
      <polygon points="450,85 805,685 95,685" fill="none" stroke="url(#teal)" stroke-width="10" stroke-linejoin="round"/>
      <polygon points="450,765 805,215 95,215" fill="none" stroke="url(#cyber)" stroke-width="6" stroke-dasharray="16 10" stroke-linejoin="round"/>
      <g stroke="#060a13" stroke-width="7" stroke-linejoin="round">
        <polygon points="450,155 610,275 450,335" fill="#7ef7f0"/>
        <polygon points="450,155 290,275 450,335" fill="#2dd4bf"/>
        <polygon points="290,275 235,465 365,455 450,335" fill="#0d9488"/>
        <polygon points="610,275 665,465 535,455 450,335" fill="#14b8a6"/>
        <polygon points="450,335 535,455 450,565 365,455" fill="url(#gold)"/>
        <polygon points="235,465 365,455 450,565 330,625" fill="#1d4ed8"/>
        <polygon points="665,465 535,455 450,565 570,625" fill="#1e40af"/>
        <polygon points="330,625 450,565 570,625 450,705" fill="#172554"/>
      </g>
      ${[[450, 155], [610, 275], [290, 275], [450, 335], [235, 465], [665, 465], [365, 455], [535, 455], [450, 565], [450, 705]].map(([x, y]) => `
        <circle cx="${x}" cy="${y}" r="11" fill="#fff3c4" stroke="#060a13" stroke-width="4"/>
      `).join('')}
      <text x="450" y="885" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="62" letter-spacing="6" fill="url(#gold)" stroke="#060a13" stroke-width="10" paint-order="stroke">POLY ALCHEMIST</text>
      <text x="450" y="948" text-anchor="middle" font-family="Inter, monospace" font-weight="800" font-size="28" letter-spacing="9" fill="#7ef7f0">1 DRAW CALL · CLEAN TOPOLOGY</text>
    `),
  },

  // 7. Neo-Kyoto Cybernetic Oni
  {
    id: 'tee-vec-cyber-ronin',
    title: 'Cybernetic Ronin',
    blank: 'navy',
    svg: wrapSvg(`
      <circle cx="450" cy="420" r="300" fill="url(#cyber)"/>
      <circle cx="450" cy="420" r="326" fill="none" stroke="url(#gold)" stroke-width="6"/>
      <g stroke="#060a13" stroke-width="8">
        <polygon transform="rotate(-35 450 420)" points="442,40 458,40 462,780 438,780" fill="url(#chrome)"/>
        <polygon transform="rotate(35 450 420)" points="442,40 458,40 462,780 438,780" fill="url(#chrome)"/>
      </g>
      <g stroke="#060a13" stroke-width="10" stroke-linejoin="round">
        <path d="M290,260 C230,150 250,90 325,70 C315,145 340,195 375,235 Z" fill="url(#gold)"/>
        <path d="M610,260 C670,150 650,90 575,70 C585,145 560,195 525,235 Z" fill="url(#gold)"/>
        <polygon points="450,200 620,265 640,445 555,630 450,685 345,630 260,445 280,265" fill="#0f172a"/>
        <polygon points="450,225 585,285 550,430 450,470 350,430 315,285" fill="#1e293b"/>
        <polygon points="315,365 425,395 410,435 305,405" fill="#7ef7f0"/>
        <polygon points="585,365 475,395 490,435 595,405" fill="#7ef7f0"/>
        <polygon points="310,490 590,490 545,635 450,675 355,635" fill="url(#brass)"/>
        <polygon points="325,535 365,455 395,535" fill="#ffffff"/>
        <polygon points="575,535 535,455 505,535" fill="#ffffff"/>
        <polygon points="410,535 450,595 490,535" fill="#060a13"/>
      </g>
      <text x="450" y="865" text-anchor="middle" font-family="Inter, Impact, sans-serif" font-weight="900" font-size="78" letter-spacing="10" fill="#ffffff" stroke="#060a13" stroke-width="10" paint-order="stroke">CYBER RONIN</text>
      <text x="450" y="930" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="28" letter-spacing="14" fill="#ff5e7e">NEO-KYOTO · MECHA FOUNDRY</text>
    `),
  },

  // 8. Abyssal Kraken · Nautical Cartography
  {
    id: 'tee-vec-abyssal-kraken',
    title: 'Abyssal Cartography',
    blank: 'sand',
    svg: wrapSvg(`
      <circle cx="450" cy="435" r="325" fill="#061024" stroke="url(#gold)" stroke-width="14"/>
      <circle cx="450" cy="435" r="292" fill="none" stroke="url(#gold)" stroke-width="4" stroke-dasharray="10 10"/>
      ${rays(450, 435, 16, 50, 285, 18, '#1e3a8a', 0.5)}
      <g stroke="#060a13" stroke-width="6">
        <polygon points="450,115 495,390 770,435 495,480 450,755 405,480 130,435 405,390" fill="url(#gold)"/>
        <polygon points="235,220 420,405 665,220 480,405 665,650 480,465 235,650 420,465" fill="url(#teal)"/>
      </g>
      <g fill="url(#cyber)" stroke="#060a13" stroke-width="9" stroke-linejoin="round">
        <path d="M350,690 C190,640 155,440 255,310 C295,260 355,280 335,340 C295,420 335,540 425,585 Z"/>
        <path d="M550,690 C710,640 745,440 645,310 C605,260 545,280 565,340 C605,420 565,540 475,585 Z"/>
        <path d="M400,720 C290,710 230,590 295,490 C325,445 375,480 355,530 C335,580 385,640 450,645 Z"/>
        <path d="M500,720 C610,710 670,590 605,490 C575,445 525,480 545,530 C565,580 515,640 450,645 Z"/>
      </g>
      <circle cx="450" cy="435" r="95" fill="#091224" stroke="url(#gold)" stroke-width="10"/>
      <path d="M450,365 L450,495 M410,395 L490,395 M390,465 Q450,525 510,465" fill="none" stroke="url(#gold)" stroke-width="14" stroke-linecap="round"/>
      <text x="450" y="875" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="64" letter-spacing="7" fill="#061024" stroke="url(#gold)" stroke-width="8" paint-order="stroke">SEA OF SHARDS</text>
      <text x="450" y="940" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="28" letter-spacing="11" fill="#0d5c63">ABYSSAL CARTOGRAPHY · EXPEDITION</text>
    `),
  },

  // 9. 1986 Synthwave Mecha Overdrive
  {
    id: 'tee-vec-arcade-overdrive',
    title: 'Arcade Overdrive',
    blank: 'navy',
    svg: wrapSvg(`
      <circle cx="450" cy="370" r="265" fill="url(#sunset)"/>
      <g fill="#07070b">
        <rect x="170" y="410" width="560" height="12"/>
        <rect x="170" y="445" width="560" height="18"/>
        <rect x="170" y="488" width="560" height="24"/>
        <rect x="170" y="540" width="560" height="32"/>
        <rect x="170" y="600" width="560" height="40"/>
      </g>
      <polygon points="90,740 810,740 650,550 250,550" fill="#090d1f" stroke="#7ef7f0" stroke-width="6"/>
      <g stroke="#ec4899" stroke-width="4" opacity="0.85">
        <line x1="450" y1="550" x2="450" y2="740"/>
        <line x1="380" y1="550" x2="270" y2="740"/>
        <line x1="310" y1="550" x2="130" y2="740"/>
        <line x1="520" y1="550" x2="630" y2="740"/>
        <line x1="590" y1="550" x2="770" y2="740"/>
        <line x1="215" y1="595" x2="685" y2="595"/>
        <line x1="170" y1="645" x2="730" y2="645"/>
        <line x1="125" y1="695" x2="775" y2="695"/>
      </g>
      <g stroke="#060a13" stroke-width="8" stroke-linejoin="round">
        <polygon points="450,120 515,430 785,545 535,535 495,620 450,575 405,620 365,535 115,545 385,430" fill="url(#chrome)"/>
        <polygon points="450,180 485,435 450,515 415,435" fill="url(#royal)"/>
        <polygon points="450,255 472,395 450,435 428,395" fill="#7ef7f0"/>
        <circle cx="395" cy="565" r="22" fill="#fde047"/>
        <circle cx="505" cy="565" r="22" fill="#fde047"/>
      </g>
      <text x="450" y="868" text-anchor="middle" font-family="Inter, Impact, sans-serif" font-weight="900" font-size="72" letter-spacing="8" fill="url(#chrome)" stroke="#060a13" stroke-width="10" paint-order="stroke">OVERDRIVE '86</text>
      <text x="450" y="932" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="30" letter-spacing="12" fill="#f97316">INSERT COIN · HIGH SCORE CLUB</text>
    `),
  },

  // 10. The Sovereign Vault · Master Key Crest
  {
    id: 'tee-vec-sovereign-vault',
    title: 'The Sovereign Vault',
    blank: 'forest',
    svg: wrapSvg(`
      ${rays(450, 430, 24, 60, 355, 16, 'url(#gold)', 0.32)}
      <path d="M210,160 L690,160 L690,455 C690,630 575,735 450,790 C325,735 210,630 210,455 Z" fill="#091224" stroke="url(#gold)" stroke-width="16" stroke-linejoin="round"/>
      <path d="M240,190 L660,190 L660,450 C660,602 560,695 450,746 C340,695 240,602 240,450 Z" fill="#13265c" stroke="url(#gold)" stroke-width="5"/>
      <g fill="url(#gold)" stroke="#060a13" stroke-width="7" stroke-linejoin="round">
        <path d="M210,330 L85,230 L125,315 L70,335 L140,395 L95,430 L210,465 Z"/>
        <path d="M690,330 L815,230 L775,315 L830,335 L760,395 L805,430 L690,465 Z"/>
      </g>
      <g stroke="#060a13" stroke-width="9" stroke-linejoin="round">
        <circle cx="450" cy="315" r="92" fill="url(#gold)"/>
        <circle cx="450" cy="315" r="46" fill="#091224"/>
        <polygon points="450,275 485,315 450,355 415,315" fill="#7ef7f0"/>
        <rect x="430" y="405" width="40" height="275" rx="10" fill="url(#gold)"/>
        <rect x="470" y="545" width="68" height="32" rx="6" fill="url(#gold)"/>
        <rect x="470" y="605" width="52" height="32" rx="6" fill="url(#gold)"/>
        <rect x="362" y="575" width="68" height="32" rx="6" fill="url(#gold)"/>
      </g>
      ${star4(325, 315, 1.3)}${star4(575, 315, 1.3)}
      <text x="450" y="885" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="70" letter-spacing="10" fill="url(#gold)" stroke="#060a13" stroke-width="10" paint-order="stroke">THE VAULT</text>
      <text x="450" y="948" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="28" letter-spacing="14" fill="#ffffff" stroke="#060a13" stroke-width="6" paint-order="stroke">ASSET BENCH · FOUNDERS EDITION</text>
    `),
  },
];

const vecDir = resolve(ROOT, 'public/vault/tee-vectors');
await mkdir(vecDir, { recursive: true });

for (const item of TEE_VECTORS) {
  const svgPath = resolve(vecDir, `${item.id}.svg`);
  await writeFile(svgPath, item.svg, 'utf8');
  console.log(`Saved pure SVG vector: public/vault/tee-vectors/${item.id}.svg`);
}

const { browser, page } = await launch({ width: 1400, height: 1400 });

for (const item of TEE_VECTORS) {
  const blankUrl = BLANK_PATHS[item.blank] || BLANK_PATHS.navy;
  const isLightShirt = item.blank === 'sand';

  const out = await page.evaluate(async ({ svg, blankUrl, isLightShirt }) => {
    const loadImg = (src) => new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = src;
    });

    const [artImg, shirtImg] = await Promise.all([
      loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)),
      loadImg(blankUrl),
    ]);

    // 1. Standalone graphic preview on dark navy studio card (1400 & 560)
    const makeArtCard = (size) => {
      const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      const rg = g.createRadialGradient(size * 0.5, size * 0.42, size * 0.05, size * 0.5, size * 0.5, size * 0.72);
      rg.addColorStop(0, '#132342');
      rg.addColorStop(0.6, '#091224');
      rg.addColorStop(1, '#050811');
      g.fillStyle = rg;
      g.fillRect(0, 0, size, size);
      const h = size * 0.88;
      const w = h * (900 / 1080);
      g.drawImage(artImg, (size - w) / 2, (size - h) / 2, w, h);
      return c.toDataURL('image/webp', 0.92);
    };

    // 2. Photorealistic Studio T-Shirt Mockup with fabric displacement & lighting integration
    const S = 1400;
    const base = Object.assign(document.createElement('canvas'), { width: S, height: S });
    const bg = base.getContext('2d');
    bg.imageSmoothingQuality = 'high';
    bg.drawImage(shirtImg, 0, 0, S, S);

    // Subtle woven neck tag inside back collar
    bg.save();
    const tagW = 86, tagH = 32, tagX = (S - tagW) / 2, tagY = 186;
    bg.fillStyle = 'rgba(12, 18, 30, 0.78)';
    bg.fillRect(tagX, tagY, tagW, tagH);
    bg.strokeStyle = 'rgba(232, 169, 23, 0.45)';
    bg.lineWidth = 1.5;
    bg.strokeRect(tagX + 2, tagY + 2, tagW - 4, tagH - 4);
    bg.fillStyle = 'rgba(255, 225, 150, 0.72)';
    bg.font = '800 9px Inter, sans-serif';
    bg.textAlign = 'center';
    bg.fillText('ASSET BENCH', S / 2, tagY + 14);
    bg.font = '700 7px Inter, sans-serif';
    bg.fillStyle = 'rgba(255, 255, 255, 0.5)';
    bg.fillText('THE VAULT · HEAVYWEIGHT', S / 2, tagY + 25);
    bg.restore();

    // Chest print box on the 1400x1400 flat-lay shirt
    const pw = 430, ph = Math.round(pw * (1080 / 900));
    const px = Math.round((S - pw) / 2), py = 330;

    // Sample shirt fabric luminance under the chest print for displacement & fold shading
    const shirtPixels = bg.getImageData(px, py, pw, ph);
    const sd = shirtPixels.data;

    // Render crisp vector print into its own buffer
    const printRaw = Object.assign(document.createElement('canvas'), { width: pw, height: ph });
    const prg = printRaw.getContext('2d');
    prg.imageSmoothingQuality = 'high';
    prg.drawImage(artImg, 0, 0, pw, ph);
    const srcPixels = prg.getImageData(0, 0, pw, ph);
    const sp = srcPixels.data;

    // Compute smoothed luminance field (5x5 box blur) so displacement follows real folds without pixel grain jitter
    const rawLum = new Float32Array(pw * ph);
    let sumLum = 0;
    for (let i = 0; i < pw * ph; i++) {
      const k = i * 4;
      const l = (0.299 * sd[k] + 0.587 * sd[k + 1] + 0.114 * sd[k + 2]) / 255;
      rawLum[i] = l;
      sumLum += l;
    }
    const meanLum = sumLum / (pw * ph);
    const lum = new Float32Array(pw * ph);
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        let acc = 0, cnt = 0;
        for (let dy = -3; dy <= 3; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= ph) continue;
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= pw) continue;
            acc += rawLum[ny * pw + nx];
            cnt++;
          }
        }
        lum[y * pw + x] = acc / cnt;
      }
    }

    // Displace print pixels smoothly along fabric folds & modulate with cotton weave shading
    const outPrint = prg.createImageData(pw, ph);
    const op = outPrint.data;
    const dispScale = 2.0;

    for (let y = 1; y < ph - 1; y++) {
      for (let x = 1; x < pw - 1; x++) {
        const idx = y * pw + x;
        const gx = lum[idx + 1] - lum[idx - 1];
        const gy = lum[idx + pw] - lum[idx - pw];
        const sx = Math.min(pw - 1, Math.max(0, Math.round(x + gx * dispScale * 8)));
        const sy = Math.min(ph - 1, Math.max(0, Math.round(y + gy * dispScale * 8)));
        const sIdx = (sy * pw + sx) * 4;
        const a = sp[sIdx + 3];
        if (a === 0) continue;

        const delta = lum[idx] - meanLum;
        // Screen-print ink responds to smoothed fabric shadows & highlights
        const shadeFactor = isLightShirt
          ? 1 + delta * 0.48
          : 1 + delta * 0.72;
        const specHighlight = Math.max(0, delta) * (isLightShirt ? 12 : 20);

        const dIdx = idx * 4;
        op[dIdx]     = Math.min(255, Math.max(0, Math.round(sp[sIdx]     * shadeFactor + specHighlight)));
        op[dIdx + 1] = Math.min(255, Math.max(0, Math.round(sp[sIdx + 1] * shadeFactor + specHighlight)));
        op[dIdx + 2] = Math.min(255, Math.max(0, Math.round(sp[sIdx + 2] * shadeFactor + specHighlight)));
        op[dIdx + 3] = Math.round(a * 0.96);
      }
    }

    const warpedCanvas = Object.assign(document.createElement('canvas'), { width: pw, height: ph });
    warpedCanvas.getContext('2d').putImageData(outPrint, 0, 0);

    bg.save();
    bg.drawImage(warpedCanvas, px, py);
    bg.restore();

    const small = Object.assign(document.createElement('canvas'), { width: 560, height: 560 });
    const sg = small.getContext('2d');
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(base, 0, 0, 560, 560);

    return {
      artBig: makeArtCard(1400),
      artSm: makeArtCard(560),
      teeBig: base.toDataURL('image/webp', 0.92),
      teeSm: small.toDataURL('image/webp', 0.9),
    };
  }, { svg: item.svg, blankUrl, isLightShirt });

  await save(resolve(ROOT, 'public/vault', `${item.id}.webp`), out.artBig);
  await save(resolve(ROOT, 'public/vault', `${item.id}-sm.webp`), out.artSm);
  await save(resolve(ROOT, 'public/vault/merch', `${item.id}.webp`), out.teeBig);
  await save(resolve(ROOT, 'public/vault/merch', `${item.id}-sm.webp`), out.teeSm);
}

await browser.close();
console.log('Generated all 10 photorealistic studio T-shirt mockups and vector graphics.');
