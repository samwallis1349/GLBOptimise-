// Creates the PASSWORD_HASH secret value. The password itself is never stored.
// Usage: npm run hash-password            (prompts, input hidden)
//        npm run hash-password -- --generate   (creates a strong random passphrase)
import { hashPassword } from '../worker/src/crypto.js';
import readline from 'node:readline';

const WORDS = 'amber anchor atlas beacon birch canyon cedar comet copper delta ember falcon fjord forge glacier granite harbor helix ivory jasper juniper kestrel lantern lumen maple meadow meteor nebula nimbus onyx orbit osprey pebble quartz raven ridge saffron sierra solar summit tundra umber valley vector willow zephyr'.split(' ');

function generate() {
  const pick = () => WORDS[crypto.getRandomValues(new Uint32Array(1))[0] % WORDS.length];
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 90 + 10;
  return `${pick()}-${pick()}-${pick()}-${pick()}-${n}`;
}

function strength(p) {
  const problems = [];
  if (p.length < 14) problems.push('at least 14 characters');
  if (/^(.)\1+$/.test(p)) problems.push('not a single repeated character');
  if (/password|assetbench|qwerty|123456/i.test(p)) problems.push('no common words like "password" or "assetbench"');
  return problems;
}

function ask(q) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

let password;
if (process.argv.includes('--generate')) {
  password = generate();
  console.log(`\nGenerated password (store it in your password manager):\n\n  ${password}\n`);
} else {
  password = await ask('New Control Room password: ');
  const again = await ask('Repeat password: ');
  if (password !== again) { console.error('Passwords do not match.'); process.exit(1); }
  const p = strength(password);
  if (p.length) { console.error(`Password too weak. Needs: ${p.join(', ')}.`); process.exit(1); }
}
const hash = await hashPassword(password);
console.log('PASSWORD_HASH value (paste when `npx wrangler secret put PASSWORD_HASH` asks):\n');
console.log(hash + '\n');
