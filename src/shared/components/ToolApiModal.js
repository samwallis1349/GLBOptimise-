import { iconSvg } from '../utils/icons.js';
import { escapeHtml } from './ToolCard.js';
import { openApiPanel, trackApiEvent } from './ApiLaunchModal.js';

const KEY_STORAGE = 'ab_api_key';
const KEY_EVENT = 'assetbench:apikey';

export function getStoredApiKey() {
  try {
    return localStorage.getItem(KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setStoredApiKey(key) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {}
  window.dispatchEvent(new CustomEvent(KEY_EVENT, { detail: { key } }));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function requestFreeApiKey() {
  const res = await fetch('/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!res.ok) {
    let msg = res.statusText || 'Could not generate key';
    try {
      const j = await res.json();
      if (j?.error?.message) msg = j.error.message;
    } catch {}
    throw new Error(msg);
  }
  const data = await res.json();
  if (!data?.key) throw new Error('No key returned from server.');
  setStoredApiKey(data.key);
  trackApiEvent('api_key_generated');
  return data;
}

/**
 * Small inline card where visitors can generate and copy a free AssetBench API key
 * in one click (no sign-up), synced with /docs/index.html via localStorage `ab_api_key`.
 */
export function ApiKeyCard({ compact = false } = {}) {
  const card = document.createElement('div');
  card.className = compact ? 'api-key-card api-key-card--compact' : 'api-key-card';

  const existing = getStoredApiKey();

  card.innerHTML = `
    <div class="api-key-card__info">
      <div class="api-key-card__head">
        <span class="api-key-card__icon" aria-hidden="true">${iconSvg('key', { class: 'api-key-card__svg' })}</span>
        <strong class="api-key-card__title">Free AI / API Key</strong>
        <span class="api-key-card__tag">No sign-up · 100 ops/mo</span>
      </div>
      ${
        compact
          ? '<p class="api-key-card__sub">Generate a free key in one click — checks &amp; polygon reduction are free.</p>'
          : '<p class="api-key-card__sub">Use AssetBench from VS Code, Cursor or Claude — e.g. <code>"Send to AssetBench reduce polygons"</code>.</p>'
      }
    </div>
    <div class="api-key-card__controls">
      <input
        type="text"
        class="api-key-card__input"
        value="${escapeHtml(existing)}"
        placeholder="Click Generate for a free key…"
        spellcheck="false"
        autocomplete="off"
        aria-label="AssetBench API key"
      />
      <div class="api-key-card__btns">
        <button type="button" class="api-key-card__gen">${existing ? 'New key' : 'Generate key'}</button>
        <button type="button" class="api-key-card__copy" ${existing ? '' : 'disabled'}>Copy</button>
        ${compact ? '' : '<a class="api-key-card__docs" href="/docs/">Sandbox →</a>'}
      </div>
    </div>
    <p class="api-key-card__status" role="status" aria-live="polite"></p>
  `;

  const input = card.querySelector('.api-key-card__input');
  const genBtn = card.querySelector('.api-key-card__gen');
  const copyBtn = card.querySelector('.api-key-card__copy');
  const statusEl = card.querySelector('.api-key-card__status');
  const docsLink = card.querySelector('.api-key-card__docs');

  let confirmReplace = false;

  const syncKey = (val) => {
    input.value = val;
    copyBtn.disabled = !val;
    genBtn.textContent = val ? 'New key' : 'Generate key';
  };

  const onExternalKey = (e) => {
    if (!card.isConnected) {
      window.removeEventListener(KEY_EVENT, onExternalKey);
      return;
    }
    const next = e.detail?.key ?? getStoredApiKey();
    if (input.value !== next) syncKey(next);
  };
  window.addEventListener(KEY_EVENT, onExternalKey);

  input.addEventListener('input', () => {
    const val = input.value.trim();
    copyBtn.disabled = !val;
    genBtn.textContent = val ? 'New key' : 'Generate key';
    confirmReplace = false;
    setStoredApiKey(val);
  });

  genBtn.addEventListener('click', async () => {
    const current = input.value.trim();
    if (current && !confirmReplace) {
      confirmReplace = true;
      statusEl.className = 'api-key-card__status is-warn';
      statusEl.textContent = 'You already have a key saved. Click again to replace it (your old key will stop working).';
      return;
    }
    confirmReplace = false;
    genBtn.disabled = true;
    genBtn.textContent = 'Generating…';
    statusEl.className = 'api-key-card__status';
    statusEl.textContent = 'Creating your free API key…';
    try {
      const data = await requestFreeApiKey();
      syncKey(data.key);
      statusEl.className = 'api-key-card__status is-ok';
      statusEl.textContent = data.replacedPreviousKey
        ? 'New free key generated & saved in this browser. Copy it somewhere safe.'
        : 'Free key generated & saved in this browser. Copy it somewhere safe.';
    } catch (err) {
      statusEl.className = 'api-key-card__status is-err';
      statusEl.textContent = err instanceof Error ? err.message : 'Could not generate key.';
      genBtn.textContent = current ? 'New key' : 'Generate key';
    } finally {
      genBtn.disabled = false;
    }
  });

  copyBtn.addEventListener('click', async () => {
    const val = input.value.trim();
    if (!val) return;
    const ok = await copyText(val);
    copyBtn.textContent = ok ? 'Copied ✓' : 'Select';
    setTimeout(() => {
      copyBtn.textContent = 'Copy';
    }, 1800);
  });

  if (docsLink) {
    docsLink.addEventListener('click', (e) => {
      e.preventDefault();
      openApiPanel();
    });
  }

  return card;
}

/**
 * Per-tool AI / API modal opened from any API-capable tool card's "AI / API" button.
 * Shows the exact VS Code / AI command (e.g. "Send to AssetBench reduce polygons"),
 * an inline 1-click Free API Key generator, and the 1-line MCP setup snippet.
 */
export function openToolApiModal(tool) {
  if (!tool?.api) return;
  document.querySelector('.tool-api-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'welcome-modal-overlay tool-api-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'tool-api-title');

  const buildSnippets = (apiKey) => {
    const k = apiKey || 'YOUR_API_KEY';
    return {
      vscode: `{
  "mcpServers": {
    "assetbench": {
      "command": "npx",
      "args": ["-y", "assetbench-mcp"],
      "env": { "ASSETBENCH_API_KEY": "${k}" }
    }
  }
}`,
      claude: `claude mcp add assetbench -e ASSETBENCH_API_KEY=${k} -- npx -y assetbench-mcp`,
    };
  };

  overlay.innerHTML = `
    <div class="welcome-modal tool-api-modal">
      <button class="welcome-modal__close" type="button" aria-label="Close">✕</button>
      <div class="tool-api-modal__head">
        <span class="tool-api-modal__icon" aria-hidden="true">${iconSvg(tool.icon)}</span>
        <div class="tool-api-modal__titles">
          <div class="tool-api-modal__eyebrow">
            <span>AI / API Ready</span>
            ${tool.api.free ? '<span class="tool-api-modal__free">Free endpoint</span>' : ''}
          </div>
          <h2 class="tool-api-modal__title" id="tool-api-title">${escapeHtml(tool.name)}</h2>
          <code class="tool-api-modal__endpoint">${escapeHtml(tool.api.endpoint)}</code>
        </div>
      </div>

      <div class="tool-api-modal__section">
        <div class="tool-api-modal__label">
          <span>${iconSvg('terminal', { class: 'tool-api-modal__mini-icon' })} Command for AI in VS Code / Cursor / Claude</span>
          <button type="button" class="tool-api-modal__copy-cmd">Copy command</button>
        </div>
        <div class="tool-api-modal__cmd-box">
          <code>${escapeHtml(tool.api.vsCommand)}</code>
        </div>
        <p class="tool-api-modal__hint">Type or paste this in VS Code Copilot Chat, Cursor, or Claude Code once connected.</p>
      </div>

      <div class="tool-api-modal__keyslot"></div>

      <div class="tool-api-modal__section">
        <div class="tool-api-modal__label">
          <span>Connect in VS Code / Claude (1-time setup)</span>
          <div class="tool-api-modal__tabs" role="tablist">
            <button type="button" role="tab" class="tool-api-modal__tab" data-tab="vscode" aria-selected="true">VS Code / Cursor</button>
            <button type="button" role="tab" class="tool-api-modal__tab" data-tab="claude" aria-selected="false">Claude Code</button>
          </div>
        </div>
        <div class="tool-api-modal__codewrap">
          <pre class="tool-api-modal__code"><code></code></pre>
          <button type="button" class="tool-api-modal__copy-setup">Copy</button>
        </div>
      </div>

      <div class="tool-api-modal__footer">
        <a class="btn btn--primary tool-api-modal__open" href="${tool.route}">Open ${escapeHtml(tool.name)} →</a>
        <button type="button" class="btn btn--secondary tool-api-modal__sandbox">Open API Sandbox</button>
      </div>
    </div>
  `;

  overlay.querySelector('.tool-api-modal__keyslot').appendChild(ApiKeyCard({ compact: true }));

  let activeTab = 'vscode';
  const setupCode = overlay.querySelector('.tool-api-modal__code code');
  const copySetupBtn = overlay.querySelector('.tool-api-modal__copy-setup');
  const copyCmdBtn = overlay.querySelector('.tool-api-modal__copy-cmd');

  const renderSnippet = () => {
    const snippets = buildSnippets(getStoredApiKey());
    setupCode.textContent = snippets[activeTab];
  };
  renderSnippet();

  const onKeySync = () => {
    if (!overlay.isConnected) {
      window.removeEventListener(KEY_EVENT, onKeySync);
      return;
    }
    renderSnippet();
  };
  window.addEventListener(KEY_EVENT, onKeySync);

  overlay.querySelectorAll('.tool-api-modal__tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      overlay.querySelectorAll('.tool-api-modal__tab').forEach((b) => {
        b.setAttribute('aria-selected', String(b === btn));
      });
      renderSnippet();
      copySetupBtn.textContent = 'Copy';
    });
  });

  copyCmdBtn.addEventListener('click', async () => {
    const ok = await copyText(tool.api.vsCommand);
    copyCmdBtn.textContent = ok ? 'Copied ✓' : 'Select';
    if (ok) trackApiEvent('tool_api_cmd_copy');
    setTimeout(() => {
      copyCmdBtn.textContent = 'Copy command';
    }, 1800);
  });

  copySetupBtn.addEventListener('click', async () => {
    const snippets = buildSnippets(getStoredApiKey());
    const ok = await copyText(snippets[activeTab]);
    copySetupBtn.textContent = ok ? 'Copied ✓' : 'Select';
    if (ok) trackApiEvent('mcp_copy');
    setTimeout(() => {
      copySetupBtn.textContent = 'Copy';
    }, 1800);
  });

  const previousFocus = document.activeElement;
  const onKeydown = (e) => {
    if (e.key === 'Escape') close();
  };
  const close = () => {
    overlay.classList.add('welcome-modal-overlay--closing');
    document.removeEventListener('keydown', onKeydown);
    window.removeEventListener(KEY_EVENT, onKeySync);
    setTimeout(() => {
      overlay.remove();
      previousFocus?.focus?.();
    }, 220);
  };

  overlay.querySelector('.welcome-modal__close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelector('.tool-api-modal__sandbox').addEventListener('click', () => {
    close();
    openApiPanel();
  });
  overlay.querySelector('.tool-api-modal__open').addEventListener('click', close);

  document.addEventListener('keydown', onKeydown);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('welcome-modal-overlay--open'));
  copyCmdBtn.focus({ preventScroll: true });
  trackApiEvent('tool_api_modal_open');
  return close;
}
