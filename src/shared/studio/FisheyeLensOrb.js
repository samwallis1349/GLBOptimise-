/**
 * Vanilla JS port of AssetBench's optical WebGL FisheyeLensOrb
 * (exact spherical barrel projection, chromatic rim dispersion, glass bezel,
 * animated optical slide transitions, mouse-tilt parallax, wheel & swipe cycling).
 */

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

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
  float k = tan(r * strength) / max(r * tan(strength), 0.0001);
  vec2 warped = centered * k;
  return warped * 0.5 + 0.5 + shift;
}

vec3 sampleCard(sampler2D tex, vec2 uv) {
  vec2 clamped = clamp(uv, vec2(0.002), vec2(0.998));
  vec4 s = texture2D(tex, vec2(clamped.x, 1.0 - clamped.y));
  float d = length(clamped - 0.5);
  vec3 darkStudio = mix(vec3(0.095, 0.135, 0.22), vec3(0.025, 0.042, 0.085), smoothstep(0.0, 0.65, d));
  return mix(darkStudio, s.rgb, s.a);
}

void main() {
  vec2 c = v_uv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;

  float edge = smoothstep(0.45, 0.98, r);
  vec2 shift = u_tilt * 0.045;
  float slideA = -u_mix * u_dir * 0.58;
  float slideB = (1.0 - u_mix) * u_dir * 0.58;

  vec2 uvR_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0) + c * edge * 0.011);
  vec2 uvG_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0));
  vec2 uvB_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0) - c * edge * 0.011);
  vec3 colA = vec3(
    sampleCard(u_texA, uvR_A).r,
    sampleCard(u_texA, uvG_A).g,
    sampleCard(u_texA, uvB_A).b
  );

  vec2 uvR_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0) + c * edge * 0.011);
  vec2 uvG_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0));
  vec2 uvB_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0) - c * edge * 0.011);
  vec3 colB = vec3(
    sampleCard(u_texB, uvR_B).r,
    sampleCard(u_texB, uvG_B).g,
    sampleCard(u_texB, uvB_B).b
  );

  vec3 col = mix(colA, colB, u_mix);
  float rim = smoothstep(0.68, 1.0, r);
  col *= 1.0 - rim * 0.36;
  col += vec3(0.42, 0.52, 0.72) * pow(rim, 3.0) * 0.28;
  gl_FragColor = vec4(col, 1.0);
}
`;

function compileProgram(gl) {
  const createShader = (type, src) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };
  const vs = createShader(gl.VERTEX_SHADER, VERT_SRC);
  const fs = createShader(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function rasterizePaddedSquare(source) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx || !source) return canvas;
  ctx.clearRect(0, 0, size, size);
  const nw = source.naturalWidth || source.width || size;
  const nh = source.naturalHeight || source.height || size;
  const pad = size * 0.13;
  const avail = size - pad * 2;
  const scale = Math.min(avail / nw, avail / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  ctx.drawImage(source, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
  return canvas;
}

/**
 * Creates a circular optical WebGL Fisheye Lens browser matching /merch-studio's FisheyeLensOrb.
 *
 * @param {{
 *   items: Array<{ id: string, name: string, getCanvas: () => HTMLCanvasElement }>,
 *   selectedId: string,
 *   onSelect: (id: string) => void,
 *   onDragStart?: (e: DragEvent, id: string) => void,
 * }} options
 */
export function createFisheyeLensOrb({ items, selectedId, onSelect, onDragStart }) {
  let currentId = selectedId || items[0]?.id;
  let prevIndex = Math.max(0, items.findIndex((i) => i.id === currentId));
  let wheelCooldown = 0;
  const drag = { active: false, startX: 0, triggered: false };

  const stage = document.createElement('div');
  stage.className = 'ab-fisheye-stage';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'region');
  stage.setAttribute('aria-label', 'Optical fisheye lens browser');

  const row = document.createElement('div');
  row.className = 'ab-fisheye-row';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'ab-fisheye-nav fisheye-nav';
  prevBtn.setAttribute('aria-label', 'Previous example');
  prevBtn.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';

  const shell = document.createElement('div');
  shell.className = 'ab-fisheye-orb-shell fisheye-orb-link';
  shell.draggable = Boolean(onDragStart);

  const orb = document.createElement('div');
  orb.className = 'ab-fisheye-orb fisheye-orb';

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  canvas.className = 'ab-fisheye-canvas fisheye-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const fallback = document.createElement('img');
  fallback.className = 'ab-fisheye-fallback fisheye-fallback';
  fallback.draggable = false;
  fallback.alt = '';

  const glass = document.createElement('span');
  glass.className = 'ab-fisheye-glass fisheye-glass';
  glass.setAttribute('aria-hidden', 'true');

  orb.append(canvas, fallback, glass);
  shell.appendChild(orb);

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'ab-fisheye-nav fisheye-nav';
  nextBtn.setAttribute('aria-label', 'Next example');
  nextBtn.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';

  row.append(prevBtn, shell, nextBtn);

  const footer = document.createElement('div');
  footer.className = 'ab-fisheye-caption';
  const nameEl = document.createElement('span');
  nameEl.className = 'ab-fisheye-caption__name';
  const hintEl = document.createElement('span');
  hintEl.className = 'ab-fisheye-caption__hint';
  hintEl.textContent = 'Scroll / swipe lens';
  footer.append(nameEl, hintEl);

  stage.append(row, footer);

  // WebGL optical renderer state
  const state = {
    gl: null,
    program: null,
    textures: new Map(),
    texA: null,
    texB: null,
    mix: 1,
    dir: 1,
    targetTiltX: 0,
    targetTiltY: 0,
    tiltX: 0,
    tiltY: 0,
    dirty: true,
    rafId: 0,
    disposed: false,
    quadBuffer: null,
    uTexA: null,
    uTexB: null,
    uMix: null,
    uDir: null,
    uTilt: null,
  };

  function createTexFromCanvas(gl, srcCanvas) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const square = rasterizePaddedSquare(srcCanvas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, square);
    return tex;
  }

  function ensureTexture(id, customCanvas) {
    const gl = state.gl;
    if (!gl) return null;
    if (!customCanvas && state.textures.has(id)) return state.textures.get(id);
    const item = items.find((i) => i.id === id);
    const src = customCanvas || item?.getCanvas?.();
    if (!src) return null;
    const prev = state.textures.get(id);
    if (prev && customCanvas) gl.deleteTexture(prev);
    const tex = createTexFromCanvas(gl, src);
    state.textures.set(id, tex);
    return tex;
  }

  function drawFrame() {
    const gl = state.gl;
    if (state.disposed || !gl || !state.program || !state.texA || !state.texB) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(256, Math.round((orb.clientWidth || 136) * dpr));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(state.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texA);
    gl.uniform1i(state.uTexA, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.texB);
    gl.uniform1i(state.uTexB, 1);

    gl.uniform1f(state.uMix, state.mix);
    gl.uniform1f(state.uDir, state.dir);
    gl.uniform2f(state.uTilt, state.tiltX, state.tiltY);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function tick() {
    if (state.disposed) return;
    let running = false;
    if (state.mix < 1) {
      state.mix = Math.min(1, state.mix + 0.085);
      running = true;
    }
    if (
      Math.abs(state.targetTiltX - state.tiltX) > 0.002 ||
      Math.abs(state.targetTiltY - state.tiltY) > 0.002
    ) {
      state.tiltX += (state.targetTiltX - state.tiltX) * 0.14;
      state.tiltY += (state.targetTiltY - state.tiltY) * 0.14;
      running = true;
    }
    if (running || state.dirty) {
      state.dirty = false;
      drawFrame();
    }
    state.rafId = running ? window.requestAnimationFrame(tick) : 0;
  }

  function kick() {
    state.dirty = true;
    if (!state.rafId && !state.disposed) {
      state.rafId = window.requestAnimationFrame(tick);
    }
  }

  // Init WebGL context
  try {
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    if (gl) {
      const program = compileProgram(gl);
      if (program) {
        state.gl = gl;
        state.program = program;
        state.quadBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, state.quadBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const posLoc = gl.getAttribLocation(program, 'a_pos');
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        state.uTexA = gl.getUniformLocation(program, 'u_texA');
        state.uTexB = gl.getUniformLocation(program, 'u_texB');
        state.uMix = gl.getUniformLocation(program, 'u_mix');
        state.uDir = gl.getUniformLocation(program, 'u_dir');
        state.uTilt = gl.getUniformLocation(program, 'u_tilt');
        orb.classList.add('has-gl');
      }
    }
  } catch {
    // fallback <img> stays visible
  }

  function setSelected(nextId, custom = null) {
    const nextIdx = items.findIndex((i) => i.id === nextId);
    const item = nextIdx >= 0 ? items[nextIdx] : null;
    const label = custom?.name || item?.name || '';
    nameEl.textContent = label;
    shell.title = `${label} — scroll or swipe lens to browse`;

    const fallbackCanvas = custom?.canvas || item?.getCanvas?.();
    if (!state.gl && fallbackCanvas) {
      fallback.src = fallbackCanvas.toDataURL('image/png');
      fallback.alt = label;
    }

    if (state.gl) {
      const n = items.length;
      let dir = 1;
      if (n > 1 && nextIdx >= 0 && prevIndex !== nextIdx) {
        let delta = (((nextIdx - prevIndex) % n) + n) % n;
        if (delta > n / 2) delta -= n;
        dir = delta >= 0 ? 1 : -1;
      }

      const key = custom ? '__custom__' : nextId;
      const nextTex = ensureTexture(key, custom?.canvas || null);
      if (state.texB && state.texB !== nextTex && currentId !== key) {
        state.texA = state.texB;
        state.texB = nextTex;
        state.dir = dir;
        state.mix = 0;
      } else {
        state.texA = nextTex;
        state.texB = nextTex;
        state.mix = 1;
      }
      kick();
    }

    currentId = custom ? '__custom__' : nextId;
    if (nextIdx >= 0) prevIndex = nextIdx;
  }

  function step(delta) {
    if (items.length <= 1) return;
    const idx = Math.max(0, items.findIndex((i) => i.id === currentId));
    const next = items[(idx + delta + items.length) % items.length];
    onSelect?.(next.id);
  }

  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));

  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - wheelCooldown < 160) return;
      const primary = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(primary) < 4) return;
      wheelCooldown = now;
      step(primary > 0 ? 1 : -1);
    },
    { passive: false }
  );

  shell.addEventListener('pointermove', (e) => {
    const rect = orb.getBoundingClientRect();
    if (rect.width && rect.height) {
      state.targetTiltX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      state.targetTiltY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      kick();
    }
    if (drag.active && !drag.triggered) {
      const dx = e.clientX - drag.startX;
      if (Math.abs(dx) > 26) {
        drag.triggered = true;
        step(dx < 0 ? 1 : -1);
      }
    }
  });

  shell.addEventListener('pointerleave', () => {
    state.targetTiltX = 0;
    state.targetTiltY = 0;
    kick();
    drag.active = false;
  });

  shell.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag.active = true;
    drag.startX = e.clientX;
    drag.triggered = false;
  });

  shell.addEventListener('pointerup', () => {
    drag.active = false;
  });

  if (onDragStart) {
    shell.addEventListener('dragstart', (e) => onDragStart(e, currentId));
  }

  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    }
  });

  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          if (!state.disposed) kick();
        })
      : null;
  ro?.observe(orb);

  setSelected(currentId);

  function destroy() {
    state.disposed = true;
    ro?.disconnect();
    if (state.rafId) window.cancelAnimationFrame(state.rafId);
    if (state.gl) {
      for (const tex of state.textures.values()) state.gl.deleteTexture(tex);
      state.textures.clear();
      if (state.quadBuffer) state.gl.deleteBuffer(state.quadBuffer);
      if (state.program) state.gl.deleteProgram(state.program);
    }
  }

  function updateLivePreview(liveCanvas, label) {
    if (label) {
      nameEl.textContent = label;
      shell.title = `${label} — live optical preview · scroll or swipe to browse`;
    }
    if (!liveCanvas) return;

    if (!state.gl) {
      try {
        fallback.src = liveCanvas.toDataURL('image/png');
        if (label) fallback.alt = label;
      } catch {
        // ignore
      }
      return;
    }

    const gl = state.gl;
    let liveTex = state.textures.get('__live__');
    if (!liveTex) {
      liveTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, liveTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      state.textures.set('__live__', liveTex);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, liveTex);
    }
    const square = rasterizePaddedSquare(liveCanvas);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, square);

    // Keep smooth slide transition if one is mid-flight, otherwise snap cleanly to live texture
    if (state.mix < 1 && state.texA) {
      state.texB = liveTex;
    } else {
      state.texA = liveTex;
      state.texB = liveTex;
      state.mix = 1;
    }
    kick();
  }

  return { el: stage, setSelected, updateLivePreview, destroy };
}
