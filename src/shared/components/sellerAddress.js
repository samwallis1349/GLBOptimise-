/** The address is asked for, not printed, so it stays out of the pages' code and search results (worker/seller.js). */
export const sellerAddressHtml = () => '<span data-seller role="status"><button type="button" class="btn btn--secondary" style="min-height:44px">Show business address</button></span>';

export function wireSellerAddress(root) {
  const seller = root.querySelector('[data-seller]');
  const button = seller.querySelector('button');
  button.addEventListener('click', async () => {
    button.disabled = true;
    const r = await fetch('/api/seller').then((x) => x.json()).catch(() => null);
    if (r?.address) { seller.textContent = r.address; return; }
    button.disabled = false;
    button.textContent = 'Couldn’t load it. Try again';
  });
  return button;
}

/** These pages are drawn after they load, so a link to a part of one has to be followed by hand. */
export function followHash(root, id, focus) {
  if (location.hash !== `#${id}`) return;
  setTimeout(() => { root.querySelector(`#${id}`)?.scrollIntoView({ block: focus ? 'center' : 'start' }); if (focus?.isConnected) focus.focus({ preventScroll: true }); }, 60);
}
