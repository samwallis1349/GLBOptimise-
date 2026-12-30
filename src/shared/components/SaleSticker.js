import './saleSticker.css';

/**
 * The sale sticker and the crossed-out old price. A listing is on sale when it has `was`: the price it was really sold
 * at straight before. Take `was` off the listing to end the sale. No `was`, or one that isn't higher: nothing shows.
 */
const money = (n) => `£${Number(n).toFixed(2).replace(/\.00$/, '')}`;

export function wasPrice(item) {
  const was = Number(item?.was);
  const price = Number(item?.price);
  return price > 0 && was > price ? was : 0;
}

export function saleStickerHtml(price, was) {
  return was > price && price > 0 ? `<span class="ab-sale"><b>Sale</b> Save ${money(was - price)}</span>` : '';
}

export function wasPriceHtml(price, was) {
  return was > price && price > 0 ? `<s class="ab-was"><span class="ab-was__sr">Was </span>${money(was)}</s> ` : '';
}
