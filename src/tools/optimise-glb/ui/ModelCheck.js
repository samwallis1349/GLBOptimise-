import { store } from '../app/state.js';
import { evaluateRecommendations, RECOMMENDATION_RULES } from '../config/recommendations.js';
import { handOff } from '../../../shared/storage/handoff.js';
import { navigate } from '../../../app/router.js';

const WARNING_ICON = '<path d="M12 9v4M12 17h.01M10.29 3.86 1.82 18a1.5 1.5 0 0 0 1.29 2.25h17.78A1.5 1.5 0 0 0 22.18 18L13.71 3.86a1.5 1.5 0 0 0-2.42 0Z"/>';

/** @returns {() => void} unsubscribe, so the tool can clean up on unmount */
export function initModelCheck() {
  const unsubscribe = store.subscribe((state) => render(state));
  render(store.get());
  const list = document.getElementById('model-check-list');
  list.addEventListener('click', onAction);
  return () => {
    unsubscribe();
    list.removeEventListener('click', onAction);
  };
}

/** "Compress Textures →" etc.: open that tool with this model already loaded (no re-upload). */
async function onAction(event) {
  const button = event.target.closest('button[data-route][data-model-id]');
  if (!button || button.disabled) return;
  const model = store.get().models.find((m) => m.id === button.dataset.modelId);
  if (!model?.file) return;
  const label = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Opening…';
  try {
    navigate(await handOff(model.file, button.dataset.route, { sourceToolId: 'optimise-glb', analysis: model.analysis }));
  } catch (error) {
    // IndexedDB unavailable (private mode etc.): still open the tool, the user drops the file there.
    console.warn('[model check] hand-off failed', error);
    navigate(button.dataset.route);
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = label;
    }
  }
}

function render(state) {
  const list = document.getElementById('model-check-list');
  const model = state.models.find((m) => m.id === state.selectedModelId) || null;

  if (!model || !model.analysis) {
    list.innerHTML = '<div class="check-empty">Load a model to see optimisation opportunities.</div>';
    return;
  }

  const isBatch = state.models.length > 1;
  const items = isBatch ? buildBatchItems(state.models) : buildSingleItems(model);

  if (!items.length) {
    list.innerHTML = '<div class="check-empty">No optimisation opportunities detected — this model looks efficient already.</div>';
    return;
  }

  // Rebuilt from scratch on every render, so each card carries its own
  // stable data-layout-id — the layout editor's MutationObserver spots them
  // as they appear and reapplies any saved position.
  list.innerHTML = items
    .map(
      (item, index) => `
        <div class="check-item"
             data-layout-editable data-layout-lock-children
             data-layout-id="check-item:${escapeAttr(item.id || index)}"
             data-layout-name="Check: ${escapeAttr(item.title)}">
          <svg class="check-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${WARNING_ICON}</svg>
          <div class="check-item-body">
            <div class="check-item-title">${item.title}</div>
            <div class="check-item-desc">${item.description}</div>
            <div class="check-item-action">
              ${item.targets
                .map(
                  (target) => `<button class="og-btn og-btn-secondary" type="button"
                    data-route="${escapeAttr(item.route)}" data-model-id="${escapeAttr(target.id)}"
                    data-tooltip="Opens ${escapeAttr(item.toolName)} with ${escapeAttr(target.name)} already loaded">
                    ${item.targets.length > 1 ? `${escapeHtml(target.name)} → ${escapeHtml(item.toolName)}` : item.action}
                  </button>`
                )
                .join('')}
            </div>
          </div>
        </div>`
    )
    .join('');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const toolName = (action) => action.replace(/\s*→\s*$/, '');

function buildSingleItems(model) {
  return evaluateRecommendations(model.analysis).map((item) => ({
    ...item,
    toolName: toolName(item.action),
    targets: [{ id: model.id, name: model.name }],
  }));
}

function buildBatchItems(models) {
  const withHighRes = models.filter(
    (m) => m.analysis && evaluateRecommendations(m.analysis).some((r) => r.id === 'HIGH_RES_TEXTURE')
  );
  const withHighGeo = models.filter(
    (m) => m.analysis && evaluateRecommendations(m.analysis).some((r) => r.id === 'HIGH_GEOMETRY')
  );

  const items = [];
  if (withHighRes.length) {
    items.push({
      id: 'BATCH_HIGH_RES_TEXTURE',
      title: `${withHighRes.length} MODEL${withHighRes.length === 1 ? '' : 'S'} CONTAIN 4K TEXTURES`,
      description: `${withHighRes.map((m) => escapeHtml(m.name)).join(', ')}`,
      action: RECOMMENDATION_RULES.HIGH_RES_TEXTURE.action,
      route: RECOMMENDATION_RULES.HIGH_RES_TEXTURE.route,
      toolName: toolName(RECOMMENDATION_RULES.HIGH_RES_TEXTURE.action),
      targets: withHighRes.map((m) => ({ id: m.id, name: m.name })),
    });
  }
  if (withHighGeo.length) {
    items.push({
      id: 'BATCH_HIGH_GEOMETRY',
      title: `${withHighGeo.length} MODEL${withHighGeo.length === 1 ? '' : 'S'} EXCEED 100K TRIANGLES`,
      description: `${withHighGeo.map((m) => escapeHtml(m.name)).join(', ')}`,
      action: RECOMMENDATION_RULES.HIGH_GEOMETRY.action,
      route: RECOMMENDATION_RULES.HIGH_GEOMETRY.route,
      toolName: toolName(RECOMMENDATION_RULES.HIGH_GEOMETRY.action),
      targets: withHighGeo.map((m) => ({ id: m.id, name: m.name })),
    });
  }
  return items;
}
