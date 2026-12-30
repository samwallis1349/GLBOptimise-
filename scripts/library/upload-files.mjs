// Puts the Assets downloads in the live PACKS bucket (30 Dec 2026): library-drafts/free/* -> free/*, and the ZIPs of the packs on
// sale (shared/config/libraryPacks.js) -> packs/<id>.zip. Safe to run again: files already sent (same size) are skipped.
//   node scripts/library/upload-files.mjs --log <file that remembers what was sent>
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { LIBRARY_PACKS } from '../../src/shared/config/libraryPacks.js';
const log = process.argv[process.argv.indexOf('--log') + 1];
const sent = new Set(fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n') : []);
const D = 'library-drafts';
const jobs = [...LIBRARY_PACKS.map((p) => [`${D}/paid/${p.id}.zip`, `packs/${p.id}.zip`]), ...fs.readdirSync(`${D}/free`).map((f) => [`${D}/free/${f}`, `free/${f}`])]
  .map(([file, key]) => ({ file, key, mark: `${key} ${fs.statSync(file).size}` })).filter((j) => !sent.has(j.mark));
console.log(jobs.length, 'to send');
let failed = 0;
const put = (j) => new Promise((done) => {
  const p = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'put', `assetbench-packs/${j.key}`, '--file', j.file, '--content-type', j.key.endsWith('.zip') ? 'application/zip' : 'model/gltf-binary', '--remote'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => done(code === 0 && /Upload complete/i.test(out) ? '' : out.slice(-300) || `exit ${code}`));
});
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let j; (j = jobs.shift());) {
    let err = await put(j);
    if (err) err = await put(j);
    if (err) { failed++; console.log('FAILED', j.key, err); } else fs.appendFileSync(log, `${j.mark}\n`);
  }
}));
console.log('done, failed', failed);
process.exitCode = failed ? 1 : 0;
