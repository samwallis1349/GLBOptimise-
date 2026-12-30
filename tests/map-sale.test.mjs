import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const { saleStickerHtml, wasPrice, wasPriceHtml } = await import('../src/shared/components/SaleSticker.js');
const { ASSETS } = await import('../src/pages/vault/vaultCatalog.js');
const { loadBasket } = await import('../src/pages/vault/shopBasket.js');

test('a sticker shows only for a real reduction', () => {
  assert.equal(wasPrice({ price: 2.5, was: 4 }), 4);
  for (const x of [{ price: 2.5 }, { price: 4, was: 4 }, { price: 4, was: 2 }, { price: 0, was: 4 }, { price: 2, was: 'x' }, null]) assert.equal(wasPrice(x), 0);
  assert.match(saleStickerHtml(2.5, 4), /Sale<\/b> Save £1\.50/);
  assert.match(wasPriceHtml(2, 3), /£3/);
  assert.equal(saleStickerHtml(2.5, 0) + wasPriceHtml(2.5, undefined), '');
});
test('a map already in the basket shows the price that will be charged', () => {
  ASSETS.unshift({ id: 'a-map', cat: 'maps', sub: 'maps', price: 2.5, was: 4 });
  store.set('ab_shop_basket_v1', JSON.stringify([{ id: 'a-map', name: 'A map', priceNum: 4, priceLabel: '£4.00' }, { id: 'other', name: 'Other', priceNum: 5, priceLabel: '£5' }]));
  assert.deepEqual(loadBasket().map((x) => [x.priceNum, x.priceLabel]), [[2.5, '£2.50'], [5, '£5']]);
});
