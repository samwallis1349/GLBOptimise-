// Stops `npm run deploy` until the seller's full business address is in src/shared/config/seller.js.
import { SELLER } from '../src/shared/config/seller.js';

if (!SELLER.complete) {
  console.error('Not deployed: the business address in src/shared/config/seller.js has no postcode yet.');
  process.exit(1);
}
