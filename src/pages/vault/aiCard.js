import { AI_MODELS, AI_PROMPTS } from './vaultCatalog.js';

/**
 * The Vault's small AI generation card, kept separate from the gallery so it
 * can be moved, restyled or dropped on its own. UI only: no model is
 * connected yet, so Generate just says so.
 *
 * @param {HTMLElement} slot  where the card goes
 */
export function mountAiCard(slot) {
  const free = AI_MODELS.filter((m) => m.tier === 'free');
  const paid = AI_MODELS.filter((m) => m.tier === 'paid');
  const card = document.createElement('aside');
  card.className = 'vlt-ai';
  card.setAttribute('aria-label', 'AI asset generator');
  card.innerHTML = `
    <div class="vlt-ai__head"><span class="vlt-ai__spark">✦</span><h2>Generate an asset</h2><span class="vlt-ai__beta">Preview</span></div>
    <label class="vlt-ai__label" for="vlt-model">Model</label>
    <select id="vlt-model" class="vlt-ai__select" data-model>
      <optgroup label="Free">${free.map((m) => `<option value="${m.id}">${m.label} · Free</option>`).join('')}</optgroup>
      <optgroup label="Paid · All Access">${paid.map((m) => `<option value="${m.id}">${m.label} · Pro</option>`).join('')}</optgroup>
    </select>
    <span class="vlt-ai__label">Starter prompts</span>
    <div class="vlt-ai__chips" role="group" aria-label="Starter prompts">
      ${AI_PROMPTS.map((p, i) => `<button type="button" class="vlt-chip" data-prompt="${i}" aria-pressed="false">${p.label}</button>`).join('')}
    </div>
    <textarea class="vlt-ai__prompt" rows="3" placeholder="Describe the asset, e.g. a 30° isometric watchtower, transparent background" aria-label="Prompt" data-ai-prompt></textarea>
    <div class="vlt-ai__row">
      <select class="vlt-ai__select vlt-ai__select--angle" aria-label="Camera angle" data-ai-angle>
        <option>25°</option><option>26.6° (2:1)</option><option selected>30°</option><option>Front 0°</option><option>Top-down 90°</option>
      </select>
      <button type="button" class="vlt-btn vlt-btn--gold" data-generate>Generate</button>
    </div>
    <p class="vlt-ai__note" role="status" aria-live="polite" data-ai-note>Pick a starter prompt or write your own.</p>`;
  slot.appendChild(card);

  const q = (s) => card.querySelector(s);
  const note = (text, warn = false, free = false) => { const n = q('[data-ai-note]'); n.textContent = text; n.classList.toggle('is-warn', warn); n.classList.toggle('is-free', free); };

  q('[data-model]').addEventListener('change', (e) => {
    const m = AI_MODELS.find((x) => x.id === e.target.value);
    note(m.tier === 'paid' ? `${m.label} is a paid model, included with All Access.` : `${m.label} is free to try.`, false, m.tier === 'free');
  });
  card.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-prompt]');
    if (chip) {
      q('[data-ai-prompt]').value = AI_PROMPTS[Number(chip.dataset.prompt)].text;
      card.querySelectorAll('[data-prompt]').forEach((b) => { b.classList.toggle('is-active', b === chip); b.setAttribute('aria-pressed', String(b === chip)); });
      note('Starter prompt loaded. Edit it or press Generate.');
      return;
    }
    if (e.target.closest('[data-generate]')) {
      if (!q('[data-ai-prompt]').value.trim()) { note('Write a prompt or pick a starter one first.', true); return; }
      const m = AI_MODELS.find((x) => x.id === q('[data-model]').value);
      note(`Generation with ${m.label} isn't switched on yet. This card is a preview of the layout.`, true);
    }
  });
}
