/**
 * Colour switch: a sleek studio swatch button in the header that opens AssetBench's 6 curated colour schemes
 * (src/styles/schemes.css). Carbon Gold is the default; a choice is kept on this device
 * (localStorage 'ab-scheme', '' = Carbon Gold; ?scheme=<name> sets it too - src/main.js and index.html apply it on load).
 */
export const SCHEMES = [
  { id: '', label: 'Carbon Gold (default)', swatch: ['#09090a', '#f0a63a', '#ecd6a8'] },
  { id: 'obsidian', label: 'Obsidian Teal', swatch: ['#090a0d', '#2dd4bf', '#67e8f9'] },
  { id: 'ocean', label: 'Graphite Mint', swatch: ['#090c0b', '#34d399', '#a7f3d0'] },
  { id: 'royal', label: 'Indigo Glass', swatch: ['#0a0912', '#8b5cf6', '#c4b5fd'] },
  { id: 'light', label: 'Studio Light', swatch: ['#f8fafc', '#0f766e', '#0d9488'] },
  { id: 'mono', label: 'Monochrome', swatch: ['#050506', '#f4f4f5', '#a1a1aa'] },
];

export function setScheme(id) {
  if (id) {
    document.documentElement.dataset.scheme = id;
    try { localStorage.setItem('ab-scheme', id); } catch { /* storage blocked: this page only */ }
  } else {
    delete document.documentElement.dataset.scheme;
    try { localStorage.removeItem('ab-scheme'); } catch { /* storage blocked: this page only */ }
  }
}

const dot = (s) => `<span class="ab-scheme__dot" style="background:conic-gradient(${s.swatch[0]} 0 50%, ${s.swatch[1]} 50% 80%, ${s.swatch[2]} 80% 100%)"></span>`;

export function SchemeSwitch() {
  const wrap = document.createElement('div');
  wrap.className = 'ab-scheme';
  wrap.innerHTML = `
    <button type="button" class="ab-scheme__btn" aria-haspopup="true" aria-expanded="false" title="Change the colour scheme"><span class="ab-scheme__swatch-live" aria-hidden="true"></span><span class="ab-scheme__lbl">Theme</span><span class="ab-scheme__caret" aria-hidden="true">▾</span></button>
    <div class="ab-scheme__pop" role="menu" hidden>
      <p class="ab-scheme__title">Studio theme</p>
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
