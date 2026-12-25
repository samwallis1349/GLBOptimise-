import './mapAnglePill.css';

/**
 * The small "📐 30°" pill on every picture of an isometric map. Pressing it
 * explains the number. Shop pictures use the angle in the listing: their
 * watermark runs diagonally, so measuring those pixels would read the watermark.
 */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Listed camera angle of a map listing, or of map `index` in a pack that lists one per map. '' when it has none. */
export function listedMapAngle(item, index = -1) {
  const each = String(item?.specs?.viewingAngle ?? '').match(/\d+(?:\.\d+)?(?=\s*°)/g) ?? [];
  const value = Number(index >= 0 && each[index] ? each[index] : item?.angle ?? each[0]);
  return value > 0 && value <= 90 ? `${Math.round(value * 10) / 10}°` : '';
}

export function mapAnglePillHtml(label, note = 'As listed for this map.') {
  if (!label) return '';
  return `<button type="button" class="ab-angle-pill" data-map-angle-pill data-note="${esc(note)}" aria-expanded="false" aria-label="Camera angle ${esc(label)}. What is this?" title="Camera angle of this map"><span aria-hidden="true">📐</span>${esc(label)}</button>`;
}

let bubble = null;
let owner = null;
function closeBubble() {
  bubble?.remove();
  owner?.setAttribute('aria-expanded', 'false');
  bubble = owner = null;
}
function openBubble(pill) {
  owner = pill;
  pill.setAttribute('aria-expanded', 'true');
  bubble = document.createElement('div');
  bubble.className = 'ab-angle-bubble';
  bubble.setAttribute('role', 'status');
  const label = pill.textContent.replace('📐', '').trim();
  bubble.innerHTML = `<strong>Camera angle ${esc(label)}</strong><p>How far the camera looks down at the ground. 30° is the usual 2:1 isometric grid, so sprites made at 30° line up.</p><p>${esc(pill.dataset.note)}</p>`;
  document.body.appendChild(bubble);
  const r = pill.getBoundingClientRect(), b = bubble.getBoundingClientRect();
  const top = r.bottom + 8 + b.height > innerHeight ? r.top - b.height - 8 : r.bottom + 8;
  bubble.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, r.right - b.width))}px`;
  bubble.style.top = `${Math.max(8, top)}px`;
}

if (typeof document !== 'undefined') {
  // Capture phase: the pill sits on pictures that are links and draggable sliders.
  document.addEventListener('click', (e) => {
    const pill = e.target.closest?.('[data-map-angle-pill]');
    if (!pill) { closeBubble(); return; }
    e.preventDefault();
    e.stopPropagation();
    const same = owner === pill;
    closeBubble();
    if (!same) openBubble(pill);
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBubble(); });
  addEventListener('scroll', closeBubble, { passive: true, capture: true });
}
