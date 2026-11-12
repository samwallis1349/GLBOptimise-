/**
 * Vault particle effects in the Vault's blue and gold. One small canvas engine
 * with three presets, used two ways:
 *
 *  - Live on the page: mountVaultParticles(hostEl, { preset }) draws behind
 *    whatever is in hostEl. Pauses when off screen or the tab is hidden, and
 *    draws a single still frame under prefers-reduced-motion.
 *  - Offline by the Vault Artist (scripts/vault-artist/particles.mjs): the same
 *    createSim() is stepped frame by frame to bake sprite sheets and banner
 *    videos, so what is sold or booked matches what is on the page.
 *
 * Seeded, so a given preset + seed always draws the same thing.
 */

export const VAULT_COLOURS = {
  gold: ['#fff1c7', '#ffd36b', '#e8a917'],
  blue: ['#7fb2ff', '#2f62e0'],
};

/**
 * Presets. Each is plain data so the agent can add new ones without touching
 * the engine: spawn area, speed, life, size, colours, glow and gravity.
 */
export const PRESETS = {
  /** Slow gold motes drifting up through the hero, the default. */
  'gold-dust': {
    count: 70, spawn: 'field', life: [5, 9], size: [0.8, 2.6], speed: [6, 18], angle: [-100, -80],
    gravity: -2, drag: 0.2, twinkle: 1, glow: 10, mix: { gold: 0.8, blue: 0.2 },
  },
  /** A short burst of sparks from one point: unlocks, purchases, reveals. */
  'vault-sparks': {
    count: 90, spawn: 'point', life: [0.6, 1.4], size: [0.8, 2.2], speed: [80, 260], angle: [0, 360],
    gravity: 140, drag: 1.6, twinkle: 0, glow: 14, streak: 1, mix: { gold: 0.9, blue: 0.1 }, loop: 1.6,
  },
  /** Cool blue embers rising, with the odd gold fleck: backdrops and banners. */
  'blue-embers': {
    count: 60, spawn: 'floor', life: [2.5, 5], size: [1, 3.2], speed: [20, 55], angle: [-105, -75],
    gravity: -6, drag: 0.4, twinkle: 0.6, glow: 16, mix: { gold: 0.15, blue: 0.85 },
  },
  /** Gold coins glinting down: merch drops and sales. */
  'coin-rain': {
    count: 40, spawn: 'ceiling', life: [2.5, 4], size: [2.4, 4.4], speed: [40, 90], angle: [80, 100],
    gravity: 60, drag: 0.1, twinkle: 0.4, glow: 8, shape: 'coin', mix: { gold: 1, blue: 0 },
  },
};

/** Mulberry32: tiny seeded RNG. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A particle simulation sized to w × h CSS pixels.
 * @param {string | object} preset  a PRESETS key or a preset object
 * @param {{ width: number, height: number, seed?: number, origin?: { x: number, y: number }, scale?: number }} opts
 *   `scale` multiplies speeds and gravity (and sizes by its square root), for baking at sizes far from the page's.
 */
export function createSim(preset, { width, height, seed = 7, origin, scale = 1 } = {}) {
  const base = typeof preset === 'string' ? PRESETS[preset] : preset;
  if (!base) throw new Error(`Unknown particle preset '${preset}'`);
  const k = Math.sqrt(scale);
  const p = { ...base, speed: base.speed.map((v) => v * scale), gravity: base.gravity * scale, size: base.size.map((v) => v * k), glow: base.glow * k };
  const rand = rng(seed);
  const range = ([a, b]) => a + (b - a) * rand();
  const pick = (list) => list[Math.floor(rand() * list.length)];
  let w = width;
  let h = height;
  let o = origin || { x: w / 2, y: h / 2 };
  let time = 0;
  const parts = [];

  function spawn(fresh) {
    const life = range(p.life);
    const a = (range(p.angle) * Math.PI) / 180;
    const s = range(p.speed);
    let x, y;
    if (p.spawn === 'point') { x = o.x; y = o.y; }
    else if (p.spawn === 'floor') { x = rand() * w; y = h + 4; }
    else if (p.spawn === 'ceiling') { x = rand() * w; y = -6; }
    else { x = rand() * w; y = rand() * h; }
    const gold = rand() < p.mix.gold;
    return {
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life, age: fresh && p.spawn !== 'point' ? rand() * life : 0,
      size: range(p.size), colour: pick(gold ? VAULT_COLOURS.gold : VAULT_COLOURS.blue),
      phase: rand() * Math.PI * 2, spin: rand() * Math.PI,
    };
  }
  for (let i = 0; i < p.count; i++) parts.push(spawn(true));

  return {
    preset: p,
    resize(nw, nh) { w = nw; h = nh; if (!origin) o = { x: w / 2, y: h / 2 }; },
    setOrigin(pt) { o = pt; },
    /** Advance by dt seconds (clamped so a background tab can't explode it). */
    step(dt) {
      dt = Math.min(dt, 0.05);
      time += dt;
      // Bursts restart as a group every `loop` seconds.
      if (p.loop && time >= p.loop) { time -= p.loop; for (let i = 0; i < parts.length; i++) parts[i] = spawn(false); }
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i];
        q.age += dt;
        if (q.age >= q.life) { if (!p.loop) parts[i] = spawn(false); continue; }
        const d = Math.exp(-p.drag * dt);
        q.vx *= d; q.vy = q.vy * d + p.gravity * dt;
        q.x += q.vx * dt; q.y += q.vy * dt;
        q.spin += dt * 3;
      }
    },
    /** Draw onto a 2D context already scaled to CSS pixels. Leaves the canvas transparent behind. */
    draw(ctx) {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const q of parts) {
        if (q.age >= q.life) continue;
        const t = q.age / q.life;
        const fade = Math.min(1, t * 6) * (1 - t) ** 1.2;
        const tw = p.twinkle ? 0.6 + 0.4 * Math.sin(q.phase + q.age * 7) * p.twinkle : 1;
        const alpha = Math.max(0, fade * tw);
        if (alpha < 0.01) continue;
        ctx.globalAlpha = alpha;
        ctx.shadowColor = q.colour;
        ctx.shadowBlur = p.glow;
        ctx.fillStyle = q.colour;
        ctx.strokeStyle = q.colour;
        if (p.streak) {
          ctx.lineWidth = q.size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(q.x, q.y);
          ctx.lineTo(q.x - q.vx * 0.05, q.y - q.vy * 0.05);
          ctx.stroke();
        } else if (p.shape === 'coin') {
          // A coin seen edge-on as it turns: an ellipse whose width follows the spin.
          ctx.beginPath();
          ctx.ellipse(q.x, q.y, q.size * Math.max(0.15, Math.abs(Math.cos(q.spin))), q.size, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(q.x, q.y, q.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    },
  };
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Draw a preset behind the contents of `host` (which gets position: relative if it is static).
 * @returns {{ destroy(): void, burst(pt?: {x:number,y:number}): void }}
 */
export function mountVaultParticles(host, { preset = 'gold-dust', seed = 7, maxDpr = 2 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'vault-particles';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '0' });
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.prepend(canvas);
  const ctx = canvas.getContext('2d');
  let sim = null;
  let raf = 0;
  let last = 0;
  let visible = true;

  function size() {
    const r = host.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (sim) sim.resize(r.width, r.height); else sim = createSim(preset, { width: r.width, height: r.height, seed });
  }
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    sim.step(last ? (now - last) / 1000 : 0.016);
    last = now;
    sim.draw(ctx);
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && !reducedMotion()) { last = 0; raf = requestAnimationFrame(frame); } };

  size();
  if (reducedMotion()) { sim.step(0.05); sim.draw(ctx); } else start();

  const ro = new ResizeObserver(() => { size(); if (reducedMotion()) sim.draw(ctx); });
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
  io.observe(host);
  const onVis = () => { if (!document.hidden) start(); };
  document.addEventListener('visibilitychange', onVis);

  return {
    /** Restart a burst-type preset at a point (CSS px inside host). */
    burst(pt) { sim = createSim(preset, { width: canvas.clientWidth, height: canvas.clientHeight, seed: Date.now() & 0xffff, origin: pt }); start(); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis); canvas.remove(); },
  };
}
