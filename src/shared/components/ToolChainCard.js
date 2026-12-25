import './toolChainCard.css';
import { CATEGORIES, TOOLS, getToolById, isListed } from '../config/tools.js';
import { handOff } from '../storage/handoff.js';

/**
 * Extra "Next Tool Workspace" Dropdown Widget Card + Small AI Tool Suggestion Strip.
 * Mounted on every tool page (src/app/routes.js) so a user can pick any next tool
 * from a dropdown (or click an AI suggestion chip, or 1-click "Add Simple Physics"
 * from AI Game-Ready Optimiser) and run the entire next tool right inside this card.
 */

const DIRECT_FRAME_TOOLS = {
  'small-physics-engine': '/tools/small-physics-engine/index.html',
  'ai-game-ready-optimiser': '/tools/ai-game-ready-optimiser/index.html?embed=1',
  retopolab: '/tools/retopolab/index.html?embed=1',
};

// Framed tools that take a model: what they say when ready, and the message that loads one
const FRAME_INTAKE = {
  'small-physics-engine': { ready: 'assetbench:physics-ready', load: 'assetbench:load-physics-handoff' },
  'ai-game-ready-optimiser': { ready: 'assetbench:model-ready', load: 'assetbench:load-model' },
};

const ENGINE_LABELS = {
  'unreal-ucx': 'Unreal (UCX_)',
  'unity-collider': 'Unity',
  'godot-colonly': 'Godot',
  'gltf-khr': 'glTF KHR',
};

const DEFAULT_SUGGESTIONS = {
  'ai-game-ready-optimiser': ['small-physics-engine', 'rig-inspector', 'fbx-retarget-animation', 'character-equipment-animator'],
  'small-physics-engine': ['ai-game-ready-optimiser', 'character-equipment-animator', 'mobile-ready-checker', 'glb-builder'],
  'optimise-glb': ['small-physics-engine', 'generate-lods', 'ktx2-texture-encoder', 'mobile-ready-checker'],
  'reduce-polys': ['ai-game-ready-optimiser', 'small-physics-engine', 'generate-lods', 'mobile-ready-checker'],
  'fbx-retarget-animation': ['ai-game-ready-optimiser', 'small-physics-engine', 'character-equipment-animator', 'animation-optimiser'],
  'character-equipment-animator': ['ai-game-ready-optimiser', 'small-physics-engine', 'animation-optimiser', 'rig-inspector'],
  'rig-inspector': ['small-physics-engine', 'ai-game-ready-optimiser', 'fbx-retarget-animation', 'animation-inspector'],
  retopolab: ['ai-game-ready-optimiser', 'small-physics-engine', 'optimise-glb', 'generate-lods'],
  'glb-builder': ['ai-game-ready-optimiser', 'small-physics-engine', 'mobile-ready-checker', 'thumbnail-maker'],
};

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function defaultSuggestionsFor(tool, ctx = null) {
  let ids;
  if (ctx?.isRigged) {
    ids = ['small-physics-engine', 'rig-inspector', 'fbx-retarget-animation', 'character-equipment-animator'];
  } else if (ctx && ctx.isRigged === false) {
    ids = ['small-physics-engine', 'generate-lods', 'ktx2-texture-encoder', 'texture-rewrapper'];
  } else {
    ids = DEFAULT_SUGGESTIONS[tool.id] || ['ai-game-ready-optimiser', 'small-physics-engine', 'mobile-ready-checker', 'optimise-glb'];
  }
  const seen = new Set([tool.id]);
  const out = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const t = getToolById(id);
    if (t && isListed(t) && (t.status === 'available' || t.status === 'beta')) {
      seen.add(id);
      out.push(t);
    }
  }
  return out.slice(0, 4);
}

function localRankTools(query, excludeId) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  if (!words.length) return [];
  const candidates = TOOLS.filter((t) => t.id !== excludeId && isListed(t) && (t.status === 'available' || t.status === 'beta'));
  return candidates
    .map((t) => {
      const hay = `${t.name} ${t.description || ''} ${(t.keywords || []).join(' ')}`.toLowerCase();
      let score = 0;
      for (const w of words) {
        if (t.name.toLowerCase().includes(w)) score += 4;
        else if (hay.includes(w)) score += 2;
      }
      return { tool: t, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.tool);
}

export function ToolChainCard(currentTool) {
  const liveTools = TOOLS.filter(
    (t) => t.id !== currentTool.id && isListed(t) && (t.status === 'available' || t.status === 'beta'),
  );
  if (!liveTools.length) return null;

  const section = document.createElement('section');
  section.className = 'tool-chain-card';
  section.setAttribute('aria-label', 'Continue in another Asset Bench tool');

  const optionsMarkup = CATEGORIES.map((cat) => {
    const items = liveTools.filter((t) => t.category === cat.id);
    if (!items.length) return '';
    return `<optgroup label="${esc(cat.label)}">${items
      .map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`)
      .join('')}</optgroup>`;
  }).join('');

  const initialSuggestions = defaultSuggestionsFor(currentTool);
  const initialSelected = initialSuggestions[0]?.id || liveTools[0].id;

  section.innerHTML = `
    <div class="tool-chain-ai">
      <div class="tool-chain-ai__left">
        <span class="tool-chain-ai__tag">✨ AI Next Step</span>
        <span class="tool-chain-ai__ctx" data-el="ctx" hidden></span>
        <div class="tool-chain-ai__chips" data-el="chips"></div>
      </div>
      <form class="tool-chain-ai__form" data-el="ai-form">
        <input
          type="text"
          class="tool-chain-ai__input"
          data-el="ai-input"
          placeholder="Ask AI what tool next… (e.g. ragdoll, LODs)"
          aria-label="Ask AI which Asset Bench tool to load next"
        />
        <button type="submit" class="tool-chain-ai__ask" data-el="ai-btn">Suggest</button>
      </form>
    </div>

    <div class="tool-chain-bar">
      <div class="tool-chain-bar__intro">
        <h2 class="tool-chain-bar__title">Load Another Tool Right Here</h2>
        <p class="tool-chain-bar__sub">Pick any Asset Bench tool from the menu to open the full tool inside this card.</p>
      </div>
      <div class="tool-chain-bar__controls">
        <label class="tool-chain-picker">
          <span class="tool-chain-picker__label">Choose Next Tool</span>
          <span class="tool-chain-select-wrap">
            <select class="tool-chain-select" data-el="select" aria-label="Choose next tool to load">
              <option value="">Select a tool to open below…</option>
              ${optionsMarkup}
            </select>
            <span class="tool-chain-select-caret" aria-hidden="true">▾</span>
          </span>
        </label>
        <button type="button" class="tool-chain-btn tool-chain-btn--primary" data-el="load-btn">Open tool ↓</button>
        <button type="button" class="tool-chain-btn" data-el="close-btn" hidden>Hide</button>
        <a class="tool-chain-btn" data-el="pop-link" href="/${esc(initialSelected)}" target="_blank" rel="noopener">Full page ↗</a>
      </div>
    </div>

    <div class="tool-chain-status" data-el="status" hidden>
      <span data-el="status-text"></span>
    </div>

    <div class="tool-chain-stage" data-el="stage" hidden>
      <iframe
        class="tool-chain-frame"
        data-el="frame"
        title="Next Asset Bench tool workspace"
        sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-popups"
        allow="fullscreen"
      ></iframe>
    </div>
  `;

  const chipsEl = section.querySelector('[data-el="chips"]');
  const ctxEl = section.querySelector('[data-el="ctx"]');
  const aiForm = section.querySelector('[data-el="ai-form"]');
  const aiInput = section.querySelector('[data-el="ai-input"]');
  const aiBtn = section.querySelector('[data-el="ai-btn"]');
  const selectEl = section.querySelector('[data-el="select"]');
  const loadBtn = section.querySelector('[data-el="load-btn"]');
  const closeBtn = section.querySelector('[data-el="close-btn"]');
  const popLink = section.querySelector('[data-el="pop-link"]');
  const statusBar = section.querySelector('[data-el="status"]');
  const statusText = section.querySelector('[data-el="status-text"]');
  const stageEl = section.querySelector('[data-el="stage"]');
  const frameEl = section.querySelector('[data-el="frame"]');

  let loadedToolId = '';
  let pendingHandoff = null;
  let frameReady = false; // the framed tool has said it's listening
  let lastFile = null; // the last GLB a tool on this page produced: { fileName, glbBytes, isRigged? }

  const setStatus = (msg) => {
    if (!msg) {
      statusBar.hidden = true;
      statusText.textContent = '';
    } else {
      statusBar.hidden = false;
      statusText.textContent = msg;
    }
  };

  const renderChips = (tools) => {
    chipsEl.innerHTML = tools
      .map(
        (t) =>
          `<button type="button" class="tool-chain-ai__chip${loadedToolId === t.id ? ' is-active' : ''}" data-tool-id="${esc(t.id)}">${esc(t.name)} →</button>`,
      )
      .join('');
  };

  renderChips(initialSuggestions);
  selectEl.value = initialSelected;
  popLink.href = getToolById(initialSelected)?.route || '/tools';

  const syncFrameScheme = () => {
    const scheme = document.documentElement.dataset.scheme || '';
    try {
      const doc = frameEl.contentDocument;
      if (doc?.documentElement) {
        if (scheme) doc.documentElement.dataset.scheme = scheme;
        else delete doc.documentElement.dataset.scheme;
      }
    } catch {
      // ignore cross-origin
    }
    try {
      frameEl.contentWindow?.postMessage({ type: 'assetbench:scheme', scheme }, '*');
    } catch {
      // ignore
    }
  };

  // Only once the tool says it's ready: a message sent earlier (on the frame's load event) can arrive before
  // anything is listening, and the model is lost.
  const deliverHandoff = () => {
    const intake = FRAME_INTAKE[loadedToolId];
    if (!pendingHandoff || !frameReady || !intake || !frameEl.contentWindow) return;
    const payload = pendingHandoff;
    pendingHandoff = null;
    const bytes = new Uint8Array(payload.glbBytes).slice().buffer;
    frameEl.contentWindow.postMessage(
      {
        type: intake.load,
        fileName: payload.fileName,
        glbBytes: bytes,
        isRigged: payload.isRigged,
        engines: payload.engines,
        autoFitPhysics: payload.autoFitPhysics ?? true,
      },
      location.origin,
      [bytes],
    );
  };

  async function loadToolInCard(toolId, handoffPayload = null) {
    const target = getToolById(toolId);
    if (!target) return;

    const alreadyOpen = loadedToolId === target.id;
    selectEl.value = target.id;
    popLink.href = target.route;
    loadedToolId = target.id;
    section.classList.add('is-open');
    stageEl.hidden = false;
    closeBtn.hidden = false;
    loadBtn.textContent = 'Reload';
    frameEl.title = `${target.name} — Next Tool Workspace`;
    chipsEl.querySelectorAll('.tool-chain-ai__chip').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.toolId === target.id);
    });

    const scheme = document.documentElement.dataset.scheme || '';
    let url = '';

    const intake = FRAME_INTAKE[target.id];
    const carried = handoffPayload?.glbBytes ? handoffPayload : null;
    if (DIRECT_FRAME_TOOLS[target.id]) {
      const query = new URLSearchParams();
      if (target.id === 'small-physics-engine') {
        if (carried?.engines?.[0]) query.set('engine', carried.engines[0]);
      } else if (scheme) query.set('scheme', scheme);
      const base = DIRECT_FRAME_TOOLS[target.id];
      url = query.size ? `${base}${base.includes('?') ? '&' : '?'}${query}` : base;
      if (carried && intake) {
        const engNames = (carried.engines || []).map((e) => ENGINE_LABELS[e] || e).join(' + ');
        setStatus(`${target.name} is opening ${carried.fileName}${engNames ? ` · Target: ${engNames}` : ''}`);
      } else {
        setStatus(`Running ${target.name} inside this workspace.`);
      }
    } else {
      let routeUrl = target.route;
      if (handoffPayload?.glbBytes) {
        try {
          const bytes = handoffPayload.glbBytes instanceof Uint8Array
            ? handoffPayload.glbBytes
            : new Uint8Array(handoffPayload.glbBytes);
          const file = new File([bytes], handoffPayload.fileName || 'model.glb', { type: 'model/gltf-binary' });
          routeUrl = await handOff(file, target.route, { sourceToolId: currentTool.id });
          setStatus(`Handed ${file.name} directly into ${target.name}.`);
        } catch {
          setStatus(`Running ${target.name} inside this workspace.`);
        }
      } else {
        setStatus(`Running ${target.name} inside this workspace.`);
      }
      const sep = routeUrl.includes('?') ? '&' : '?';
      url = `${routeUrl}${sep}widget=1&embedded=1${scheme ? `&scheme=${encodeURIComponent(scheme)}` : ''}`;
    }

    pendingHandoff = intake ? carried : null;
    // The tool is already open in the card: give it the new model without a reload
    if (carried && intake && alreadyOpen && frameReady) {
      deliverHandoff();
    } else {
      frameReady = false;
      frameEl.style.height = '';
      frameEl.src = url;
    }

    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  frameEl.addEventListener('load', () => {
    syncFrameScheme();
  });

  selectEl.addEventListener('change', () => {
    const id = selectEl.value;
    if (!id) return;
    popLink.href = getToolById(id)?.route || '/tools';
    void loadToolInCard(id, lastFile);
  });

  loadBtn.addEventListener('click', () => {
    const id = selectEl.value || initialSelected;
    if (id) void loadToolInCard(id, lastFile);
  });

  closeBtn.addEventListener('click', () => {
    stageEl.hidden = true;
    closeBtn.hidden = true;
    section.classList.remove('is-open');
    loadBtn.textContent = 'Open tool ↓';
    loadedToolId = '';
    frameEl.src = 'about:blank';
    setStatus('');
    chipsEl.querySelectorAll('.tool-chain-ai__chip').forEach((btn) => btn.classList.remove('is-active'));
  });

  chipsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.tool-chain-ai__chip');
    if (!btn?.dataset.toolId) return;
    void loadToolInCard(btn.dataset.toolId, lastFile);
  });

  aiForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = aiInput.value.trim();
    if (q.length < 2) {
      renderChips(defaultSuggestionsFor(currentTool));
      return;
    }
    aiBtn.disabled = true;
    aiBtn.textContent = 'Thinking…';
    try {
      let suggested = [];
      try {
        const res = await fetch('/api/ai/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q }),
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) {
          const data = await res.json();
          suggested = (data?.tools || [])
            .map((x) => getToolById(x.id))
            .filter((t) => t && t.id !== currentTool.id && isListed(t))
            .slice(0, 4);
        }
      } catch {
        // fallback to local matcher below
      }
      if (!suggested.length) {
        suggested = localRankTools(q, currentTool.id);
      }
      if (suggested.length) {
        renderChips(suggested);
        ctxEl.hidden = false;
        ctxEl.textContent = `AI picks for "${q.slice(0, 32)}":`;
      } else {
        ctxEl.hidden = false;
        ctxEl.textContent = `No exact match for "${q.slice(0, 28)}" — try the dropdown`;
      }
    } finally {
      aiBtn.disabled = false;
      aiBtn.textContent = 'Suggest';
    }
  });

  const onMessage = (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;

    if (e.source === frameEl.contentWindow && d.type === FRAME_INTAKE[loadedToolId]?.ready) {
      frameReady = true;
      deliverHandoff();
      return;
    }

    if (d.type === 'assetbench:chain-offer' && d.glbBytes) {
      remember({ fileName: d.fileName, glbBytes: d.glbBytes, isRigged: d.isRigged });
      return;
    }

    if (d.type === 'assetbench:height' && e.source === frameEl.contentWindow && typeof d.height === 'number') {
      const h = Math.max(820, Math.min(3400, Math.ceil(d.height) + 16));
      frameEl.style.height = `${h}px`;
      return;
    }

    if (d.type === 'assetbench:model-context') {
      const parts = [];
      if (d.fileName) parts.push(d.fileName);
      if (d.rigStandard) parts.push(d.rigStandard);
      if (d.optimised && d.preset) parts.push(`Optimised (${d.preset})`);
      if (parts.length) {
        ctxEl.hidden = false;
        ctxEl.textContent = parts.join(' · ');
      }
      renderChips(defaultSuggestionsFor(currentTool, d));
      return;
    }

    if (d.type === 'assetbench:chain-tool' && typeof d.toolId === 'string') {
      void loadToolInCard(d.toolId, d);
    }
  };

  function remember(file) {
    lastFile = file;
    ctxEl.hidden = false;
    ctxEl.textContent = `${file.fileName} goes with you`;
  }

  // A GLB saved by a tool on the page itself (Reduce Polys, Optimise GLB...)
  const onFileOut = async (e) => {
    const { url, name } = e.detail;
    if (!/\.glb$/i.test(name) || !url.startsWith('blob:')) return;
    try {
      const glbBytes = await (await fetch(url)).arrayBuffer();
      remember({ fileName: name, glbBytes });
    } catch {
      // the tool already released the file
    }
  };
  window.addEventListener('assetbench:file-out', onFileOut);
  window.addEventListener('message', onMessage);

  const schemeObserver = new MutationObserver(syncFrameScheme);
  schemeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-scheme'],
  });

  return {
    el: section,
    destroy() {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('assetbench:file-out', onFileOut);
      schemeObserver.disconnect();
    },
  };
}
