import { toolClip } from '../config/toolClips.js';
import { TOOL_GUIDES } from '../config/toolGuides.js';
import { iconSvg } from '../utils/icons.js';
import { escapeHtml } from './ToolCard.js';

/**
 * "See it in 5 seconds" under every tool: a balanced 2-column studio card.
 * Left side: the 5-second muted looping preview clip (lazy-loaded via IntersectionObserver).
 * Right side: useful quick-start workflow steps, key features, and a jump-back-to-tool link.
 *
 * @param {import('../config/tools.js').TOOLS[number]} tool
 * @returns {HTMLElement|null}
 */
export function ToolClip(tool) {
  const clip = toolClip(tool.id);
  if (!clip) return null;

  const guide = TOOL_GUIDES[tool.id];
  const steps = (guide?.steps ?? []).slice(0, 4);
  const features = (tool.features ?? []).slice(0, 3);

  const section = document.createElement('section');
  section.className = 'tool-clip container';
  section.innerHTML = `
    <div class="tool-clip__card">
      <div class="tool-clip__media">
        <video class="tool-clip__video" poster="${clip.poster}" muted loop playsinline preload="none" aria-label="${escapeHtml(tool.name)} 5-second preview"></video>
        <span class="tool-clip__badge">5s Preview</span>
      </div>

      <div class="tool-clip__info">
        <div class="tool-clip__eyebrow">Quick Walkthrough · 100% Browser-Local</div>
        <h2 class="tool-clip__title">See ${escapeHtml(tool.name)} in 5 seconds</h2>
        <p class="tool-clip__desc">${escapeHtml(tool.description)}</p>

        ${
          features.length
            ? `<ul class="tool-clip__chips">
                ${features
                  .map(
                    (f) =>
                      `<li class="tool-clip__chip">${iconSvg(f.icon, { class: 'tool-clip__chip-icon' })}<span>${escapeHtml(f.label)}</span></li>`,
                  )
                  .join('')}
              </ul>`
            : ''
        }

        ${
          steps.length
            ? `<ol class="tool-clip__steps">
                ${steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
              </ol>`
            : ''
        }

        <div class="tool-clip__foot">
          <span class="tool-clip__privacy">🔒 Runs locally in your browser — nothing uploaded</span>
          <button type="button" class="tool-clip__top-btn">↑ Back to tool</button>
        </div>
      </div>
    </div>
  `;

  section.querySelector('.tool-clip__top-btn')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const video = section.querySelector('video');
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!section.isConnected) return observer.disconnect();
      if (entry.isIntersecting) {
        if (!video.src) video.src = clip.src;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    },
    { threshold: 0.35 },
  );
  observer.observe(section);

  return section;
}
