/**
 * Frame planning, naming, sheet layout and the JSON atlas. Pure functions.
 */
import { MAX_FRAMES_PER_CLIP } from './presets.js';

export function slug(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'clip';
}

/**
 * Sample times for a clip. Loop-safe leaves the last frame out, because it
 * would repeat the first one when the animation wraps round.
 */
export function sampleTimes(duration, fps, loopSafe = true) {
  if (!(duration > 0)) return [0];
  const n = Math.max(1, Math.min(MAX_FRAMES_PER_CLIP, Math.round(duration * fps)));
  if (loopSafe || n === 1) return Array.from({ length: n }, (_, i) => (i * duration) / n);
  return Array.from({ length: n }, (_, i) => (i * duration) / (n - 1));
}

/**
 * A fixed number of frames spread evenly over a clip (the merged tool's Frame Count slider, 23 Nov). Loop-safe
 * leaves the end out, as sampleTimes does, so the loop doesn't repeat its first frame.
 */
export function countTimes(duration, count, loopSafe = true) {
  if (!(duration > 0)) return [0];
  const n = Math.max(1, Math.min(MAX_FRAMES_PER_CLIP, Math.round(count) || 1));
  if (loopSafe || n === 1) return Array.from({ length: n }, (_, i) => (i * duration) / n);
  return Array.from({ length: n }, (_, i) => (i * duration) / (n - 1));
}

/** The sample times for a clip: a fixed frameCount when given, otherwise by fps. */
export function clipTimes(duration, { fps = 12, frameCount = null, loopSafe = true } = {}) {
  return frameCount ? countTimes(duration, frameCount, loopSafe) : sampleTimes(duration, fps, loopSafe);
}

/**
 * Loop modes per animation slot (18 Dec 2026): 'loop' (loop-safe when asked), 'once' (first to last frame, no loop)
 * and 'pingpong' (forward, then back without repeating the ends, so it loops in any engine).
 */
export const LOOP_MODES = ['loop', 'once', 'pingpong'];
export function slotTimes(duration, { fps = 12, frameCount = null, loopSafe = true, mode = 'loop' } = {}) {
  if (mode === 'once') return clipTimes(duration, { fps, frameCount, loopSafe: false });
  if (mode === 'pingpong') {
    const fwd = clipTimes(duration, { fps, frameCount, loopSafe: false });
    return fwd.length > 2 ? fwd.concat(fwd.slice(1, -1).reverse()) : fwd;
  }
  return clipTimes(duration, { fps, frameCount, loopSafe });
}

export function frameName(pattern, { model, anim, dir, frame }) {
  const name = String(pattern || '{model}_{anim}_{dir}_{frame}')
    .replaceAll('{model}', slug(model))
    .replaceAll('{anim}', slug(anim))
    .replaceAll('{dir}', dir)
    .replaceAll('{frame}', String(frame).padStart(2, '0'))
    .replaceAll('{num}', String(frame + 1).padStart(3, '0')); // 1-based, e.g. robot_iso_idle_se_001
  return name.replace(/[^\w.-]+/g, '_');
}

/**
 * Builds the list of sprite rows: one row per animation × direction.
 * clips: [{ name, duration }] (empty = one static frame per direction).
 */
export function planFrames({ model, clips, dirs, fps, loopSafe = true, pattern, frameCount = null, settingsFor = null }) {
  const anims = clips.length ? clips : [{ name: 'static', duration: 0, static: true }];
  const rows = [];
  const used = new Set();
  const usedAnim = new Set();
  for (const clip of anims) {
    // per-slot settings (18 Dec 2026): { mode, speed, inPlace, name }; without them every clip loops as before
    const s = (!clip.static && settingsFor?.(clip)) || {};
    const mode = s.mode ?? 'loop';
    const times = clip.static ? [0] : slotTimes(clip.duration, { fps, frameCount, loopSafe, mode });
    const speed = s.speed > 0 ? s.speed : 1;
    let anim = clip.static ? 'static' : (s.name || clip.name);
    while (usedAnim.has(anim)) anim += '_2'; // two slots with one clip name stay apart
    usedAnim.add(anim);
    for (const dir of dirs) {
      const frames = times.map((time, i) => {
        let name = frameName(pattern, { model, anim, dir, frame: i });
        while (used.has(name)) name += '_';
        used.add(name);
        return { name, time, index: i };
      });
      rows.push({
        anim, animSlug: slug(anim), dir, clip: clip.static ? null : clip, frames,
        fps: clip.static ? 0 : +(fps * speed).toFixed(3), speed, mode,
        loop: !clip.static && mode !== 'once' && (mode === 'pingpong' || loopSafe),
        ...(s.inPlace != null ? { inPlace: !!s.inPlace } : {}),
      });
    }
  }
  return rows;
}

export function countFrames(rows) {
  return rows.reduce((n, r) => n + r.frames.length, 0);
}

/**
 * Places every frame on the sheet. Each animation × direction starts on a new
 * row; a long one wraps onto more rows when it would pass maxWidth.
 */
export function layoutSheet(rows, cell, maxWidth = 4096) {
  const longest = Math.max(1, ...rows.map((r) => r.frames.length));
  const cols = Math.max(1, Math.min(longest, Math.floor(maxWidth / cell)));
  const placed = [];
  let y = 0;
  for (const row of rows) {
    row.frames.forEach((f, i) => {
      placed.push({ ...f, anim: row.anim, dir: row.dir, x: (i % cols) * cell, y: (y + Math.floor(i / cols)) * cell });
    });
    y += Math.ceil(row.frames.length / cols);
  }
  return { width: cols * cell, height: y * cell, cols, placed };
}

/** JSON atlas: frames by name, plus an animations index engines can loop over. */
export function buildAtlas({ image, layout, rows, cell, anchor, fps, loopSafe, tileW, model, angle = 30, view = 'iso' }) {
  const rowOf = new Map(rows.map((r) => [`${r.anim}|${r.dir}`, r]));
  const frames = {};
  for (const p of layout.placed) {
    const r = rowOf.get(`${p.anim}|${p.dir}`);
    const rf = r?.fps ?? fps;
    frames[p.name] = {
      frame: { x: p.x, y: p.y, w: cell, h: cell },
      anchor: { x: anchor.x, y: anchor.y },
      pivot: { x: +(anchor.x / cell).toFixed(4), y: +(anchor.y / cell).toFixed(4) },
      anim: p.anim, dir: p.dir, index: p.index,
      ...(rf ? { duration: Math.round(1000 / rf) } : {}), // ms on screen (18 Dec 2026: frame timings)
    };
  }
  const animations = {};
  for (const r of rows) {
    (animations[r.anim] ??= {
      fps: r.anim === 'static' ? 0 : r.fps ?? fps,
      loop: r.anim !== 'static' && (r.loop ?? loopSafe),
      ...(r.mode ? { mode: r.mode } : {}),
      ...(r.speed && r.speed !== 1 ? { speed: r.speed } : {}),
      directions: {},
    });
    animations[r.anim].directions[r.dir] = r.frames.map((f) => f.name);
  }
  return {
    frames,
    animations,
    meta: {
      app: 'AssetBench Model to Iso Sprites',
      image,
      model,
      size: { w: layout.width, h: layout.height },
      cell: { w: cell, h: cell },
      tile: { w: tileW, h: Math.round(tileW * Math.sin((angle * Math.PI) / 180) * 100) / 100, metres: 1 },
      cameraAngle: view === 'iso' ? angle : 0,
      view,
      projection: view === 'iso'
        ? `isometric: 45° turn, camera ${angle}° above the ground${Math.abs(angle - 30) < 0.01 ? ' (true 2:1 tiles)' : ''}`
        : `orthographic ${view}: camera level with the model, looking straight at it`,
      anchorNote: 'anchor = pixel in each cell that sits on the tile centre',
    },
  };
}
