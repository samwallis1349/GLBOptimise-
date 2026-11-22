// One-off patch (17 Nov): teach the Habitat Keeper about model listings.
// Backs up vaultAgent.js, then:
//  1. noteFor() accepts the model-listing fields (model, clips, specs, price) from the Artist's .vault.json note.
//  2. catalogLine() writes those fields into the website's vaultCatalog.js line.
//  3. publish() copies the model GLB into public/vault/models/ beside its WebPs.
// Run: node scripts/patch-vault-agent.mjs
import fs from 'node:fs';

const f = 'C:/Users/samwa/OneDrive/Desktop/FSN/unix-habitat/server/vaultAgent.js';
let s = fs.readFileSync(f, 'utf8');
const backup = `${f}.before-model-listing.bak`;
if (!fs.existsSync(backup)) fs.writeFileSync(backup, s);
let ok = true;
const sub = (label, from, to) => {
  if (!s.includes(from)) { console.error(`NOT FOUND: ${label}`); ok = false; return; }
  s = s.replace(from, to);
  console.log(`ok: ${label}`);
};

sub(
  'noteFor fields',
  `  if (n.note) out.note = str(n.note, 300);
  return out;`,
  `  if (n.note) out.note = str(n.note, 300);
  // 17 Nov: model listings - the fields the website's product sheet reads (vaultCatalog.js / ModelPage.js).
  if (n.model) out.model = str(n.model, 120);
  if (Array.isArray(n.clips)) out.clips = n.clips.map((c) => str(c, 40)).filter(Boolean).slice(0, 24);
  if (n.specs && typeof n.specs === 'object') out.specs = Object.fromEntries(Object.entries(n.specs).slice(0, 10).map(([k, v]) => [str(k, 20), str(v, 80)]));
  if (Number.isFinite(Number(n.price))) out.price = Math.max(0, Math.min(1000, Number(n.price)));
  return out;`,
);

sub(
  'catalogLine modelExtra',
  `  const extra = \`\${i.style ? \`, style: \${q(i.style)}\` : ''}\${i.genre ? \`, genre: \${q(i.genre)}\` : ''}\`;`,
  `  const extra = \`\${i.style ? \`, style: \${q(i.style)}\` : ''}\${i.genre ? \`, genre: \${q(i.genre)}\` : ''}\`;
  // 17 Nov: a model listing adds the animated GLB, its clips, specs and price - the product sheet (/vault/models/<id>).
  const modelExtra = i.model
    ? \`, model: \${q(i.model)}, price: \${i.price ?? 2.5}\${i.clips?.length ? \`, clips: [\${i.clips.map(q).join(', ')}]\` : ''}\${i.specs ? \`, specs: { \${Object.entries(i.specs).map(([k, v]) => \`\${k}: \${q(v)}\`).join(', ')} }\` : ''}\`
    : '';`,
);

sub(
  'catalogLine return',
  `  return \`  { id: \${q(i.id)}, name: \${q(i.name)}, pack: \${q(i.pack)}, cat: \${q(i.category)}, sub: \${q(SUB_ID[i.sub])}, angle: \${i.angle}\${extra} },\`;`,
  `  return \`  { id: \${q(i.id)}, name: \${q(i.name)}, pack: \${q(i.pack)}, cat: \${q(i.category)}, sub: \${q(SUB_ID[i.sub])}, angle: \${i.angle}\${extra}\${modelExtra} },\`;`,
);

sub(
  'publish copies the model GLB',
  `  fs.writeFileSync(path.join(dir, \`\${i.id}.webp\`), b);
  fs.writeFileSync(path.join(dir, \`\${i.id}-sm.webp\`), sm);`,
  `  fs.writeFileSync(path.join(dir, \`\${i.id}.webp\`), b);
  fs.writeFileSync(path.join(dir, \`\${i.id}-sm.webp\`), sm);
  // 17 Nov: a model listing's animated GLB ships with its WebPs, into public/vault/models/, for /vault/models/<id>.
  if (i.model) {
    const glb = i.file.endsWith('.glb') ? i.file : null; // the published GLB is the inbox model itself
    if (glb) {
      fs.mkdirSync(path.join(PUBLIC(), 'models'), { recursive: true });
      fs.copyFileSync(path.join(INBOX(), glb), path.join(PUBLIC(), 'models', \`\${i.id}.glb\`));
    } else {
      log('publish', \`Model listing without a GLB: \${i.name} lists its sheet, but the animated file was not copied\`);
    }
  }`,
);

if (ok) {
  fs.writeFileSync(f, s);
  console.log('written:', f);
} else {
  console.error('no changes written');
  process.exitCode = 1;
}
