/**
 * Tells the card under the pointer where the pointer is (--lx / --ly), so its edge can catch the light (styles/forge.css).
 * One delegated listener for the whole site; it reads one card's box per frame and never touches layout.
 */
const CARDS = '.bento-card, .winner-card, .plan-card, .pricing-strip__item, .shop-widget__card';

export function initCardLight() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let frame = 0;
  let event = null;
  addEventListener('pointermove', (e) => {
    event = e;
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const card = event.target.closest?.(CARDS);
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--lx', `${event.clientX - box.left}px`);
      card.style.setProperty('--ly', `${event.clientY - box.top}px`);
    });
  }, { passive: true });
}
