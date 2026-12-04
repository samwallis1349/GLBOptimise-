/**
 * Shared in-tool guided tutorial prompts (can skip one step at a time — never skip all).
 * Highlights each target element with a brand-red spotlight and positions a crisp dark-glass
 * prompt card directly beside it.
 */

export function createStudioTutorial({ storageKey, steps = [], onFinish } = {}) {
  let index = -1;
  let activeTarget = null;

  const card = document.createElement('aside');
  card.className = 'ab-studio-tour';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('aria-label', 'How to use tutorial');
  card.hidden = true;

  const head = document.createElement('div');
  head.className = 'ab-studio-tour__head';
  const stepBadge = document.createElement('span');
  stepBadge.className = 'ab-studio-spec ab-studio-spec--accent';
  const headRight = document.createElement('div');
  headRight.className = 'ab-studio-tour__head-right';
  const dots = document.createElement('div');
  dots.className = 'ab-studio-tour__dots';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ab-studio-tour__close';
  closeBtn.setAttribute('aria-label', 'Close tutorial');
  closeBtn.title = 'Close tutorial';
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => finish());
  headRight.append(dots, closeBtn);
  head.append(stepBadge, headRight);

  const titleEl = document.createElement('h3');
  titleEl.className = 'ab-studio-tour__title';

  const bodyEl = document.createElement('p');
  bodyEl.className = 'ab-studio-tour__body';

  const actions = document.createElement('div');
  actions.className = 'ab-studio-tour__actions';

  const skipOneBtn = document.createElement('button');
  skipOneBtn.type = 'button';
  skipOneBtn.className = 'ab-studio-btn';
  skipOneBtn.textContent = 'Skip step';
  skipOneBtn.title = 'Skip only this step and continue to the next prompt';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'ab-studio-btn ab-studio-tour__next';
  nextBtn.textContent = 'Next →';

  actions.append(skipOneBtn, nextBtn);
  card.append(head, titleEl, bodyEl, actions);

  function clearHighlight() {
    if (activeTarget) {
      activeTarget.classList.remove('ab-studio-tour-target');
      activeTarget = null;
    }
  }

  function positionCard(target) {
    if (!target) {
      card.style.left = '50%';
      card.style.top = '96px';
      card.style.transform = 'translateX(-50%)';
      return;
    }
    card.style.transform = 'none';
    const rect = target.getBoundingClientRect();
    const cw = Math.min(392, window.innerWidth - 24);
    const ch = card.offsetHeight || 210;
    const gap = 12;

    let left = rect.left + rect.width / 2 - cw / 2;
    left = Math.max(12, Math.min(window.innerWidth - cw - 12, left));

    let top = rect.bottom + gap;
    if (top + ch > window.innerHeight - 12) {
      top = rect.top - ch - gap;
    }
    if (top < 72) {
      // Fallback: place to the left or right of target when target is tall (e.g. Stage)
      if (rect.right + gap + cw <= window.innerWidth - 12) {
        left = rect.right + gap;
        top = Math.max(76, Math.min(window.innerHeight - ch - 12, rect.top + 24));
      } else if (rect.left - gap - cw >= 12) {
        left = rect.left - gap - cw;
        top = Math.max(76, Math.min(window.innerHeight - ch - 12, rect.top + 24));
      } else {
        top = 76;
      }
    }

    card.style.width = `${cw}px`;
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  }

  function renderStep() {
    clearHighlight();
    if (index < 0 || index >= steps.length) {
      finish();
      return;
    }

    const step = steps[index];
    step.beforeShow?.();

    const target = typeof step.getTarget === 'function' ? step.getTarget() : null;
    if (target) {
      activeTarget = target;
      activeTarget.classList.add('ab-studio-tour-target');
    }

    stepBadge.textContent = `GUIDE · STEP ${index + 1} / ${steps.length}`;
    titleEl.textContent = step.title;
    bodyEl.textContent = step.body;

    dots.innerHTML = steps
      .map(
        (_, i) =>
          `<span class="ab-studio-tour__dot${i === index ? ' is-current' : i < index ? ' is-done' : ''}"></span>`
      )
      .join('');

    const isLast = index === steps.length - 1;
    skipOneBtn.hidden = isLast;
    nextBtn.textContent = isLast ? 'Got it · Finish' : 'Next →';

    card.hidden = false;
    window.requestAnimationFrame(() => positionCard(target));
  }

  function advance() {
    if (index < steps.length - 1) {
      index += 1;
      renderStep();
    } else {
      finish();
    }
  }

  function finish() {
    clearHighlight();
    index = -1;
    card.hidden = true;
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, 'done');
      } catch {
        // ignore storage errors
      }
    }
    onFinish?.();
  }

  function start(fromIndex = 0) {
    if (!steps.length) return;
    index = Math.max(0, Math.min(steps.length - 1, fromIndex));
    renderStep();
  }

  function close() {
    clearHighlight();
    index = -1;
    card.hidden = true;
  }

  // Both "Skip step" and "Next" only advance ONE step (never skips all remaining steps)
  skipOneBtn.addEventListener('click', advance);
  nextBtn.addEventListener('click', advance);

  const onResize = () => {
    if (!card.hidden && activeTarget) positionCard(activeTarget);
  };
  window.addEventListener('resize', onResize);

  return {
    el: card,
    start,
    close,
    isOpen: () => !card.hidden,
    currentStep: () => index,
    hasCompleted: () => {
      if (!storageKey) return false;
      try {
        return localStorage.getItem(storageKey) === 'done';
      } catch {
        return false;
      }
    },
    destroy: () => {
      clearHighlight();
      window.removeEventListener('resize', onResize);
      card.remove();
    },
  };
}
