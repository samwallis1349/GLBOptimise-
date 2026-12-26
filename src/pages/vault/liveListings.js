import { ASSETS } from './vaultCatalog.js';

/**
 * 🏪 Live Vault listings (20 Nov 2026): what the Vault Keeper has published since the last deploy, from the Worker
 * (worker/vault.js, GET /api/vault/listings). They are added to ASSETS once, before the Vault page or a product
 * sheet first loads (app/routes.js awaits this), so every list built from ASSETS includes them. Their files are at
 * the usual addresses (/vault/<id>.webp, /vault/models/<id>.glb) - the Worker serves them when the build has none.
 * A listing that is also in vaultCatalog.js (baked in by a later deploy) keeps the catalogue's version.
 */
/**
 * 💷 £3 character packs (21 Nov, worker/packs.js): the payment link, and the ids whose ZIP is stored and so can be
 * sold. buyLink(a) opens /buy for one model, with the price and tick box (26 Dec 2026; it was a fixed Stripe link, which
 * couldn't ask for one), or '' when it can't be bought.
 */
export const PACK_PRICE = '3.00';
const packInfo = { link: '', ids: new Set() };
const LINK_OK = /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/;
export function buyLink(a) {
  if (!a || (a.price ?? 2.5) === 0 || !packInfo.link || !packInfo.ids.has(a.id)) return '';
  return `/buy?${new URLSearchParams({ pack: a.id })}`;
}

/** The isometric map shown first in the shop; the rest stay newest first. */
export const LEAD_MAP_ID = 'babylonian-hanging-gardens-ziggurat-30deg-map-pack-3-maps';

const SAFE_ID = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
let loading = null;

export function loadLiveListings(timeoutMs = 2500) {
  loading ??= (async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch('/api/vault/listings', { signal: ctl.signal });
      if (!res.ok) return [];
      const { listings = [], art = {}, packs = [], packLink = '' } = await res.json();
      if (LINK_OK.test(packLink)) packInfo.link = packLink;
      for (const id of Array.isArray(packs) ? packs : []) if (SAFE_ID.test(String(id))) packInfo.ids.add(id);
      const have = new Set(ASSETS.map((a) => a.id));
      const add = (Array.isArray(listings) ? listings : []).filter((a) => a && SAFE_ID.test(a.id ?? '') && a.name && a.pack && a.cat && !have.has(a.id));
      add.sort((a, b) => (b.id === LEAD_MAP_ID) - (a.id === LEAD_MAP_ID));
      ASSETS.unshift(...add); // newest first, as the Keeper adds them
      // 🖼 21 Nov: a character's art from the Character Factory (worker/vault.js vault_art), for built-in and live listings.
      for (const [id, items] of Object.entries(art && typeof art === 'object' ? art : {})) {
        const a = ASSETS.find((x) => x.id === id);
        const ok = Array.isArray(items) ? items.filter((x) => typeof x?.src === 'string' && /^\/vault\/[a-z0-9-]+-art-\d+\.webp(\?v=\d+)?$/.test(x.src)) : [];
        if (a && ok.length) a.art = ok.map((x) => ({ src: x.src, label: String(x.label ?? '').slice(0, 60) }));
      }
      return add;
    } catch {
      return []; // offline, slow or no Worker (npm run dev): the built catalogue alone
    } finally {
      clearTimeout(timer);
    }
  })();
  return loading;
}
