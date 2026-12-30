import './assets.css';
import { escapeHtml } from '../../shared/components/ToolCard.js';
import LIBRARY from './pythonScripts.json';


/** The Python scripts tab of /free-assets. Its files are in public/python-scripts/. */
const { topics, uses, sources, scripts, zipKb } = LIBRARY;
const FILES = '/python-scripts';
const count = (id) => scripts.filter((s) => s.g === id).length;
const plural = (n) => `${n} script${n === 1 ? '' : 's'}`;
const originalUrl = (s) => `https://github.com/${sources[s.s].repo}/blob/HEAD/${s.o.split('/').map(encodeURIComponent).join('/')}`;

function rowMarkup(s) {
  const notes = [
    s.p ? `<li>Needs ${s.p.map((p) => `<code>${escapeHtml(p)}</code>`).join(' ')}</li>` : '',
    s.a ? '<li>Add file names or options when you run it (see the top of the script)</li>' : '',
    s.c ? `<li class="py-row__care"><strong>Take care:</strong> ${escapeHtml(s.c)}</li>` : '',
  ].join('');
  return `<li class="py-row">
    <div class="py-row__main">
      <h4>${escapeHtml(s.t)}</h4>
      <p>${escapeHtml(s.d)}</p>
      ${notes ? `<ul class="py-row__notes">${notes}</ul>` : ''}
      <p class="py-row__from">${sources[s.s].licence} · <a href="${escapeHtml(originalUrl(s))}" target="_blank" rel="noopener noreferrer">Original by ${escapeHtml(s.s)}<span class="visually-hidden">: ${escapeHtml(s.t)}</span></a></p>
    </div>
    <a class="py-row__get" href="${FILES}/${s.g}/${s.n}.py" download="${s.n}.py">Download<span class="visually-hidden"> ${escapeHtml(s.t)}</span></a>
  </li>`;
}

/** Scripts under their use ("Image filters", "QR codes"), in the order the data is already in. */
function groupsMarkup(list) {
  const groups = Map.groupBy ? Map.groupBy(list, (s) => s.u) : list.reduce((m, s) => m.set(s.u, [...(m.get(s.u) ?? []), s]), new Map());
  return [...groups].map(([u, rows]) => `<section class="py-group"><h3>${escapeHtml(uses[u])}</h3><ul class="py-list">${rows.map(rowMarkup).join('')}</ul></section>`).join('');
}

/** Every search word must be somewhere in the title, description, file name, use or topic. */
function search(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const topicName = Object.fromEntries(topics);
  return scripts.filter((s) => {
    const hay = `${s.t} ${s.d} ${s.n} ${uses[s.u]} ${topicName[s.g]} ${(s.p ?? []).join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const scriptCount = scripts.length;

/** head: the page's heading and tabs, from AssetsPage.js */
export function render(container, head) {
  const params = new URLSearchParams(location.search);
  const state = { topic: topics.some(([id]) => id === params.get('topic')) ? params.get('topic') : topics[0][0], q: params.get('q') ?? '' };

  container.innerHTML = `<div class="assets-page"><section class="section container">
    ${head}
    <section aria-labelledby="python-scripts">
      <div class="py-head">
        <div>
          <h2 id="python-scripts">Python scripts</h2>
          <p>${scripts.length} small open-source scripts for images, documents, files, games and more.</p>
        </div>
        <a class="py-zip" href="${FILES}/python-scripts.zip" download>Download all ${scripts.length} <span>ZIP, ${zipKb} KB</span></a>
      </div>

      <details class="py-help">
        <summary>How to run a script</summary>
        <ol>
          <li>Install Python 3 from <a href="https://www.python.org/downloads/" target="_blank" rel="noopener noreferrer">python.org</a>.</li>
          <li>If the script says it needs something, install that first: <code>python -m pip install "name"</code></li>
          <li>Open a terminal in the folder you saved it to and run <code>python script_name.py</code></li>
        </ol>
        <p>Other people wrote these scripts. We checked them for hidden code and leaked keys, but we haven’t run them all, so some may need fixing. Read a script before you run it, and try it on copies of your files.</p>
      </details>

      <div class="py-layout">
        <div class="py-side">
          <label class="py-search"><span class="visually-hidden">Search Python scripts</span><input type="search" placeholder="Search all scripts" autocomplete="off" /></label>
          <div class="py-topics" role="group" aria-label="Topics">
            ${topics.map(([id, label]) => `<button type="button" data-topic="${id}"><span>${escapeHtml(label)}</span><span class="py-topics__n">${count(id)}</span></button>`).join('')}
          </div>
        </div>
        <div class="py-results">
          <p class="py-status" role="status"></p>
          <div class="py-out"></div>
        </div>
      </div>

      <footer class="py-licence">
        <h3>Licences</h3>
        <p>Each script belongs to the people who wrote it and keeps its own licence. MIT scripts can go in any project if you keep the licence notice. If you share something built from a GPL-3.0 script, you have to share its code under the same licence.</p>
        <ul>${Object.entries(sources).map(([who, s]) => `<li><a href="https://github.com/${s.repo}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.repo)}</a>: <a href="${FILES}/licences/${who}.txt" target="_blank" rel="noopener">${s.licence} licence</a></li>`).join('')}</ul>
      </footer>
    </section>
  </section></div>`;

  const $ = (sel) => container.querySelector(sel);
  const input = $('.py-search input');
  input.value = state.q;

  function draw() {
    const q = state.q.trim();
    const list = q ? search(q) : scripts.filter((s) => s.g === state.topic);
    $('.py-status').textContent = q
      ? list.length ? `${plural(list.length)} for “${q}”` : `No scripts for “${q}”. Try a shorter word, or pick a topic.`
      : `${topics.find(([id]) => id === state.topic)[1]}: ${plural(list.length)}`;
    $('.py-out').innerHTML = groupsMarkup(list);
    for (const b of container.querySelectorAll('[data-topic]')) b.setAttribute('aria-pressed', String(!q && b.dataset.topic === state.topic));
    const url = new URL(location.href);
    url.search = q ? `?q=${encodeURIComponent(q)}` : state.topic === topics[0][0] ? '?tab=python' : `?topic=${state.topic}`;
    history.replaceState(history.state, '', url);
  }

  let timer;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.q = input.value; draw(); }, 120); });
  $('.py-topics').addEventListener('click', (e) => {
    const b = e.target.closest('[data-topic]');
    if (!b) return;
    clearTimeout(timer);
    state.topic = b.dataset.topic;
    state.q = input.value = '';
    draw();
    // Deep in a long list, a new topic starts from its top
    const top = $('.py-results').getBoundingClientRect().top;
    if (top < 0) window.scrollBy({ top: top - 90 });
  });
  draw();
  return () => clearTimeout(timer);
}
