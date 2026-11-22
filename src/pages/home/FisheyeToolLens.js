import './fisheye-lens.css';
import { getOrderedTools, PINNED_ORDER } from '../../shared/config/tools.js';
import { cachedUsageCounts, cachedUsageRuns, fetchUsageCounts, formatRunCount, rankByUsage } from '../../services/UsageService.js';
import { isToolWidgetOpen, onToolWidgetChange, openToolWidget } from '../../shared/components/ToolWidget.js';
import { iconSvg } from '../../shared/utils/icons.js';

const LIVE_STATUSES = new Set(['available', 'beta']);

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Real spherical / fisheye lens refraction over the 1:1 tool thumbnail texture,
// with subtle rim chromatic dispersion and glass Fresnel depth.
const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_texA;
uniform sampler2D u_texB;
uniform float u_mix;
uniform float u_dir;
uniform vec2 u_tilt;
varying vec2 v_uv;

vec2 fisheyeUv(vec2 centered, float strength, vec2 shift) {
  float r = length(centered);
  if (r >= 1.0) return vec2(-1.0);
  // Wide-field spherical barrel projection so almost the full 1:1 toolcard image wraps cleanly inside the glass sphere.
  float k = tan(r * strength) / max(r * tan(strength), 0.0001);
  vec2 warped = centered * k;
  return warped * 0.5 + 0.5 + shift;
}

vec3 sampleCard(sampler2D tex, vec2 uv) {
  vec2 clamped = clamp(uv, vec2(0.002), vec2(0.998));
  vec4 s = texture2D(tex, vec2(clamped.x, 1.0 - clamped.y));
  // Subtle dark navy-slate studio backdrop behind transparent PNG/WebP cutouts
  float d = length(clamped - 0.5);
  vec3 studio = mix(vec3(0.095, 0.135, 0.22), vec3(0.025, 0.042, 0.085), smoothstep(0.0, 0.65, d));
  return mix(studio, s.rgb, s.a);
}

void main() {
  vec2 c = v_uv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;

  float edge = smoothstep(0.45, 0.98, r);
  vec2 shift = u_tilt * 0.045;
  float slideA = -u_mix * u_dir * 0.55;
  float slideB = (1.0 - u_mix) * u_dir * 0.55;

  // Chromatic dispersion toward the outer bevel of the glass sphere
  vec2 uvR_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0) + c * edge * 0.010);
  vec2 uvG_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0));
  vec2 uvB_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0) - c * edge * 0.010);
  vec3 colA = vec3(sampleCard(u_texA, uvR_A).r, sampleCard(u_texA, uvG_A).g, sampleCard(u_texA, uvB_A).b);

  vec2 uvR_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0) + c * edge * 0.010);
  vec2 uvG_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0));
  vec2 uvB_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0) - c * edge * 0.010);
  vec3 colB = vec3(sampleCard(u_texB, uvR_B).r, sampleCard(u_texB, uvG_B).g, sampleCard(u_texB, uvB_B).b);

  vec3 col = mix(colA, colB, u_mix);

  // Subtle glass fresnel darkening at extreme rim & gentle highlight
  float rim = smoothstep(0.68, 1.0, r);
  col *= 1.0 - rim * 0.36;
  col += vec3(0.42, 0.52, 0.72) * pow(rim, 3.0) * 0.28;

  gl_FragColor = vec4(col, 1.0);
}
`;

function createProgram(gl) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  return prog;
}

/**
 * Interactive Fisheye Glass Lens browser for tool thumbnails with simple left/right buttons.
 * @returns {{ element: HTMLElement, mount: () => () => void }}
 */
export function FisheyeToolLens() {
  const ordered = rankByUsage(getOrderedTools(), cachedUsageCounts(), PINNED_ORDER)
    .filter((t) => LIVE_STATUSES.has(t.status) && t.thumbnail);
  const tools = (ordered.length ? ordered : getOrderedTools().filter((t) => t.thumbnail || t.lensThumbnail))
    .map((t) => ({ ...t, _lensSrc: t.lensThumbnail || t.thumbnail }));

  const section = document.createElement('section');
  section.className = 'fisheye-band container';
  section.setAttribute('aria-label', 'Tool lens preview');

  const first = tools[0];
  section.innerHTML = `
    <div class="fisheye-card">
      <div class="fisheye-stage">
        <button type="button" class="fisheye-nav" data-dir="-1" aria-label="Previous tool">‹</button>
        <a class="fisheye-orb-link" href="${first?.route || '/tools'}" data-el="link" aria-label="Open ${first?.name || 'Tool'}">
          <div class="fisheye-orb" data-el="orb">
            <canvas class="fisheye-canvas" data-el="canvas" width="768" height="768" aria-hidden="true"></canvas>
            <img class="fisheye-fallback" data-el="fallback" src="${first?._lensSrc || ''}" alt="${first?.name || ''}" width="768" height="768" loading="eager" decoding="async" />
            <span class="fisheye-glass" aria-hidden="true"></span>
          </div>
        </a>
        <button type="button" class="fisheye-nav" data-dir="1" aria-label="Next tool">›</button>
      </div>
      <div class="fisheye-meta">
        <div class="fisheye-meta__eyebrow">
          <span>Optical Lens Browser</span>
          <span class="fisheye-meta__count" data-el="count">01 / ${String(tools.length).padStart(2, '0')}</span>
          <span class="fisheye-meta__runs" data-el="runs">${formatRunCount(cachedUsageRuns()[first?.id] ?? 0)}</span>
        </div>
        <h3 class="fisheye-meta__name" data-el="name">${first?.name || ''}</h3>
        <p class="fisheye-meta__desc" data-el="desc">${first?.description || ''}</p>
        <div class="fisheye-meta__actions">
          <a class="btn btn--primary fisheye-meta__cta" href="${first?.route || '/tools'}" data-el="cta">Open ${first?.name || 'tool'} →</a>
          <button type="button" class="btn btn--secondary fisheye-meta__popout" data-el="popout" aria-pressed="${first ? isToolWidgetOpen(first.id) : false}" title="Pop out ${first?.name || 'tool'} as a floating widget">
            ${iconSvg('popout', { class: 'fisheye-meta__popout-icon' })}
            <span data-el="popout-label">${first && isToolWidgetOpen(first.id) ? 'Popped out' : 'Pop out'}</span>
          </button>
        </div>
        <details class="fisheye-dropdown" data-el="dropdown">
          <summary class="fisheye-dropdown__summary">
            <span>All ${tools.length} tools · open any link</span>
            <span class="fisheye-dropdown__chev" aria-hidden="true">▾</span>
          </summary>
          <div class="fisheye-dropdown__menu" role="list" aria-label="Links to all Asset Bench tools">
            ${tools
              .map(
                (t, i) => `
                  <a class="fisheye-dropdown__link${i === 0 ? ' is-current' : ''}" href="${t.route}" data-idx="${i}">
                    <span class="fisheye-dropdown__num">${String(i + 1).padStart(2, '0')}</span>
                    <span class="fisheye-dropdown__title">${t.name}</span>
                    <span class="fisheye-dropdown__go" aria-hidden="true">→</span>
                  </a>
                `,
              )
              .join('')}
          </div>
        </details>
        <span class="fisheye-meta__hint">Use ‹ › arrows to flick through tools · click the lens or Pop out</span>
      </div>
    </div>
  `;

  const orb = section.querySelector('[data-el="orb"]');
  const link = section.querySelector('[data-el="link"]');
  const canvas = section.querySelector('[data-el="canvas"]');
  const fallback = section.querySelector('[data-el="fallback"]');
  const countEl = section.querySelector('[data-el="count"]');
  const runsEl = section.querySelector('[data-el="runs"]');
  const nameEl = section.querySelector('[data-el="name"]');
  const descEl = section.querySelector('[data-el="desc"]');
  const ctaEl = section.querySelector('[data-el="cta"]');
  const popoutBtn = section.querySelector('[data-el="popout"]');
  const popoutLabel = section.querySelector('[data-el="popout-label"]');
  const dropdown = section.querySelector('[data-el="dropdown"]');
  const dropdownLinks = [...section.querySelectorAll('.fisheye-dropdown__link')];

  function mount() {
    if (!tools.length) return () => {};

    let disposed = false;
    let index = 0;
    let rafId = 0;
    let mix = 1;
    let slideDir = 1;
    let targetTiltX = 0;
    let targetTiltY = 0;
    let tiltX = 0;
    let tiltY = 0;

    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, preserveDrawingBuffer: false });
    const prog = gl ? createProgram(gl) : null;
    const texCache = new Map();

    let texA = null;
    let texB = null;
    let uTexA = null;
    let uTexB = null;
    let uMix = null;
    let uDir = null;
    let uTilt = null;

    const uploadPlaceholder = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([10, 17, 32, 255]));
      return tex;
    };

    let needsDraw = true;
    const schedule = () => {
      needsDraw = true;
      if (!rafId && !disposed) rafId = requestAnimationFrame(tick);
    };

    const getTexture = (src) => {
      if (texCache.has(src)) return texCache.get(src);
      const entry = { tex: uploadPlaceholder(), ready: false };
      texCache.set(src, entry);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (disposed || !gl) return;
        gl.bindTexture(gl.TEXTURE_2D, entry.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        entry.ready = true;
        schedule();
      };
      img.src = src;
      return entry;
    };

    if (gl && prog) {
      orb.classList.add('has-gl');
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      uTexA = gl.getUniformLocation(prog, 'u_texA');
      uTexB = gl.getUniformLocation(prog, 'u_texB');
      uMix = gl.getUniformLocation(prog, 'u_mix');
      uDir = gl.getUniformLocation(prog, 'u_dir');
      uTilt = gl.getUniformLocation(prog, 'u_tilt');

      texA = getTexture(tools[0]._lensSrc);
      texB = texA;
    }

    const renderFrame = () => {
      if (!gl || !prog || disposed) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.max(256, Math.round((orb.clientWidth || 280) * dpr));
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texA.tex);
      gl.uniform1i(uTexA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texB.tex);
      gl.uniform1i(uTexB, 1);

      gl.uniform1f(uMix, mix);
      gl.uniform1f(uDir, slideDir);
      gl.uniform2f(uTilt, tiltX, tiltY);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const tick = () => {
      if (disposed) return;
      let moving = false;
      if (mix < 1) {
        mix = Math.min(1, mix + 0.085);
        moving = true;
      }
      if (Math.abs(targetTiltX - tiltX) > 0.002 || Math.abs(targetTiltY - tiltY) > 0.002) {
        tiltX += (targetTiltX - tiltX) * 0.14;
        tiltY += (targetTiltY - tiltY) * 0.14;
        moving = true;
      }
      if (moving || needsDraw) {
        needsDraw = false;
        renderFrame();
      }
      if (moving) rafId = requestAnimationFrame(tick);
      else rafId = 0;
    };

    const syncPopoutButton = () => {
      const current = tools[index];
      if (!popoutBtn || !current) return;
      const open = isToolWidgetOpen(current.id);
      popoutBtn.setAttribute('aria-pressed', String(open));
      popoutBtn.classList.toggle('is-open', open);
      popoutBtn.title = `Pop out ${current.name} as a floating widget`;
      if (popoutLabel) popoutLabel.textContent = open ? 'Popped out' : 'Pop out';
    };

    const showTool = (nextIdx, dir) => {
      const prev = tools[index];
      index = ((nextIdx % tools.length) + tools.length) % tools.length;
      const tool = tools[index];
      slideDir = dir || 1;

      link.href = tool.route;
      link.setAttribute('aria-label', `Open ${tool.name}`);
      fallback.src = tool._lensSrc;
      fallback.alt = tool.name;
      countEl.textContent = `${String(index + 1).padStart(2, '0')} / ${String(tools.length).padStart(2, '0')}`;
      if (runsEl) runsEl.textContent = formatRunCount(cachedUsageRuns()[tool.id] ?? 0);
      nameEl.textContent = tool.name;
      descEl.textContent = tool.description;
      ctaEl.href = tool.route;
      ctaEl.textContent = `Open ${tool.name} →`;
      dropdownLinks.forEach((el, i) => el.classList.toggle('is-current', i === index));
      syncPopoutButton();

      if (gl && prog) {
        texA = getTexture(prev._lensSrc);
        texB = getTexture(tool._lensSrc);
        mix = 0;
        // Preload adjacent thumbnails for instant flicking
        getTexture(tools[(index + 1) % tools.length]._lensSrc);
        getTexture(tools[(index - 1 + tools.length) % tools.length]._lensSrc);
        schedule();
      }
    };

    const onNav = (e) => {
      const btn = e.target.closest('button[data-dir]');
      if (!btn) return;
      const dir = Number(btn.dataset.dir) || 1;
      showTool(index + dir, dir);
    };
    const onMove = (e) => {
      const r = orb.getBoundingClientRect();
      if (!r.width || !r.height) return;
      targetTiltX = ((e.clientX - r.left) / r.width) * 2 - 1;
      targetTiltY = -(((e.clientY - r.top) / r.height) * 2 - 1);
      schedule();
    };
    const onLeave = () => {
      targetTiltX = 0;
      targetTiltY = 0;
      schedule();
    };

    const onPopout = () => {
      const tool = tools[index];
      if (!tool) return;
      openToolWidget(tool, { detach: true });
      syncPopoutButton();
    };
    const offWidgetChange = onToolWidgetChange(syncPopoutButton);

    const onDropdownPreview = (e) => {
      const a = e.target.closest('a[data-idx]');
      if (!a) return;
      const nextIdx = Number(a.dataset.idx);
      if (Number.isInteger(nextIdx) && nextIdx !== index) {
        showTool(nextIdx, nextIdx > index ? 1 : -1);
      }
    };
    const onOutsideClick = (e) => {
      if (dropdown?.open && !dropdown.contains(e.target)) dropdown.open = false;
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && dropdown?.open) dropdown.open = false;
    };

    section.addEventListener('click', onNav);
    popoutBtn?.addEventListener('click', onPopout);
    dropdown?.addEventListener('pointerover', onDropdownPreview);
    dropdown?.addEventListener('focusin', onDropdownPreview);
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    orb.addEventListener('pointermove', onMove);
    orb.addEventListener('pointerleave', onLeave);

    if (gl && prog) {
      getTexture(tools[1 % tools.length]._lensSrc);
      schedule();
    }

    fetchUsageCounts().then(() => {
      if (disposed || !runsEl) return;
      runsEl.textContent = formatRunCount(cachedUsageRuns()[tools[index]?.id] ?? 0);
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      offWidgetChange();
      section.removeEventListener('click', onNav);
      popoutBtn?.removeEventListener('click', onPopout);
      dropdown?.removeEventListener('pointerover', onDropdownPreview);
      dropdown?.removeEventListener('focusin', onDropdownPreview);
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
      orb.removeEventListener('pointermove', onMove);
      orb.removeEventListener('pointerleave', onLeave);
      for (const entry of texCache.values()) gl?.deleteTexture(entry.tex);
      texCache.clear();
    };
  }

  return { element: section, mount };
}
