// One-off (17 Nov): Motion Forge zoom sensitivity — the wheel zoomed out/in too far per notch.
// Sets OrbitControls.zoomSpeed to 0.5 (half the default) in src/app.js inside
// Desktop/artworkNew/motionforge-source.zip, keeping the rebuilt site copy and the user's source in step.
import fs from 'node:fs';
import { zipSync, unzipSync } from 'fflate';

const ZIP = 'C:/Users/samwa/OneDrive/Desktop/artworkNew/motionforge-source.zip';
fs.copyFileSync(ZIP, ZIP.replace('.zip', '.before-zoom-speed.zip'));
const files = unzipSync(new Uint8Array(fs.readFileSync(ZIP)));
const key = 'src/app.js';
let s = Buffer.from(files[key]).toString('utf8');
const from = `controls.dampingFactor = 0.08;
  controls.target.set(0, 0.9, 0);`;
if (!s.includes(from)) { console.error('pattern not found in src/app.js'); process.exit(1); }
s = s.replace(from, `controls.dampingFactor = 0.08;
  controls.zoomSpeed = 0.5; // 17 Nov (user: wheel zooms too far per notch): half the default step
  controls.target.set(0, 0.9, 0);`);
files[key] = new Uint8Array(Buffer.from(s));
fs.writeFileSync(ZIP, Buffer.from(zipSync(files, { level: 6 })));
console.log('patched', key, 'in', ZIP);
