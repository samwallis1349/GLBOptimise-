import '../components/toolIdentity.css';
import './studio.css';
import { toolStrip } from '../components/ToolIdentity.js';

/**
 * Shared Studio Pattern builders (vanilla JS + CSS only).
 * Page Structure: Header -> Tool Identity Strip -> Studio Card (Mode Tabs + 3-Col Workspace) -> Info Strip -> Footer
 */

export function createStudioPage({ toolId, mark } = {}) {
  const el = document.createElement('section');
  el.className = 'ab-studio-page';
  if (toolId) {
    el.dataset.toolId = toolId;
    el.appendChild(toolStrip(toolId, { mark }));
  }
  return { el };
}

export function createStudioCard({ ariaLabel = 'Studio workspace' } = {}) {
  const el = document.createElement('div');
  el.className = 'ab-studio-card';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', ariaLabel);

  for (const pos of ['tl', 'tr', 'bl', 'br']) {
    const flare = document.createElement('span');
    flare.className = `ab-studio-card__flare ab-studio-card__flare--${pos}`;
    flare.setAttribute('aria-hidden', 'true');
    el.appendChild(flare);
  }

  const topbar = document.createElement('div');
  topbar.className = 'ab-studio-topbar';
  el.appendChild(topbar);

  return { el, topbar };
}

export function createModeTabs({ tabs, activeId, onChange }) {
  const el = document.createElement('div');
  el.className = 'ab-studio-tabs';
  el.setAttribute('role', 'tablist');
  el.setAttribute('aria-label', 'Studio workflow modes');

  const buttons = new Map();

  tabs.forEach((tab, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ab-studio-tab';
    btn.setAttribute('role', 'tab');
    btn.dataset.tabId = tab.id;
    btn.setAttribute('aria-selected', String(tab.id === activeId));
    btn.innerHTML = `<span class="ab-studio-tab__index">0${idx + 1}</span><span>${tab.label}</span>`;
    btn.addEventListener('click', () => {
      setActive(tab.id);
      onChange?.(tab.id);
    });
    buttons.set(tab.id, btn);
    el.appendChild(btn);
  });

  function setActive(id) {
    for (const [tabId, btn] of buttons) {
      btn.setAttribute('aria-selected', String(tabId === id));
    }
  }

  return { el, setActive };
}

export function createStudioWorkspace() {
  const el = document.createElement('div');
  el.className = 'ab-studio-grid';
  return { el };
}

export function createStudioStage({
  title = '',
  size = '',
  badge = 'LIVE',
  dropTitle = 'Drop an image here',
  dropSub = 'PNG · JPG · WebP · SVG · Paste Ctrl+V',
  onFileDrop,
} = {}) {
  const el = document.createElement('div');
  el.className = 'ab-studio-stage';

  const tlAccent = document.createElement('span');
  tlAccent.className = 'ab-studio-stage__accent-tl';
  tlAccent.setAttribute('aria-hidden', 'true');

  const brAccent = document.createElement('span');
  brAccent.className = 'ab-studio-stage__accent-br';
  brAccent.setAttribute('aria-hidden', 'true');

  // Top-left chip: item name + size
  const chipTL = document.createElement('div');
  chipTL.className = 'ab-studio-stage__chip ab-studio-stage__chip--tl';
  const titleEl = document.createElement('span');
  titleEl.className = 'ab-studio-stage__title';
  titleEl.textContent = title;
  const sizeEl = document.createElement('span');
  sizeEl.className = 'ab-studio-stage__size';
  sizeEl.textContent = size;
  chipTL.append(titleEl, sizeEl);

  // Top-right chip: preview mode badge
  const chipTR = document.createElement('div');
  chipTR.className = 'ab-studio-stage__chip ab-studio-stage__chip--tr';
  const badgeDot = document.createElement('span');
  badgeDot.className = 'ab-studio-stage__badge-dot';
  badgeDot.setAttribute('aria-hidden', 'true');
  const badgeEl = document.createElement('span');
  badgeEl.className = 'ab-studio-stage__badge-text';
  badgeEl.textContent = badge;
  chipTR.append(badgeDot, badgeEl);

  // Viewport
  const viewport = document.createElement('div');
  viewport.className = 'ab-studio-stage__viewport';
  viewport.dataset.bg = 'dark';

  // Drag & drop overlay
  const dropOverlay = document.createElement('div');
  dropOverlay.className = 'ab-studio-stage__drop';
  dropOverlay.innerHTML = `
    <span class="ab-studio-stage__drop-title">${dropTitle}</span>
    <span class="ab-studio-stage__drop-sub">${dropSub}</span>
  `;

  // Bottom dock
  const dock = document.createElement('div');
  dock.className = 'ab-studio-stage__dock';

  el.append(tlAccent, brAccent, chipTL, chipTR, viewport, dropOverlay, dock);

  if (onFileDrop) {
    let dragDepth = 0;
    el.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth += 1;
      el.classList.add('is-dragover');
    });
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    el.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) el.classList.remove('is-dragover');
    });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      el.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) onFileDrop(file);
    });
  }

  return {
    el,
    viewport,
    dock,
    setTitle: (text) => { titleEl.textContent = text; },
    setSize: (text) => { sizeEl.textContent = text; },
    setBadge: (text, active = true) => {
      badgeEl.textContent = text;
      badgeDot.style.opacity = active ? '1' : '0.3';
    },
    setBackground: (mode) => { viewport.dataset.bg = mode; },
  };
}

export function createDockButton({ label, iconSvg = '', active = false, title = '', onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `ab-studio-dock-btn${active ? ' is-active' : ''}`;
  if (title) btn.title = title;
  btn.innerHTML = `${iconSvg}${label ? `<span>${label}</span>` : ''}`;
  btn.addEventListener('click', () => onClick?.(btn));
  return btn;
}

export function createDockSeparator() {
  const sep = document.createElement('span');
  sep.className = 'ab-studio-dock-sep';
  sep.setAttribute('aria-hidden', 'true');
  return sep;
}

export function createStudioPanel({ title, spec = '', withFooter = false, stickyFooter = false } = {}) {
  const el = document.createElement('div');
  el.className = 'ab-studio-panel';

  const header = document.createElement('div');
  header.className = 'ab-studio-panel__header';
  const heading = document.createElement('h2');
  heading.className = 'ab-studio-micro';
  heading.textContent = title;
  const specEl = document.createElement('span');
  specEl.className = 'ab-studio-spec ab-studio-spec--accent';
  specEl.textContent = spec;
  header.append(heading, specEl);

  const body = document.createElement('div');
  body.className = 'ab-studio-panel__body';

  el.append(header, body);

  let footer = null;
  if (withFooter) {
    footer = document.createElement('div');
    footer.className = `ab-studio-panel__footer${stickyFooter ? ' ab-studio-panel__footer--sticky' : ''}`;
    el.appendChild(footer);
  }

  return {
    el,
    header,
    body,
    footer,
    setSpec: (text) => { specEl.textContent = text; },
    setFocused: (focused) => { el.classList.toggle('is-focused', Boolean(focused)); },
  };
}

export function createStudioSection({ label, spec = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'ab-studio-section';

  let specEl = null;
  if (label) {
    const head = document.createElement('div');
    head.className = 'ab-studio-section__head';
    const title = document.createElement('span');
    title.className = 'ab-studio-micro ab-studio-micro--muted';
    title.textContent = label;
    specEl = document.createElement('span');
    specEl.className = 'ab-studio-spec';
    specEl.textContent = spec;
    head.append(title, specEl);
    el.appendChild(head);
  }

  return {
    el,
    setSpec: (text) => { if (specEl) specEl.textContent = text; },
  };
}

export function createSegmentedToggle({ options, value, onChange, ariaLabel = 'Mode toggle' }) {
  const el = document.createElement('div');
  el.className = 'ab-studio-segmented';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', ariaLabel);

  const buttons = new Map();
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ab-studio-segmented__btn';
    btn.setAttribute('aria-pressed', String(opt.id === value));
    btn.innerHTML = `${opt.iconSvg || ''}<span>${opt.label}</span>`;
    btn.addEventListener('click', () => {
      setValue(opt.id);
      onChange?.(opt.id);
    });
    buttons.set(opt.id, btn);
    el.appendChild(btn);
  }

  function setValue(next) {
    for (const [id, btn] of buttons) {
      btn.setAttribute('aria-pressed', String(id === next));
    }
  }

  return { el, setValue };
}

export function createChipGroup({ options, value, onChange, mono = false, ariaLabel = 'Options' }) {
  const el = document.createElement('div');
  el.className = 'ab-studio-chips';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', ariaLabel);

  const buttons = new Map();
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ab-studio-chip${mono ? ' ab-studio-chip--mono' : ''}`;
    btn.setAttribute('aria-pressed', String(opt.id === value));
    btn.textContent = opt.label;
    if (opt.title) btn.title = opt.title;
    btn.addEventListener('click', () => {
      setValue(opt.id);
      onChange?.(opt.id);
    });
    buttons.set(opt.id, btn);
    el.appendChild(btn);
  }

  function setValue(next) {
    for (const [id, btn] of buttons) {
      btn.setAttribute('aria-pressed', String(id === next));
    }
  }

  return { el, setValue };
}

export function createSelectRow({ id, options, value, onChange, ariaLabel }) {
  const select = document.createElement('select');
  select.className = 'ab-studio-select';
  if (id) select.id = id;
  if (ariaLabel) select.setAttribute('aria-label', ariaLabel);

  for (const opt of options) {
    const option = document.createElement('option');
    option.value = opt.id;
    option.textContent = opt.label;
    if (opt.id === value) option.selected = true;
    select.appendChild(option);
  }

  select.addEventListener('change', () => onChange?.(select.value));

  return {
    el: select,
    setValue: (next) => { select.value = next; },
  };
}

export function createSliderRow({
  id,
  label,
  min = 0,
  max = 100,
  step = 1,
  value = 0,
  formatValue = (v) => String(v),
  onChange,
}) {
  const el = document.createElement('div');
  el.className = 'ab-studio-slider-row';

  const labelEl = document.createElement('label');
  labelEl.className = 'ab-studio-slider-row__label';
  if (id) labelEl.htmlFor = id;
  labelEl.textContent = label;

  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'ab-studio-slider';
  if (id) input.id = id;
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);

  const valEl = document.createElement('span');
  valEl.className = 'ab-studio-slider-row__val';
  valEl.textContent = formatValue(value);

  input.addEventListener('input', () => {
    const num = Number(input.value);
    valEl.textContent = formatValue(num);
    onChange?.(num);
  });

  el.append(labelEl, input, valEl);

  return {
    el,
    input,
    setValue: (next) => {
      input.value = String(next);
      valEl.textContent = formatValue(next);
    },
  };
}

export function createToggleRow({ id, label, hint = '', checked = false, onChange }) {
  const row = document.createElement('label');
  row.className = 'ab-studio-toggle-row';
  if (id) row.htmlFor = id;

  const textWrap = document.createElement('span');
  textWrap.className = 'ab-studio-toggle-row__label';
  const lbl = document.createElement('span');
  lbl.textContent = label;
  textWrap.appendChild(lbl);
  if (hint) {
    const hintEl = document.createElement('span');
    hintEl.className = 'ab-studio-toggle-row__hint';
    hintEl.textContent = hint;
    textWrap.appendChild(hintEl);
  }

  const sw = document.createElement('span');
  sw.className = 'ab-studio-switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  if (id) input.id = id;
  input.checked = Boolean(checked);
  const track = document.createElement('span');
  track.className = 'ab-studio-switch__track';
  sw.append(input, track);

  input.addEventListener('change', () => onChange?.(input.checked));
  row.append(textWrap, sw);

  return {
    el: row,
    input,
    setChecked: (next) => { input.checked = Boolean(next); },
  };
}

export function createKeyValue({ label, value = '' }) {
  const el = document.createElement('div');
  el.className = 'ab-studio-kv';
  const k = document.createElement('span');
  k.className = 'ab-studio-kv__key';
  k.textContent = label;
  const v = document.createElement('span');
  v.className = 'ab-studio-kv__val';
  v.textContent = value;
  el.append(k, v);
  return {
    el,
    setValue: (text) => { v.textContent = text; },
  };
}

export function createPrimaryButton({ label, shortcut = '', onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ab-studio-btn ab-studio-btn--primary';

  const labelEl = document.createElement('span');
  labelEl.textContent = label;
  btn.appendChild(labelEl);

  let kbdEl = null;
  if (shortcut) {
    kbdEl = document.createElement('span');
    kbdEl.className = 'ab-studio-kbd';
    kbdEl.textContent = shortcut;
    btn.appendChild(kbdEl);
  }

  btn.addEventListener('click', () => {
    if (!btn.disabled) onClick?.();
  });

  return {
    el: btn,
    setLabel: (text) => { labelEl.textContent = text; },
    setDisabled: (disabled) => { btn.disabled = Boolean(disabled); },
  };
}

export function createInfoStrip(items) {
  const el = document.createElement('div');
  el.className = 'ab-studio-info-strip';
  for (const item of items) {
    const span = document.createElement('span');
    span.className = 'ab-studio-info-strip__item';
    span.innerHTML = `<strong>${item.key}</strong><span>${item.text}</span>`;
    el.appendChild(span);
  }
  return { el };
}

export function createStudioModal({ title, onClose } = {}) {
  const el = document.createElement('div');
  el.className = 'ab-studio-modal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.hidden = true;

  const dialog = document.createElement('div');
  dialog.className = 'ab-studio-modal__dialog';

  const head = document.createElement('div');
  head.className = 'ab-studio-modal__head';
  const titleEl = document.createElement('span');
  titleEl.className = 'ab-studio-micro';
  titleEl.textContent = title || '';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ab-studio-btn';
  closeBtn.textContent = 'Close · Esc';
  head.append(titleEl, closeBtn);

  const body = document.createElement('div');
  body.className = 'ab-studio-modal__body';

  dialog.append(head, body);
  el.appendChild(dialog);

  const close = () => {
    if (el.hidden) return;
    el.hidden = true;
    onClose?.();
  };
  const open = () => {
    el.hidden = false;
  };

  closeBtn.addEventListener('click', close);
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });

  return {
    el,
    body,
    open,
    close,
    isOpen: () => !el.hidden,
    setTitle: (text) => { titleEl.textContent = text; },
  };
}

/**
 * Keyboard shortcuts shared across Studio tools:
 * - Space: toggle preview on/off (ignored when typing in inputs/textarea/select)
 * - Ctrl+S / Cmd+S: trigger Export
 * - Esc: close overlays
 */
export function bindStudioShortcuts({ onTogglePreview, onExport, onEscape }) {
  const isEditable = (target) => {
    if (!target) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(target.isContentEditable)
    );
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      onEscape?.(e);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onExport?.(e);
      return;
    }
    if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditable(e.target)) {
      if (e.target?.tagName === 'BUTTON') return;
      e.preventDefault();
      onTogglePreview?.(e);
    }
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
