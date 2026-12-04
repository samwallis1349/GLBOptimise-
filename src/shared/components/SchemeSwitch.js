/**
 * 🎨 Colour switch (4 Dec 2026, user: "colour switch somewhere to royal"): a swatch button in the header that opens a
 * row of the site's colour schemes (src/styles/schemes.css). Royal is the default; a choice is kept on this device
 * (localStorage 'ab-scheme', '' = Classic; ?scheme=<name> sets it too - src/main.js and index.html apply it on load).
 */
export const SCHEMES = [
  { id: 'royal', label: 'Royal (default)', swatch: ['#2a1650', '#8b5cf6', '#f5c542'] },
  { id: '', label: 'Classic', swatch: ['#0b1222', '#ef4444', '#fbbf24'] },
  { id: 'ember', label: 'Ember', swatch: ['#241612', '#f97316', '#fbbf24'] },
  { id: 'ocean', label: 'Ocean', swatch: ['#06232a', '#14b8a6', '#5eead4'] },
  { id: 'light', label: 'Light', swatch: ['#f8fafc', '#2563eb', '#ea580c'] },
  { id: 'mono', label: 'Mono', swatch: ['#000000', '#facc15', '#ffffff'] },
];

export function setScheme(id) {
  if (id) document.documentElement.dataset.scheme = id;
  else delete document.documentElement.dataset.scheme;
  try { localStorage.setItem('ab-scheme', id || ''); } catch { /* storage blocked: this page only */ }
}

const dot = (s) => `<span class="ab-scheme__dot" style="background:conic-gradient(${s.swatch[0]} 0 50%, ${s.swatch[1]} 50% 80%, ${s.swatch[2]} 80% 100%)"></span>`;

export function SchemeSwitch() {
  const wrap = document.createElement('div');
  wrap.className = 'ab-scheme';
  wrap.innerHTML = `
    <button type="button" class="ab-scheme__btn" aria-haspopup="true" aria-expanded="false" title="Change the colour scheme"><span class="ab-scheme__ico" aria-hidden="true">🎨</span><span class="ab-scheme__lbl">Colours</span><span class="ab-scheme__caret" aria-hidden="true">▾</span></button>
    <div class="ab-scheme__pop" role="menu" hidden>
      <p class="ab-scheme__title">Colour scheme</p>
      ${SCHEMES.map((s) => `<button type="button" role="menuitemradio" class="ab-scheme__opt" data-scheme="${s.id}">${dot(s)}<span>${s.label}</span></button>`).join('')}
    </div>`;
  const btn = wrap.querySelector('.ab-scheme__btn');
  const pop = wrap.querySelector('.ab-scheme__pop');
  const mark = () => {
    const cur = document.documentElement.dataset.scheme || '';
    pop.querySelectorAll('.ab-scheme__opt').forEach((o) => o.setAttribute('aria-checked', String(o.dataset.scheme === cur)));
  };
  const open = (on) => { pop.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) mark(); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); open(pop.hidden); });
  pop.addEventListener('click', (e) => {
    const o = e.target.closest('.ab-scheme__opt');
    if (!o) return;
    setScheme(o.dataset.scheme);
    mark();
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) open(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
  return wrap;
}
