/** Contact sheet of home-shots output: node scripts/cinematic-hero/sheet.mjs <dir> <prefix> [crop-left px] [tile height] */
import { chromium } from 'playwright'; import { readFileSync, readdirSync } from 'node:fs';
const [, , dir, prefix, left = '700', tall = '560'] = process.argv;
const files = readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.jpg')).sort((a, b) => parseFloat(a.split('-').at(-1)) - parseFloat(b.split('-').at(-1)));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1900, height: 1130 } });
await p.setContent(`<body style="margin:0;background:#444;display:grid;grid-template-columns:repeat(5,1fr);gap:4px">${files.map((f) => `<div style="height:${tall}px;overflow:hidden"><img style="margin-left:-${left}px" src="data:image/jpeg;base64,${readFileSync(`${dir}/${f}`).toString('base64')}"></div>`).join('')}`);
await p.screenshot({ path: `${dir}/${prefix}-sheet.png` }); await b.close();
