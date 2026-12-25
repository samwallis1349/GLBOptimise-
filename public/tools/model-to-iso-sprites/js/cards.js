/**
 * Movable cards (18 Dec 2026, user: "able to move the cards within the tool. small ergonomic feature"). Each card in
 * the side columns gets a small grip (⋮⋮) top-right: drag it to move the card up, down or into the other column.
 * The order is remembered in this browser; double-click a grip to put every card back where it started.
 */
const KEY = 'mis-card-layout-v1';

export function initMovableCards(root = document) {
  const cols = [...root.querySelectorAll('#setupView > .col.inputs, #setupView > .col.config')];
  if (!cols.length) return;
  cols.forEach((col, i) => { col.dataset.cardCol = col.dataset.cardCol || (col.classList.contains('config') ? 'config' : 'inputs') || String(i); });
  const cards = cols.flatMap((col) => [...col.children].filter((c) => c.classList.contains('card')));
  const original = cols.map((col) => [...col.children]);
  cards.forEach((card, i) => {
    card.dataset.cardKey = card.dataset.cardKey || card.id || [...card.classList].find((c) => c !== 'card' && c !== 'fold') || `card-${i}`;
    card.classList.add('movable');
    // a span, not a <button>: Chrome and Firefox never start a drag on a button
    const grip = document.createElement('span');
    grip.className = 'card-grip'; grip.textContent = '⋮⋮'; grip.tabIndex = 0; grip.setAttribute('role', 'button');
    grip.title = 'Drag to move this card · double-click to reset the layout';
    grip.setAttribute('aria-label', 'Move this card (Alt + arrow keys), double-click to reset');
    grip.style.touchAction = 'none';
    grip.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }); // never toggles a <details> card
    grip.addEventListener('dblclick', (e) => { e.preventDefault(); reset(); });
    // pointer drag (mouse, pen and touch): the card follows the pointer between cards and columns
    grip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      card.classList.add('dragging');
      const move = (ev) => place(card, ev.clientX, ev.clientY);
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        card.classList.remove('dragging'); save();
      };
      // on window, not the grip: moving the card in the page would drop a pointer capture
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    // keyboard: Alt + ↑/↓ moves within the column, Alt + ←/→ to the other column
    grip.addEventListener('keydown', (e) => {
      if (!e.altKey) return;
      const col = card.parentElement;
      if (e.key === 'ArrowUp' && card.previousElementSibling) col.insertBefore(card, card.previousElementSibling);
      else if (e.key === 'ArrowDown' && card.nextElementSibling) col.insertBefore(card.nextElementSibling, card);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const other = cols[(cols.indexOf(col) + (e.key === 'ArrowRight' ? 1 : cols.length - 1)) % cols.length];
        if (other && other !== col) other.prepend(card);
      } else return;
      e.preventDefault(); grip.focus(); save();
    });
    (card.tagName === 'DETAILS' ? card.querySelector(':scope > summary') ?? card : card).prepend(grip); // a closed fold only shows its summary
  });

  // put the card before the first card in the pointer's column whose middle is below the pointer
  function place(card, x, y) {
    const col = cols.find((c) => { const r = c.getBoundingClientRect(); return x >= r.left - 8 && x <= r.right + 8; });
    if (!col) return;
    const after = [...col.children].filter((c) => c.classList.contains('card') && c !== card)
      .find((c) => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
    if (after) { if (card.nextElementSibling !== after) col.insertBefore(card, after); }
    else if (col.lastElementChild !== card) col.append(card);
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(cols.map((c) => [c.dataset.cardCol, [...c.children].filter((x) => x.dataset.cardKey).map((x) => x.dataset.cardKey)])))); } catch { /* private mode */ }
  }
  function reset() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    cols.forEach((col, i) => original[i].forEach((el) => col.append(el)));
  }
  // restore a saved layout (cards not in it stay where they are)
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved) {
      const byKey = new Map(cards.map((c) => [c.dataset.cardKey, c]));
      for (const col of cols) for (const k of saved[col.dataset.cardCol] ?? []) { const c = byKey.get(k); if (c) col.append(c); }
    }
  } catch { /* a bad saved layout is ignored */ }
}
