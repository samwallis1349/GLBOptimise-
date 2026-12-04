import { glbCubeIcon } from './icons/glbCube.js';
import { polyMeshIcon } from './icons/polyMesh.js';
import { textureGridIcon } from './icons/textureGrid.js';
import { lodStackIcon } from './icons/lodStack.js';
import { stripClipIcon } from './icons/stripClip.js';
import { rigSkeletonIcon } from './icons/rigSkeleton.js';
import { animCurveIcon } from './icons/animCurve.js';
import { animTrimIcon } from './icons/animTrim.js';
import { iconSvg } from '../utils/icons.js';
import { getToolById } from '../config/tools.js';

/**
 * ToolIdentity — the standalone identity block for a tool inside AssetBench.
 *
 * Three levels of hierarchy, and nothing else: a symbol that identifies the
 * file/tool, a two-tone wordmark that names the application, and one muted
 * line explaining its purpose. No buttons, links or panels live in here —
 * it identifies the tool, it isn't part of the tool's UI.
 *
 * Reusable by design: every tool (Optimise GLB, Reduce Polys, and whatever
 * comes next) supplies its own mark and wording and gets a visually related
 * header for free. Promoted here from Optimise GLB's own ui/ folder once
 * Reduce Polys needed the same block (see src/shared/components/toolIdentity.css
 * for the accompanying styles, which each tool injects alongside its own CSS).
 */

const MARKS = {
  'glb-cube': glbCubeIcon,
  'poly-mesh': polyMeshIcon,
  'texture-grid': textureGridIcon,
  'lod-stack': lodStackIcon,
  'strip-clip': stripClipIcon,
  'rig-skeleton': rigSkeletonIcon,
  'anim-curve': animCurveIcon,
  'anim-trim': animTrimIcon,
};

/**
 * @param {HTMLElement} mount
 * @param {{mark?: string, eyebrow?: string, title: string, accentTitle?: string, description?: string}} config
 */
export function renderToolIdentity(mount, config) {
  if (!mount) return;
  const mark = MARKS[config.mark] || '';

  mount.className = 'tool-identity';
  // 22 Nov brand pass: a small Asset Bench mark on every strip (the header logo stays the main one).
  const brand = '<span class="tool-identity-brand"><img src="/branding/asset-bench-logo.png" alt="" width="16" height="16" />Asset Bench</span>';
  const formats = Array.isArray(config.acceptedFormats) && config.acceptedFormats.length
    ? `<p class="tool-identity-formats"><span class="tool-identity-formats__label">Accepts</span> ${config.acceptedFormats.map((f) => `<span class="tool-identity-formats__pill">${f}</span>`).join('')}</p>`
    : '';
  mount.innerHTML = `
    ${mark ? `<div class="tool-identity-mark">${mark}</div>` : config.icon ? `<div class="tool-identity-mark">${iconSvg(config.icon, { class: 'tool-mark tool-mark--icon' })}</div>` : ''}
    <div class="tool-identity-text">
      <p class="tool-identity-eyebrow">${brand}${config.eyebrow ? `<span class="tool-identity-eyebrow-text">${config.eyebrow}</span>` : ''}</p>
      <h1 class="tool-identity-title">${config.title}${
        config.accentTitle ? ` <span class="accent">${config.accentTitle}</span>` : ''
      }</h1>
      ${config.description ? `<p class="tool-identity-description">${config.description}</p>` : ''}
      ${formats}
    </div>
  `;
  return mount;
}

/**
 * The standard name strip for a tool, straight from its tools.js entry (22 Nov: the app-style tools that opened
 * straight into their app now start like every other tool). The last word of the name takes the accent, as in
 * "Model <accent>Splitter</accent>". Returns the strip element to put above the app.
 * @param {string} toolId
 * @param {{mark?: string}} [options]
 */
export function toolStrip(toolId, { mark } = {}) {
  const tool = getToolById(toolId);
  const el = document.createElement('header');
  if (!tool) return el;
  const words = tool.name.split(' ');
  renderToolIdentity(el, {
    mark,
    icon: tool.icon,
    title: words.length > 1 ? words.slice(0, -1).join(' ') : tool.name,
    accentTitle: words.length > 1 ? words.at(-1) : '',
    description: tool.description,
    acceptedFormats: tool.acceptedFormats,
  });
  el.classList.add('tool-strip');
  return el;
}
