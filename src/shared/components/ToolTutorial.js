import { createStudioTutorial } from '../studio/StudioTutorial.js';
import { getToolGuide } from '../config/toolGuides.js';
import '../studio/studio.css';

function pickStepTarget(container, index, total) {
  if (!container) return null;
  const iframe = container.querySelector('iframe');
  if (iframe) return iframe;

  const findFirst = (selectors) => {
    for (const sel of selectors) {
      const el = container.querySelector(sel);
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) return el;
    }
    return null;
  };

  if (index === 0) {
    return (
      findFirst([
        '.iso-upload',
        '.dropzone',
        '.drop-zone',
        '.vf-dropzone',
        '.upload-zone',
        '[data-dropzone]',
        'input[type="file"]',
      ])?.closest('section, .card, .dropzone, .iso-upload, div') || null
    );
  }
  if (index === total - 1) {
    return (
      findFirst([
        '[data-generate]',
        '[data-export]',
        '[data-download]',
        '.iso-primary',
        '.btn--primary',
        'button[type="submit"]',
      ]) || null
    );
  }
  if (index === 1) {
    return (
      findFirst([
        '.iso-viewport',
        '.vf-stage',
        '.viewport',
        'canvas',
        'fieldset',
        'aside',
      ]) || null
    );
  }
  return findFirst(['.iso-controls', 'aside', 'fieldset', '.controls', 'section']) || null;
}

function stepTitleFromText(text, index, total, toolName) {
  if (index === 0) return `1. Load into ${toolName}`;
  if (index === total - 1) return `${index + 1}. Export & Download`;
  const firstClause = String(text || '').split(/[.,:—–]/)[0].trim();
  const short = firstClause.length > 38 ? `${firstClause.slice(0, 35)}…` : firstClause;
  return `${index + 1}. ${short || 'Configure & Preview'}`;
}

/**
 * Mounts a unified interactive in-tool tutorial (spotlight prompt + "? Tutorial" button)
 * for any tool that does not already mount its own `createStudioTutorial`.
 *
 * Returns `{ button, destroy }` or `null` if the tool already has a tutorial.
 */
export function mountToolTutorial(tool, container, { autoStart = true } = {}) {
  if (!tool || !container) return null;
  if (container.querySelector('.ab-studio-tour')) return null;

  const guide = getToolGuide(tool.id);
  const rawSteps = guide?.steps?.length
    ? guide.steps
    : [
        `Drop or select your file to load it into ${tool.name}.`,
        `Adjust the settings and inspect the live preview directly in your browser.`,
        `Click Export / Download to save your finished asset locally.`,
      ];

  const steps = rawSteps.map((body, idx) => ({
    title: guide?.stepTitles?.[idx] ? `${idx + 1}. ${guide.stepTitles[idx]}` : stepTitleFromText(body, idx, rawSteps.length, tool.name),
    body,
    getTarget: () => pickStepTarget(container, idx, rawSteps.length),
  }));

  const tutorial = createStudioTutorial({
    storageKey: `ab-tour-${tool.id}-v1`,
    steps,
  });

  container.appendChild(tutorial.el);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tool-tutorial-btn';
  btn.innerHTML = `<span class="tool-tutorial-btn__q" aria-hidden="true">?</span><span>Tutorial (${steps.length} steps)</span>`;
  btn.title = `Open interactive ${tool.name} walkthrough`;
  btn.addEventListener('click', () => tutorial.start(0));

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && tutorial.isOpen()) tutorial.close();
  };
  window.addEventListener('keydown', onKeyDown);

  // the v2 tool layout (ToolLayout.js) keeps the tour behind a button lower down: no overlay over the tool
  const tourTimer = autoStart && window.setTimeout(() => {
    if (!tutorial.hasCompleted() && document.body.contains(container)) {
      tutorial.start(0);
    }
  }, 700);

  return {
    button: btn,
    destroy() {
      window.clearTimeout(tourTimer);
      window.removeEventListener('keydown', onKeyDown);
      tutorial.destroy();
    },
  };
}
