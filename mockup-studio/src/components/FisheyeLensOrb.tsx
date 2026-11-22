import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DesignAsset } from '../types';

interface FisheyeLensOrbProps {
  designs: DesignAsset[];
  selectedDesignId: string;
  onSelectDesign: (id: string) => void;
}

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
uniform float u_lightA;
uniform float u_lightB;
varying vec2 v_uv;

vec2 fisheyeUv(vec2 centered, float strength, vec2 shift) {
  float r = length(centered);
  if (r >= 1.0) return vec2(-1.0);
  // Wide-field spherical barrel projection matching assetbench.co.uk homepage lens
  float k = tan(r * strength) / max(r * tan(strength), 0.0001);
  vec2 warped = centered * k;
  return warped * 0.5 + 0.5 + shift;
}

vec3 sampleCard(sampler2D tex, vec2 uv, float isLightBg) {
  vec2 clamped = clamp(uv, vec2(0.002), vec2(0.998));
  vec4 s = texture2D(tex, vec2(clamped.x, 1.0 - clamped.y));
  float d = length(clamped - 0.5);
  vec3 darkStudio = mix(vec3(0.095, 0.135, 0.22), vec3(0.025, 0.042, 0.085), smoothstep(0.0, 0.65, d));
  vec3 lightStudio = mix(vec3(0.91, 0.93, 0.96), vec3(0.75, 0.79, 0.85), smoothstep(0.0, 0.68, d));
  vec3 studio = mix(darkStudio, lightStudio, isLightBg);
  return mix(studio, s.rgb, s.a);
}

void main() {
  vec2 c = v_uv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;

  float edge = smoothstep(0.45, 0.98, r);
  vec2 shift = u_tilt * 0.045;
  float slideA = -u_mix * u_dir * 0.58;
  float slideB = (1.0 - u_mix) * u_dir * 0.58;

  // Chromatic dispersion toward the outer bevel of the glass sphere
  vec2 uvR_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0) + c * edge * 0.011);
  vec2 uvG_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0));
  vec2 uvB_A = fisheyeUv(c, 0.68, shift + vec2(slideA, 0.0) - c * edge * 0.011);
  vec3 colA = vec3(
    sampleCard(u_texA, uvR_A, u_lightA).r,
    sampleCard(u_texA, uvG_A, u_lightA).g,
    sampleCard(u_texA, uvB_A, u_lightA).b
  );

  vec2 uvR_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0) + c * edge * 0.011);
  vec2 uvG_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0));
  vec2 uvB_B = fisheyeUv(c, 0.68, shift + vec2(slideB, 0.0) - c * edge * 0.011);
  vec3 colB = vec3(
    sampleCard(u_texB, uvR_B, u_lightB).r,
    sampleCard(u_texB, uvG_B, u_lightB).g,
    sampleCard(u_texB, uvB_B, u_lightB).b
  );

  vec3 col = mix(colA, colB, u_mix);

  // Subtle glass fresnel darkening at extreme rim & cool glass rim sheen
  float rim = smoothstep(0.68, 1.0, r);
  col *= 1.0 - rim * 0.36;
  col += vec3(0.42, 0.52, 0.72) * pow(rim, 3.0) * 0.28;
  gl_FragColor = vec4(col, 1.0);
}
`;

function compileProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const createShader = (type: number, src: string) => {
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

/**
 * Draw any aspect-ratio design artwork centered with optical breathing room onto
 * a square canvas so wide wordmarks and square emblems wrap cleanly inside the sphere.
 */
function rasterizeSquareLensCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, size, size);
  const nw = img.naturalWidth || size;
  const nh = img.naturalHeight || size;
  const pad = size * 0.13;
  const avail = size - pad * 2;
  const scale = Math.min(avail / nw, avail / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  ctx.drawImage(img, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
  return canvas;
}

interface TextureEntry {
  tex: WebGLTexture;
  ready: boolean;
}

export const FisheyeLensOrb: React.FC<FisheyeLensOrbProps> = ({
  designs,
  selectedDesignId,
  onSelectDesign,
}) => {
  const orbRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hasGl, setHasGl] = useState(false);

  const selectedIndex = Math.max(
    0,
    designs.findIndex((d) => d.id === selectedDesignId)
  );
  const selectedDesign = designs[selectedIndex] ?? designs[0];

  const prevIndexRef = useRef<number>(selectedIndex);
  const prevSrcRef = useRef<string>(selectedDesign?.src ?? '');
  const prevLightRef = useRef<boolean>(selectedDesign?.thumbBg === 'light');
  const wheelCooldownRef = useRef<number>(0);
  const dragRef = useRef<{ active: boolean; startX: number; triggered: boolean }>({
    active: false,
    startX: 0,
    triggered: false,
  });

  // Mutable GL engine state kept outside React renders
  const glStateRef = useRef<{
    gl: WebGLRenderingContext | null;
    program: WebGLProgram | null;
    textures: Map<string, TextureEntry>;
    texA: TextureEntry | null;
    texB: TextureEntry | null;
    lightA: number;
    lightB: number;
    mix: number;
    dir: number;
    targetTiltX: number;
    targetTiltY: number;
    tiltX: number;
    tiltY: number;
    dirty: boolean;
    rafId: number;
    disposed: boolean;
    uTexA: WebGLUniformLocation | null;
    uTexB: WebGLUniformLocation | null;
    uMix: WebGLUniformLocation | null;
    uDir: WebGLUniformLocation | null;
    uTilt: WebGLUniformLocation | null;
    uLightA: WebGLUniformLocation | null;
    uLightB: WebGLUniformLocation | null;
    ensureTexture: ((src: string) => TextureEntry | null) | null;
    kick: (() => void) | null;
  }>({
    gl: null,
    program: null,
    textures: new Map(),
    texA: null,
    texB: null,
    lightA: 0,
    lightB: 0,
    mix: 1,
    dir: 1,
    targetTiltX: 0,
    targetTiltY: 0,
    tiltX: 0,
    tiltY: 0,
    dirty: true,
    rafId: 0,
    disposed: false,
    uTexA: null,
    uTexB: null,
    uMix: null,
    uDir: null,
    uTilt: null,
    uLightA: null,
    uLightB: null,
    ensureTexture: null,
    kick: null,
  });

  // Initialize WebGL optical fisheye lens once
  useEffect(() => {
    const canvas = canvasRef.current;
    const orb = orbRef.current;
    if (!canvas || !orb) return;

    const state = glStateRef.current;
    state.disposed = false;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

    const program = compileProgram(gl);
    if (!program) return;

    state.gl = gl;
    state.program = program;

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    state.uTexA = gl.getUniformLocation(program, 'u_texA');
    state.uTexB = gl.getUniformLocation(program, 'u_texB');
    state.uMix = gl.getUniformLocation(program, 'u_mix');
    state.uDir = gl.getUniformLocation(program, 'u_dir');
    state.uTilt = gl.getUniformLocation(program, 'u_tilt');
    state.uLightA = gl.getUniformLocation(program, 'u_lightA');
    state.uLightB = gl.getUniformLocation(program, 'u_lightB');

    const createBlankTex = () => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([10, 17, 32, 0])
      );
      return tex;
    };

    const drawFrame = () => {
      if (state.disposed || !state.gl || !state.program || !state.texA || !state.texB) {
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = Math.max(256, Math.round((orb.clientWidth || 210) * dpr));
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.texA.tex);
      gl.uniform1i(state.uTexA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, state.texB.tex);
      gl.uniform1i(state.uTexB, 1);

      gl.uniform1f(state.uMix, state.mix);
      gl.uniform1f(state.uDir, state.dir);
      gl.uniform2f(state.uTilt, state.tiltX, state.tiltY);
      gl.uniform1f(state.uLightA, state.lightA);
      gl.uniform1f(state.uLightB, state.lightB);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const tick = () => {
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
    };

    const kick = () => {
      state.dirty = true;
      if (!state.rafId && !state.disposed) {
        state.rafId = window.requestAnimationFrame(tick);
      }
    };

    const ensureTexture = (src: string): TextureEntry | null => {
      if (!src) return null;
      const existing = state.textures.get(src);
      if (existing) return existing;

      const entry: TextureEntry = { tex: createBlankTex(), ready: false };
      state.textures.set(src, entry);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        if (state.disposed || !state.gl) return;
        const square = rasterizeSquareLensCanvas(img);
        gl.bindTexture(gl.TEXTURE_2D, entry.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, square);
        entry.ready = true;
        kick();
      };
      img.src = src;
      return entry;
    };

    state.ensureTexture = ensureTexture;
    state.kick = kick;

    const initial = ensureTexture(selectedDesign?.src ?? '');
    state.texA = initial;
    state.texB = initial;
    state.lightA = selectedDesign?.thumbBg === 'light' ? 1 : 0;
    state.lightB = state.lightA;
    state.mix = 1;
    setHasGl(true);
    kick();

    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (state.disposed || resizeRaf) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        if (!state.disposed) kick();
      });
    });
    ro.observe(orb);

    return () => {
      state.disposed = true;
      ro.disconnect();
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      if (state.rafId) window.cancelAnimationFrame(state.rafId);
      for (const entry of state.textures.values()) {
        gl.deleteTexture(entry.tex);
      }
      state.textures.clear();
      if (quadBuffer) gl.deleteBuffer(quadBuffer);
      gl.deleteProgram(program);
      state.gl = null;
      state.program = null;
      state.ensureTexture = null;
      state.kick = null;
    };
  }, []);

  // Trigger optical slide transition whenever selected design changes
  useEffect(() => {
    const state = glStateRef.current;
    if (!selectedDesign || !state.ensureTexture || !state.kick) return;

    const prevIdx = prevIndexRef.current;
    const n = designs.length;
    let dir = 1;
    if (n > 1 && prevIdx !== selectedIndex) {
      let delta = ((selectedIndex - prevIdx) % n + n) % n;
      if (delta > n / 2) delta -= n;
      dir = delta >= 0 ? 1 : -1;
    }

    const fromSrc = prevSrcRef.current || selectedDesign.src;
    const fromLight = prevLightRef.current ? 1 : 0;
    const toLight = selectedDesign.thumbBg === 'light' ? 1 : 0;

    if (fromSrc !== selectedDesign.src) {
      state.texA = state.ensureTexture(fromSrc);
      state.texB = state.ensureTexture(selectedDesign.src);
      state.lightA = fromLight;
      state.lightB = toLight;
      state.dir = dir;
      state.mix = 0;
    } else {
      const tex = state.ensureTexture(selectedDesign.src);
      state.texA = tex;
      state.texB = tex;
      state.lightA = toLight;
      state.lightB = toLight;
      state.mix = 1;
    }

    // Preload adjacent thumbnails for instant optical flicks
    if (n > 1) {
      const nextDesign = designs[(selectedIndex + 1) % n];
      const prevDesign = designs[(selectedIndex - 1 + n) % n];
      if (nextDesign) state.ensureTexture(nextDesign.src);
      if (prevDesign) state.ensureTexture(prevDesign.src);
    }

    prevIndexRef.current = selectedIndex;
    prevSrcRef.current = selectedDesign.src;
    prevLightRef.current = selectedDesign.thumbBg === 'light';
    state.kick();
  }, [selectedDesign, selectedIndex, designs]);

  const stepDesign = (delta: number) => {
    if (designs.length <= 1) return;
    const nextIdx = (selectedIndex + delta + designs.length) % designs.length;
    onSelectDesign(designs[nextIdx].id);
  };

  // Non-passive mousewheel listener on the orb stage so scrolling cycles designs without scrolling the page
  const stageRef = useRef<HTMLDivElement>(null);
  const stepDesignRef = useRef(stepDesign);
  stepDesignRef.current = stepDesign;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - wheelCooldownRef.current < 160) return;
      const primary = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(primary) < 4) return;
      wheelCooldownRef.current = now;
      stepDesignRef.current(primary > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const orb = orbRef.current;
    if (!orb) return;
    const rect = orb.getBoundingClientRect();
    if (rect.width && rect.height) {
      glStateRef.current.targetTiltX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      glStateRef.current.targetTiltY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      glStateRef.current.kick?.();
    }

    if (dragRef.current.active && !dragRef.current.triggered) {
      const dx = e.clientX - dragRef.current.startX;
      if (Math.abs(dx) > 26) {
        dragRef.current.triggered = true;
        stepDesign(dx < 0 ? 1 : -1);
      }
    }
  };

  const handleOrbPointerLeave = () => {
    glStateRef.current.targetTiltX = 0;
    glStateRef.current.targetTiltY = 0;
    glStateRef.current.kick?.();
    dragRef.current.active = false;
  };

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = { active: true, startX: e.clientX, triggered: false };
  };

  const handleOrbPointerUp = () => {
    dragRef.current.active = false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepDesign(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepDesign(1);
    }
  };

  if (!selectedDesign) return null;

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="region"
      aria-label="Optical fisheye lens design browser"
      onKeyDown={handleKeyDown}
      className="ab-fisheye-stage relative flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-400/20 px-2 py-2.5 select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70"
    >
      <div className="flex items-center justify-center gap-3 w-full">
        {/* Left circular nav arrow */}
        <button
          type="button"
          onClick={() => stepDesign(-1)}
          aria-label="Previous design"
          className="ab-fisheye-nav flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-200 cursor-pointer"
        >
          <ChevronLeft className="h-4.5 w-4.5" />
        </button>

        {/* Circular Optical Fisheye Lens Orb */}
        <div
          className="ab-fisheye-orb-shell shrink-0 cursor-grab active:cursor-grabbing"
          onPointerMove={handleOrbPointerMove}
          onPointerLeave={handleOrbPointerLeave}
          onPointerDown={handleOrbPointerDown}
          onPointerUp={handleOrbPointerUp}
          title={`${selectedDesign.name} — drag or scroll to browse`}
        >
          <div
            ref={orbRef}
            className={`ab-fisheye-orb ${hasGl ? 'has-gl' : ''}`}
          >
            <canvas
              ref={canvasRef}
              width={512}
              height={512}
              aria-hidden="true"
              className="ab-fisheye-canvas"
            />
            <img
              src={selectedDesign.src}
              alt={selectedDesign.name}
              draggable={false}
              referrerPolicy="no-referrer"
              className={`ab-fisheye-fallback ${
                selectedDesign.thumbBg === 'light' ? 'bg-slate-200' : 'bg-[#070b15]'
              }`}
            />
            <span className="ab-fisheye-glass" aria-hidden="true" />
          </div>
        </div>

        {/* Right circular nav arrow */}
        <button
          type="button"
          onClick={() => stepDesign(1)}
          aria-label="Next design"
          className="ab-fisheye-nav flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-200 cursor-pointer"
        >
          <ChevronRight className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Centered design title & optical lens caption */}
      <div className="flex items-center justify-between w-full px-1 text-[10px]">
        <span className="font-semibold text-amber-200/95 truncate max-w-[68%]">
          {selectedDesign.name}
        </span>
        <span className="font-mono text-slate-400 whitespace-nowrap">
          Scroll / swipe lens
        </span>
      </div>
    </div>
  );
};
