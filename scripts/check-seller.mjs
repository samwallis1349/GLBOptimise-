// Stops `npm run deploy` until the live Worker has the seller's address (names only are read, never the value).
import { execSync } from 'node:child_process';

const names = JSON.parse(execSync('npx wrangler secret list --name glboptimise', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })).map((s) => s.name);
if (!names.includes('SELLER_ADDRESS')) {
  console.error('Not deployed: set the business address first, with npx wrangler secret put SELLER_ADDRESS --name glboptimise');
  process.exit(1);
}
