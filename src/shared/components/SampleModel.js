/**
 * The Runestone Guardian sample above a 3D tool (23 Nov 2026, user: "in all tools use the rune guardian as the initial
 * model so they open it working"). The tool opens with the Guardian already loaded into its own file input, so a
 * visitor sees it working before finding a file of their own. Works with any tool whose first file input accepts
 * .glb and reacts to a normal `change` event (every native 3D tool does). The Guardian is rigged with ten clips, so
 * the rig and animation tools get a proper model too (the Rusted Colossus it replaces had neither).
 *
 * The sample load isn't counted as a tool run (UsageService skips inputs marked data-ab-sample), and on a data-saver
 * connection it waits for the button instead of downloading by itself.
 */
import { takeHandoff } from '../storage/handoff.js';

const DEFAULT_SAMPLE = {
  url: '/vault/models/runestone-guardian.glb',
  name: 'runestone-guardian.glb',
  label: 'the Runestone Guardian',
  poster: '/vault/runestone-guardian-sm.webp',
};
// 3 Dec 2026: Optimise GLB preloads our high-poly Rusted Colossus (327,946 tris) so visitors immediately see a dramatic reduction.
const TOOL_SAMPLES = {
  'optimise-glb': {
    url: '/hero/downloads/rusted-colossus.glb',
    name: 'rusted-colossus.glb',
    label: 'the Rusted Colossus (327,946 tris)',
    poster: '/thumbnails/optimise-glb.webp',
  },
};
const sampleFor = (toolId) => TOOL_SAMPLES[toolId] ?? DEFAULT_SAMPLE;
// Tools that want more than one model to show themselves working: Asset Compare gets the Guardian as A (before) and
// a half-triangle optimised copy as B (after), made with scripts/vault-models/optimise-static.mjs --tris 13000.
const EXTRA = { 'asset-compare': [['/vault/models/runestone-guardian-optimised.glb', 'runestone-guardian-optimised.glb']] };

async function fetchFile(url, name) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(response.statusText);
  return new File([await response.blob()], name, { type: 'model/gltf-binary' });
}

async function loadInto(input, toolId) {
  const s = sampleFor(toolId);
  const extra = input.multiple ? EXTRA[toolId] ?? [] : [];
  const files = await Promise.all([[s.url, s.name], ...extra].map(([url, name]) => fetchFile(url, name)));
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  input.files = transfer.files;
  input.dataset.abSample = '1'; // UsageService: a sample, not a visitor's run
  try {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } finally {
    delete input.dataset.abSample;
  }
}

export function SampleModel(tool, container) {
  // a tool that opens with its own starting model (tools.js `ownSample`) doesn't get the Guardian on top of it
  if (tool.ownSample) return null;
  const input = [...container.querySelectorAll('input[type="file"]')].find((el) => /\.glb/i.test(el.accept));
  if (!input) return null;

  const sample = sampleFor(tool.id);
  const bar = document.createElement('aside');
  bar.className = 'sample-model';
  bar.innerHTML = `
    <img src="${sample.poster}" alt="" width="46" height="40" loading="lazy" decoding="async">
    <span data-el="text"><strong>Loading ${sample.label}…</strong><span class="sample-model__more"> our free sample, so you can see ${tool.name} working.</span></span>
    <button type="button" class="btn btn--secondary" hidden><span class="sample-model__more">Load ${sample.label}</span><span class="sample-model__short">Load the sample</span></button>
    <label class="sample-model__drop" data-el="drop" tabindex="0" title="Drag and drop your own model here, or click to choose one">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/></svg>
      <span>Drag &amp; drop your own model</span>
    </label>
  `;
  const text = bar.querySelector('[data-el="text"]');
  const button = bar.querySelector('button');
  const done = () => {
    text.innerHTML = `<strong>Showing ${sample.label}</strong><span class="sample-model__more">, our free sample. Drop your own model to replace it.</span><span class="sample-model__short">: drop your own model to replace it.</span>`;
    button.hidden = true;
  };
  const failed = () => {
    text.innerHTML = `<strong>No model to hand?</strong><span class="sample-model__more"> Try ${tool.name} on ${sample.label}, our free sample.</span>`;
    button.hidden = false; button.disabled = false;
  };
  const load = async () => {
    button.disabled = true;
    try { await loadInto(input, tool.id); done(); } catch { failed(); button.lastElementChild.textContent = 'Try again'; }
  };
  button.addEventListener('click', load);

  // 1 Dec 2026 (user: "put the drop to upload feature on the reduce polys tool ... drag and drop own model on them"):
  // the sample hides each tool's own drop zone, so this bar is a drop zone too. Drops/clicks feed the tool's input
  // exactly like the sample does (FbxBridge's capture listeners on the container still convert FBX/OBJ first).
  const drop = bar.querySelector('[data-el="drop"]');
  const feed = (files) => {
    if (!files?.length) return;
    const transfer = new DataTransfer();
    for (const file of input.multiple ? files : [files[0]]) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    text.innerHTML = `<strong>Loaded ${files.length > 1 ? `${files.length} files` : 'your model'}</strong><span class="sample-model__more">. Drop another to replace it.</span>`;
  };
  drop.addEventListener('click', (e) => { e.preventDefault(); input.click(); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  for (const type of ['dragenter', 'dragover']) bar.addEventListener(type, (e) => { e.preventDefault(); bar.classList.add('is-drag'); });
  for (const type of ['dragleave', 'dragend']) bar.addEventListener(type, (e) => { if (!bar.contains(e.relatedTarget)) bar.classList.remove('is-drag'); });
  bar.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    bar.classList.remove('is-drag');
    feed([...(e.dataTransfer?.files || [])]);
  });

  // 1 Dec 2026: a model handed over from another tool (Optimise GLB's Model Check -> "Reduce Polys →", see
  // shared/storage/handoff.js) loads instead of the sample - the visitor's own model, no re-upload.
  const fromHandoff = async () => {
    const handoff = await takeHandoff();
    if (!handoff) return false;
    feed([handoff.file]);
    const from = handoff.sourceToolId === 'optimise-glb' ? ' from Optimise GLB' : '';
    text.innerHTML = `<strong>Loaded ${escapeHtml(handoff.file.name)}${from}</strong><span class="sample-model__more">. Drop another to replace it.</span>`;
    return true;
  };

  // Load straight away (after the tool has mounted), unless the visitor asked the browser to save data
  // or arrived via ?demo=rusted-colossus (which already loads & auto-optimises Rusted Colossus).
  queueMicrotask(async () => {
    if (await fromHandoff().catch(() => false)) return;
    if (tool.id === 'optimise-glb' && new URLSearchParams(location.search).get('demo')) {
      done();
      return;
    }
    if (navigator.connection?.saveData) failed();
    else load();
  });
  return bar;
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
