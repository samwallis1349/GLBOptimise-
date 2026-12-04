// 🎫 The Listings workshop's job pieces (2 Dec 2026), used by LiveRoom.js:
//   createSpeechBubble   a glossy 3D speech bubble - spins over the ticket basket while it holds a job ("place when one
//                        has a speech bubble rotating on top of basket nice graphic animated"), and floats over the
//                        robot's head while he works a ticket
//   ArrivalsBoard        the wall TV as an arrivals board: the agent's live activity + the newest orders
//   TabletScreens        the three mini tablets: their AssetBench screen turned the right way up, with a light show
//   applyGrip            curls the robot's right-hand fingers round the scroll he is carrying
import * as THREE from 'three';
import { createArmAssemblyStation } from './armAssembly.js';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ── speech bubble ───────────────────────────────────────────────────────────────────────────────────────────────
/**
 * @param {number} size   bubble width in world units
 * @param {{ spin?: boolean, accent?: string }} opts  spin: turn round and round (basket); otherwise face the camera
 */
export function createSpeechBubble(size, { spin = true, accent = '#f5b301' } = {}) {
  const W = 1.6, H = 1.0, R = 0.32;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2 + R, -H / 2);
  shape.lineTo(-0.18, -H / 2);
  shape.lineTo(-0.34, -H / 2 - 0.42); // the tail
  shape.lineTo(0.12, -H / 2);
  shape.lineTo(W / 2 - R, -H / 2);
  shape.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + R);
  shape.lineTo(W / 2, H / 2 - R);
  shape.quadraticCurveTo(W / 2, H / 2, W / 2 - R, H / 2);
  shape.lineTo(-W / 2 + R, H / 2);
  shape.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - R);
  shape.lineTo(-W / 2, -H / 2 + R);
  shape.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + R, -H / 2);
  const depth = 0.16;
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 4, curveSegments: 10 });
  geo.translate(0, 0, -depth / 2);
  const shell = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.05, emissive: new THREE.Color(accent), emissiveIntensity: 0.12 }));

  // the face: drawn on a canvas, shown on both sides
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 320;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const faceMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  const faceGeo = new THREE.PlaneGeometry(W * 0.9, H * 0.9);
  const front = new THREE.Mesh(faceGeo, faceMat);
  front.position.z = depth / 2 + 0.065;
  const back = new THREE.Mesh(faceGeo, faceMat);
  back.position.z = -depth / 2 - 0.065;
  back.rotation.y = Math.PI;

  // a soft glowing halo ring underneath
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.035, 8, 48),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(accent), transparent: true, opacity: 0.7, toneMapped: false }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -H / 2 - 0.62;

  const body = new THREE.Group();
  body.add(shell, front, back);
  const group = new THREE.Group();
  group.add(body, ring);
  group.scale.setScalar(size / W);
  group.visible = false;
  group.name = 'speechBubble';
  shell.castShadow = true;

  let icon = '🎫', line1 = '', line2 = '', t = 0, shown = 0, want = false, dots = 0, lastDots = -1;
  const draw = () => {
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `120px ${FONT}`;
    c.fillText(icon, 256, 96);
    c.fillStyle = '#0f172a';
    c.font = `800 62px ${FONT}`;
    const l1 = line1.includes('…') ? line1.replace('…', '.'.repeat(dots + 1).padEnd(3, ' ')) : line1;
    c.fillText(l1, 256, 206, 480);
    c.fillStyle = '#b45309';
    c.font = `700 44px ${MONO}`;
    c.fillText(line2, 256, 270, 480);
    tex.needsUpdate = true;
  };

  return {
    group,
    /** what the bubble says; empty hides it */
    set(nextIcon, nextLine1 = '', nextLine2 = '') {
      want = Boolean(nextIcon);
      if (!want) return;
      if (nextIcon === icon && nextLine1 === line1 && nextLine2 === line2) return;
      icon = nextIcon; line1 = nextLine1; line2 = nextLine2;
      lastDots = -1;
      draw();
    },
    update(dt, camera) {
      t += dt;
      shown += ((want ? 1 : 0) - shown) * Math.min(1, dt * 7);
      group.visible = shown > 0.02;
      if (!group.visible) return;
      // pop in with a little overshoot, bob, and spin (or face the camera)
      const pop = want ? 1 + Math.sin(Math.min(1, shown) * Math.PI) * 0.12 : shown;
      body.scale.setScalar(Math.max(0.001, shown * pop));
      body.position.y = Math.sin(t * 2.2) * 0.08;
      if (spin) body.rotation.y += dt * 1.25;
      else if (camera) {
        group.quaternion.copy(camera.quaternion);
      }
      ring.scale.setScalar(0.85 + Math.sin(t * 3) * 0.12);
      ring.material.opacity = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(t * 3)) * shown;
      ring.visible = spin;
      const d = Math.floor(t * 2.5) % 3;
      if (d !== lastDots && line1.includes('…')) { dots = d; lastDots = d; draw(); }
    },
    dispose() { geo.dispose(); faceGeo.dispose(); tex.dispose(); faceMat.dispose(); shell.material.dispose(); ring.geometry.dispose(); ring.material.dispose(); },
  };
}

// ── arrivals board (the wall TV) ────────────────────────────────────────────────────────────────────────────────
const STATUS = {
  printing: { label: 'PRINTING', color: '#f5b301' },
  basket: { label: 'IN BASKET', color: '#fbbf24' },
  reading: { label: 'READING', color: '#22d3ee' },
  working: { label: 'WORKING', color: '#a78bfa' },
  review: { label: 'REVIEW', color: '#f472b6' },
  done: { label: 'DELIVERED', color: '#34d399' },
};

export class ArrivalsBoard {
  /** @param {THREE.Material} screenMat  the TV's screen material - its picture becomes the board */
  constructor(screenMat) {
    this.cv = document.createElement('canvas');
    this.cv.width = 1280; this.cv.height = 720;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.flipY = screenMat.emissiveMap?.flipY ?? screenMat.map?.flipY ?? false;
    this.tex.anisotropy = 8;
    screenMat.map = this.tex;
    screenMat.emissiveMap = this.tex;
    screenMat.color?.setHex(0xffffff);
    screenMat.emissive?.setHex(0xffffff);
    screenMat.emissiveIntensity = 0.9;
    screenMat.needsUpdate = true;
    this.jobs = []; // newest first: { ticket, ts, toolName, who, price, status, arrivedAt }
    this.agent = { name: 'BenchBot', icon: '🤖', text: 'Waiting for the next order', state: 'idle' };
    this.activity = new Array(36).fill(0); // one bar per 10 s: how busy the agent was
    this.t = 0;
    this.acc = 0;
    this.bucket = 0;
    this.draw();
  }

  setAgent(icon, text, state) {
    if (this.agent.text === text && this.agent.icon === icon) return;
    this.agent = { ...this.agent, icon, text, state };
    this.dirty = true;
  }

  addJob(job, status = 'printing') {
    if (this.jobs.some((j) => j.id === job.id)) return;
    this.jobs.unshift({ ...job, status, arrivedAt: this.t });
    this.jobs.length = Math.min(this.jobs.length, 8);
    this.dirty = true;
  }

  setStatus(id, status) {
    const j = this.jobs.find((x) => x.id === id);
    if (j && j.status !== status) { j.status = status; this.dirty = true; }
  }

  update(dt, busy) {
    this.t += dt;
    this.bucket += dt;
    this.activity[this.activity.length - 1] = Math.min(1, this.activity.at(-1) + (busy ? dt / 10 : 0));
    if (this.bucket >= 10) { this.bucket = 0; this.activity.shift(); this.activity.push(0); }
    this.acc += dt;
    // 8 fps is plenty for the blinking and the flash on new arrivals
    if (this.acc < 0.125 && !this.dirty) return;
    this.acc = 0;
    this.dirty = false;
    this.draw();
  }

  draw() {
    const c = this.cv.getContext('2d');
    const W = this.cv.width, H = this.cv.height, t = this.t;
    // background: deep navy with a faint grid
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b1222'); bg.addColorStop(1, '#060a14');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(56,189,248,0.06)'; c.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (let y = 0; y < H; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }

    // header
    c.fillStyle = '#f5b301'; c.fillRect(0, 0, W, 78);
    c.fillStyle = '#0b1222'; c.textBaseline = 'middle';
    c.font = `900 40px ${FONT}`; c.textAlign = 'left';
    c.fillText('🎫  WORKSHOP ARRIVALS', 28, 40);
    const now = new Date();
    c.font = `800 36px ${MONO}`; c.textAlign = 'right';
    c.fillText(now.toTimeString().slice(0, 5), W - 28, 40);
    const live = Math.sin(t * 4) > 0;
    c.fillStyle = live ? '#dc2626' : 'rgba(220,38,38,0.35)';
    c.beginPath(); c.arc(W - 150, 40, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#0b1222'; c.font = `800 22px ${FONT}`; c.fillText('LIVE', W - 168, 41);

    // agent panel (left)
    const px = 28, py = 100, pw = 400, ph = 520;
    c.fillStyle = 'rgba(15,23,42,0.85)'; roundRect(c, px, py, pw, ph, 18); c.fill();
    c.strokeStyle = 'rgba(34,211,238,0.35)'; c.lineWidth = 2; c.stroke();
    c.textAlign = 'left'; c.fillStyle = '#67e8f9'; c.font = `800 22px ${FONT}`;
    c.fillText('AGENT ON SHIFT', px + 24, py + 34);
    c.font = `96px ${FONT}`; c.fillText(this.agent.icon, px + 22, py + 120);
    c.fillStyle = '#f8fafc'; c.font = `900 40px ${FONT}`; c.fillText(this.agent.name, px + 136, py + 102);
    const busy = this.agent.state !== 'idle';
    c.fillStyle = busy ? '#34d399' : '#94a3b8'; c.font = `800 22px ${FONT}`;
    c.fillText(busy ? '● ON A JOB' : '● STANDING BY', px + 138, py + 142);
    // status text, wrapped
    c.fillStyle = '#e2e8f0'; c.font = `600 28px ${FONT}`;
    const words = this.agent.text.split(' ');
    let line = '', ly = py + 210;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (c.measureText(test).width > pw - 48 && line) { c.fillText(line, px + 24, ly); line = w; ly += 38; }
      else line = test;
    }
    if (busy) line += '.'.repeat(1 + (Math.floor(t * 2.5) % 3));
    c.fillText(line, px + 24, ly);
    // activity bars (last 6 minutes)
    c.fillStyle = '#67e8f9'; c.font = `800 20px ${FONT}`;
    c.fillText('ACTIVITY · LAST 6 MIN', px + 24, py + 350);
    const bw = (pw - 48) / this.activity.length;
    this.activity.forEach((a, i) => {
      const h = 6 + a * 110;
      const g = c.createLinearGradient(0, py + 480 - h, 0, py + 480);
      g.addColorStop(0, '#22d3ee'); g.addColorStop(1, '#6366f1');
      c.fillStyle = a > 0 ? g : 'rgba(148,163,184,0.25)';
      c.fillRect(px + 24 + i * bw + 1, py + 480 - h, bw - 3, h);
    });
    const done = this.jobs.filter((j) => j.status === 'done').length;
    c.fillStyle = '#94a3b8'; c.font = `700 22px ${FONT}`;
    c.fillText(`${this.jobs.length} order${this.jobs.length === 1 ? '' : 's'} on the board · ${done} delivered`, px + 24, py + 508);

    // arrivals table (right)
    const tx = 456, ty = 100, tw = W - tx - 28;
    c.fillStyle = 'rgba(15,23,42,0.85)'; roundRect(c, tx, ty, tw, 520, 18); c.fill();
    c.strokeStyle = 'rgba(245,179,1,0.35)'; c.stroke();
    const cols = [tx + 22, tx + 120, tx + 250, tx + 520, tx + 620];
    c.fillStyle = '#fbbf24'; c.font = `800 21px ${FONT}`;
    ['TIME', 'TICKET', 'TOOL', 'FOR', 'STATUS'].forEach((h, i) => c.fillText(h, cols[i], ty + 34));
    c.fillStyle = 'rgba(245,179,1,0.35)'; c.fillRect(tx + 18, ty + 52, tw - 36, 2);
    if (!this.jobs.length) {
      c.fillStyle = '#94a3b8'; c.font = `700 32px ${FONT}`; c.textAlign = 'center';
      c.fillText(`Waiting for the next order${'.'.repeat(1 + (Math.floor(t * 2) % 3))}`, tx + tw / 2, ty + 230);
      c.font = `600 22px ${FONT}`; c.fillStyle = '#64748b';
      c.fillText('Every paid job prints a golden ticket', tx + tw / 2, ty + 280);
      c.textAlign = 'left';
    }
    this.jobs.slice(0, 7).forEach((j, i) => {
      const y = ty + 98 + i * 62;
      const age = t - j.arrivedAt;
      if (age < 6 && Math.sin(age * 9) > 0) { // a new arrival flashes
        c.fillStyle = 'rgba(245,179,1,0.18)'; c.fillRect(tx + 12, y - 28, tw - 24, 56);
      }
      const st = STATUS[j.status] ?? STATUS.basket;
      c.fillStyle = '#e2e8f0'; c.font = `700 26px ${MONO}`;
      c.fillText(new Date(j.ts).toTimeString().slice(0, 5), cols[0], y);
      c.fillStyle = '#fde68a'; c.fillText(j.ticket, cols[1], y);
      c.fillStyle = '#f8fafc'; c.font = `700 26px ${FONT}`;
      c.fillText(j.toolName, cols[2], y, 255);
      c.fillStyle = '#cbd5e1'; c.fillText(j.who, cols[3], y, 90);
      c.fillStyle = st.color; roundRect(c, cols[4] - 6, y - 19, 168, 38, 10); c.globalAlpha = 0.18; c.fill(); c.globalAlpha = 1;
      c.font = `900 21px ${FONT}`; c.fillText(st.label, cols[4] + 6, y + 1);
    });

    // ticker
    c.fillStyle = '#111a2e'; c.fillRect(0, H - 72, W, 72);
    c.fillStyle = '#f5b301'; c.fillRect(0, H - 72, W, 3);
    const msg = 'Paid job arrives  ›  golden ticket prints  ›  BenchBot reads it  ›  AI does the work  ›  private review  ›  delivered as one .zip        ';
    c.font = `700 26px ${FONT}`; c.fillStyle = '#cbd5e1';
    const mw = c.measureText(msg).width;
    const off = (t * 90) % mw;
    for (let x = -off; x < W; x += mw) c.fillText(msg, x, H - 34);
    this.tex.needsUpdate = true;
  }

  dispose() { this.tex.dispose(); }
}

// ── LED ticker (the wall's scrolling LED billboard) ─────────────────────────────────────────────────────────────
// 2 Dec 2026 (user: "turn that screen into a scrolling LED screen covers the tv space and the right peg board"):
// a dot-matrix sign built in code - round LEDs on a black face, the unlit ones faintly visible, text stepping right
// to left one LED column at a time. It keeps the arrivals board's interface (setAgent / addJob / setStatus / update)
// so the room's live job feed and BenchBot's status scroll across it, after the config text and the real listings.
const LED_FONT = '900 20px "Arial Black", "Segoe UI", Arial, sans-serif';
const LED_SQUEEZE = 0.7; // glyphs drawn condensed so a dozen-plus characters fit across the sign

export class LedBoard {
  /**
   * @param {number} aspect  the sign's width / height
   * @param {{ text?: string, color?: string, accent?: string, listColor?: string, liveColor?: string, rows?: number, speed?: number }} opts
   *   rows: LEDs from top to bottom; speed: LED columns scrolled per second
   */
  constructor(aspect, { text = 'LISTINGS', color = '#ffb000', accent = '#ff3b30', listColor = '#ffe2a0', liveColor = '#4ade80', rows = 28, speed = 22 } = {}) {
    this.opts = { text, color, accent, listColor, liveColor, speed };
    this.rows = rows;
    this.cols = Math.max(16, Math.round(rows * aspect));
    this.pitch = 14;
    this.cv = document.createElement('canvas');
    this.cv.width = this.cols * this.pitch; this.cv.height = this.rows * this.pitch;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.sprites = new Map();
    this.listings = [];
    this.jobs = [];
    this.agent = null;
    this.t = 0;
    this.off = -1;
    this.strip = null; this.pending = null;
    this.makeBackground();
    this.rebuild();
    this.draw(0);

    // the sign: a thin black case with a slim bezel, the LED face flush on its front. 1 unit wide (hang() scales it).
    const h = 1 / aspect, depth = 0.0077, bez = 0.008; // ~4 cm deep, ~4 cm bezel on a ~5.2 m sign
    this.group = new THREE.Group();
    this.group.name = 'led-ticker';
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.45, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, h, depth), caseMat);
    this.group.add(body);
    this.faceMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 1.7, roughness: 0.3, metalness: 0 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1 - bez * 2, h - bez * 2), this.faceMat);
    face.position.z = depth / 2 + 0.0004;
    face.name = 'led-face';
    this.group.add(face);
  }

  makeBackground() {
    const p = this.pitch;
    this.bg = document.createElement('canvas');
    this.bg.width = this.cv.width; this.bg.height = this.cv.height;
    const c = this.bg.getContext('2d');
    c.fillStyle = '#040404'; c.fillRect(0, 0, this.bg.width, this.bg.height);
    c.fillStyle = '#1c1712'; // unlit LEDs
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
      c.beginPath(); c.arc(x * p + p / 2, y * p + p / 2, p * 0.36, 0, Math.PI * 2); c.fill();
    }
  }

  /** a lit LED of one colour: a soft halo round a bright core (cached per colour) */
  sprite(rgb) {
    let s = this.sprites.get(rgb);
    if (s) return s;
    const p = this.pitch, S = p * 2;
    s = document.createElement('canvas'); s.width = s.height = S;
    const c = s.getContext('2d');
    const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    const halo = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, p);
    halo.addColorStop(0, `rgba(${r},${g},${b},0.55)`); halo.addColorStop(1, `rgba(${r},${g},${b},0)`);
    c.fillStyle = halo; c.fillRect(0, 0, S, S);
    const core = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, p * 0.38);
    core.addColorStop(0, `rgb(${Math.min(255, r + 90)},${Math.min(255, g + 90)},${Math.min(255, b + 90)})`);
    core.addColorStop(0.6, `rgb(${r},${g},${b})`); core.addColorStop(1, `rgba(${r},${g},${b},0.9)`);
    c.fillStyle = core; c.beginPath(); c.arc(S / 2, S / 2, p * 0.38, 0, Math.PI * 2); c.fill();
    this.sprites.set(rgb, s);
    return s;
  }

  setListings(list) { this.listings = list; this.dirty = true; }
  setAgent(icon, text, state) {
    if (this.agent?.text === text) return;
    this.agent = { text, state }; this.dirty = true;
  }
  addJob(job, status = 'printing') {
    if (this.jobs.some((j) => j.id === job.id)) return;
    this.jobs.unshift({ ...job, status });
    this.jobs.length = Math.min(this.jobs.length, 3);
    this.dirty = true;
  }
  setStatus(id, status) {
    const j = this.jobs.find((x) => x.id === id);
    if (j && j.status !== status) { j.status = status; this.dirty = true; }
  }

  /** what scrolls: [text, colour] runs */
  segments() {
    const { text, color, accent, listColor, liveColor } = this.opts;
    const segs = [];
    const star = () => segs.push(['  ★  ', accent]);
    text.split('★').map((s) => s.trim()).filter(Boolean).forEach((s) => { segs.push([s.toUpperCase(), color]); star(); });
    for (const l of this.listings.slice(0, 8)) {
      segs.push([`${String(l.name).toUpperCase()}${l.price ? `  ${l.price}` : ''}`, listColor]); star();
    }
    for (const j of this.jobs) {
      segs.push([`NEW ORDER ${j.ticket ?? ''} ${String(j.toolName ?? '').toUpperCase()} - ${(STATUS[j.status]?.label ?? String(j.status).toUpperCase())}`, liveColor]); star();
    }
    if (this.agent?.state === 'busy') { segs.push([`BENCHBOT: ${this.agent.text.toUpperCase()}`, liveColor]); star(); }
    segs.push(['  ', color]);
    return segs;
  }

  /** render the message into a 1-LED-per-pixel strip; swapped in when the current pass ends so it never jumps */
  rebuild() {
    const segs = this.segments();
    const m = document.createElement('canvas').getContext('2d');
    m.font = LED_FONT;
    const w = Math.max(this.cols + 1, Math.ceil(segs.reduce((a, [s]) => a + m.measureText(s).width, 0) * LED_SQUEEZE) + 1);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = this.rows;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.font = LED_FONT; c.textBaseline = 'middle';
    c.scale(LED_SQUEEZE, 1);
    let x = 0;
    for (const [s, col] of segs) { c.fillStyle = col; c.fillText(s, x, this.rows / 2 + 1); x += c.measureText(s).width; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    const d = c.getImageData(0, 0, w, this.rows).data;
    const px = new Uint32Array(w * this.rows); // 0 = off, else 0x1rrggbb
    for (let i = 0; i < px.length; i++) if (d[i * 4 + 3] > 120) px[i] = 0x1000000 | (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
    const strip = { w, px };
    if (this.strip) this.pending = strip; else this.strip = strip;
  }

  update(dt) {
    this.t += dt;
    if (this.dirty) { this.dirty = false; this.rebuild(); }
    const step = Math.floor(this.t * this.opts.speed);
    if (step !== this.off) this.draw(step);
  }

  draw(step) {
    // one pass = the strip scrolling fully into view; the window's left part still shows the previous pass's tail
    this.passStart ??= step;
    this.prev ??= this.strip;
    while (step - this.passStart >= this.strip.w) {
      this.passStart += this.strip.w;
      this.prev = this.strip;
      if (this.pending) { this.strip = this.pending; this.pending = null; }
    }
    this.off = step;
    const { strip, prev } = this;
    const c = this.cv.getContext('2d');
    const p = this.pitch;
    c.globalCompositeOperation = 'source-over';
    c.drawImage(this.bg, 0, 0);
    c.globalCompositeOperation = 'lighter';
    // text enters at the right edge and leaves at the left
    const shift = (step - this.passStart) - this.cols;
    for (let x = 0; x < this.cols; x++) {
      const i = x + shift;
      const s = i < 0 ? prev : strip, sx = i < 0 ? prev.w + i : i;
      for (let y = 0; y < this.rows; y++) {
        const v = s.px[y * s.w + sx];
        if (v) c.drawImage(this.sprite(v & 0xffffff), x * p - p / 2, y * p - p / 2);
      }
    }
    c.globalCompositeOperation = 'source-over';
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.tex.dispose(); this.faceMat.dispose();
    this.group.traverse((o) => { o.geometry?.dispose(); if (o.material !== this.faceMat) o.material?.dispose?.(); });
  }
}

// ── tablet screens ──────────────────────────────────────────────────────────────────────────────────────────────
// Where the AssetBench screen sits in scifi-tablet.glb's 1024 px texture (measured 2 Dec 2026): the screen with its
// gold border, and the dark glass inside it. The bake has it upside down.
const SCREEN = { x: 0.418, y: 0.219, w: 0.359, h: 0.258 };
const GLASS = { x: 0.432, y: 0.230, w: 0.334, h: 0.235 };

export class TabletScreens {
  constructor() {
    this.mats = [];
    this.t = 0;
    this.acc = 0;
  }

  /** take over one tablet's material (all the tablets then share one animated texture) */
  add(mat) {
    if (!mat?.emissiveMap?.image) return;
    if (!this.emCanvas) this.init(mat);
    mat.map = this.mapTex;
    mat.emissiveMap = this.emTex;
    mat.emissiveIntensity = 1.25;
    mat.needsUpdate = true;
    this.mats.push(mat);
  }

  init(mat) {
    const mk = (img) => {
      const cv = document.createElement('canvas');
      cv.width = img.width; cv.height = img.height;
      const c = cv.getContext('2d');
      c.drawImage(img, 0, 0);
      // turn the screen the right way up: rotate its rectangle 180 degrees in place
      const sx = SCREEN.x * cv.width, sy = SCREEN.y * cv.height, sw = SCREEN.w * cv.width, sh = SCREEN.h * cv.height;
      const crop = document.createElement('canvas');
      crop.width = sw; crop.height = sh;
      crop.getContext('2d').drawImage(cv, sx, sy, sw, sh, 0, 0, sw, sh);
      c.save();
      c.translate(sx + sw / 2, sy + sh / 2);
      c.rotate(Math.PI);
      c.drawImage(crop, -sw / 2, -sh / 2);
      c.restore();
      return cv;
    };
    const tx = (cv, from) => {
      const t = new THREE.CanvasTexture(cv);
      t.flipY = from.flipY;
      t.colorSpace = from.colorSpace;
      t.wrapS = from.wrapS; t.wrapT = from.wrapT;
      t.anisotropy = from.anisotropy;
      return t;
    };
    this.mapCanvas = mat.map?.image ? mk(mat.map.image) : null;
    this.mapTex = this.mapCanvas ? tx(this.mapCanvas, mat.map) : mat.map;
    this.emCanvas = mk(mat.emissiveMap.image);
    this.emTex = tx(this.emCanvas, mat.emissiveMap);
    // keep the turned screen to redraw from each frame
    const W = this.emCanvas.width, H = this.emCanvas.height;
    this.glass = { x: GLASS.x * W, y: GLASS.y * H, w: GLASS.w * W, h: GLASS.h * H };
    this.base = document.createElement('canvas');
    this.base.width = this.glass.w; this.base.height = this.glass.h;
    this.base.getContext('2d').drawImage(this.emCanvas, this.glass.x, this.glass.y, this.glass.w, this.glass.h, 0, 0, this.glass.w, this.glass.h);
  }

  update(dt) {
    if (!this.emCanvas) return;
    this.t += dt;
    this.acc += dt;
    if (this.acc < 1 / 15) return; // 15 fps light show
    this.acc = 0;
    const t = this.t, c = this.emCanvas.getContext('2d');
    const { x, y, w, h } = this.glass;
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    // the logo breathes
    const breathe = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 1.8));
    c.fillStyle = '#000'; c.fillRect(x, y, w, h);
    c.globalAlpha = breathe;
    c.drawImage(this.base, x, y);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'lighter';
    // a diagonal sheen sweeps across every 3.2 s
    const p = (t % 3.2) / 3.2;
    const sx = x - w * 0.6 + p * w * 2.2;
    const g = c.createLinearGradient(sx - w * 0.18, y, sx + w * 0.18, y + h);
    g.addColorStop(0, 'rgba(255,200,80,0)'); g.addColorStop(0.5, 'rgba(255,214,120,0.55)'); g.addColorStop(1, 'rgba(255,200,80,0)');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    // scanline drifting down + a loading bar along the bottom
    const sy = y + ((t * 0.35) % 1) * h;
    c.fillStyle = 'rgba(34,211,238,0.35)'; c.fillRect(x, sy, w, Math.max(2, h * 0.02));
    const bar = (t * 0.45) % 1;
    c.fillStyle = 'rgba(245,179,1,0.9)'; c.fillRect(x + w * 0.1, y + h * 0.9, w * 0.8 * bar, Math.max(2, h * 0.025));
    // corner status dots blinking in turn
    for (let i = 0; i < 3; i++) {
      c.fillStyle = Math.floor(t * 3) % 3 === i ? 'rgba(52,211,153,1)' : 'rgba(52,211,153,0.25)';
      c.beginPath(); c.arc(x + w * (0.08 + i * 0.05), y + h * 0.1, Math.max(2, h * 0.025), 0, Math.PI * 2); c.fill();
    }
    c.restore();
    this.emTex.needsUpdate = true;
  }

  dispose() { this.emTex?.dispose(); if (this.mapTex !== this.mats[0]?.map) this.mapTex?.dispose?.(); }
}

// ── finger grip ─────────────────────────────────────────────────────────────────────────────────────────────────
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _r = new THREE.Quaternion();

/** the right hand's bones, or null if the rig has no fingers */
export function findHand(root, side = 'Right') {
  const b = (n) => root.getObjectByName(`${side}${n}`);
  const hand = b('Hand');
  const fingers = ['Index', 'Middle', 'Ring'].map((f) => ['Proximal', 'Intermediate', 'Distal'].map((s) => b(`${f}${s}`)));
  const thumb = ['ThumbMetacarpal', 'ThumbProximal', 'ThumbDistal'].map(b);
  if (!hand || fingers.flat().some((x) => !x)) return null;
  return { hand, fingers, thumb: thumb.every(Boolean) ? thumb : null };
}

const wpos = (o, v) => o.getWorldPosition(v);

/** rotate a bone about a world-space axis, keeping its children attached */
function rotateBoneWorld(bone, axis, angle) {
  bone.parent.getWorldQuaternion(_pq);
  _a.copy(axis).applyQuaternion(_pq.invert()).normalize();
  _r.setFromAxisAngle(_a, angle);
  bone.quaternion.premultiply(_r);
  bone.updateMatrixWorld(true);
}

/**
 * Curl the fingers round a rod held across the palm. amount 0..1 (eased by the caller). Call after the animation
 * mixer has posed the skeleton this frame. Returns the grip frame - where the rod's middle is and which way it runs -
 * so the scroll can be put exactly inside the fingers.
 */
export function applyGrip(h, amount, out = { pos: new THREE.Vector3(), axis: new THREE.Vector3(), normal: new THREE.Vector3() }) {
  h.hand.updateMatrixWorld(true);
  const hand = wpos(h.hand, new THREE.Vector3());
  const midK = wpos(h.fingers[1][0], new THREE.Vector3());
  const f = midK.clone().sub(hand).normalize(); // along the fingers
  const across = wpos(h.fingers[0][0], _b).sub(wpos(h.fingers[2][0], _c)).normalize(); // index -> ring knuckles
  const palm = new THREE.Vector3().crossVectors(across, f).normalize();
  if (h.thumb) { // the palm is the side the thumb sits on
    const th = wpos(h.thumb[2], _d).sub(hand);
    if (th.dot(palm) < 0) palm.negate();
  }
  const axis = new THREE.Vector3().crossVectors(f, palm).normalize(); // turning +angle about it bends towards the palm
  if (amount > 0.001) {
    const curl = [1.15, 1.35, 0.95];
    for (const chain of h.fingers) chain.forEach((bone, i) => rotateBoneWorld(bone, axis, curl[i] * amount));
    if (h.thumb) { // the thumb closes over the rod from the other side
      const tp = wpos(h.thumb[1], new THREE.Vector3());
      const tAxis = new THREE.Vector3().crossVectors(wpos(h.thumb[2], _b).sub(tp), midK.clone().sub(tp)).normalize();
      if (tAxis.lengthSq() > 0.5) { rotateBoneWorld(h.thumb[1], tAxis, 0.45 * amount); rotateBoneWorld(h.thumb[2], tAxis, 0.55 * amount); }
    }
  }
  // the rod lies across the palm just under the middle finger's first joint
  const len = midK.distanceTo(hand);
  out.pos.copy(midK).addScaledVector(f, len * 0.18).addScaledVector(palm, len * 0.42);
  out.axis.copy(across);
  out.normal.copy(palm);
  return out;
}

// ── robot arm choreography ──────────────────────────────────────────────────────────────────────────────────────
/**
 * 2 Dec 2026 (user: "face the robot arm toward the table, and add more joint and movement animation"): the arm's own
 * Pick loop only waved its claw in the air. This drives every joint itself: it works out (by searching its own joint
 * angles) how to put the claw down on real spots of the table it stands on, then loops a pick-and-place routine -
 * swing, reach down, grip, lift, carry, set down, release, a wrist twirl on the way - with eased, overlapping joint
 * motion. Hinge axes and the claw's open/closed travel are read from the Pick clip, so nothing is hard-wired.
 * @param {THREE.Object3D} obj  the rigged arm (Base > Turret > UpperArm > Forearm > Wrist > Claw > FingerA/B)
 * @param {THREE.AnimationMixer} mixer
 * @param {THREE.AnimationClip} clip  its Pick clip
 * @param {THREE.Box3} table  the table it stands on (world)
 */
const _rq = new THREE.Quaternion();
// joint names per arm model: the first rigged arm (Meshy, 4 joints) and the 6-axis arm (2 Dec, robot-arm-6axis.glb)
const ARM_RIGS = [
  { Turret: 'Turret', UpperArm: 'UpperArm', Forearm: 'Forearm', Wrist: 'Wrist', roll: 'Claw', spin: null, fingers: ['FingerA', 'FingerB'], tip: null, home: null },
  { Turret: 'J1', UpperArm: 'J2', Forearm: 'J3', Wrist: 'J5', roll: 'J6', spin: 'J4', fingers: ['GripperJawL', 'GripperJawR'], tip: 'TCP', home: 'Pose_Home' },
];
const farthest = (q0, keys) => {
  let far = q0, best = -1;
  for (const k of keys) { const a = q0.angleTo(k); if (a > best) { best = a; far = k; } }
  const d = q0.clone().invert().multiply(far);
  const v = new THREE.Vector3(d.x, d.y, d.z);
  return best > 0.005 && v.lengthSq() > 1e-12 ? v.normalize() : null;
};
export function createArmRig(obj, mixer, clips, table, { scene = null, variant = 0 } = {}) {
  clips = [].concat(clips);
  const bone = (n) => (n ? obj.getObjectByName(n) : null);
  const map = ARM_RIGS.find((m) => bone(m.Turret) && bone(m.UpperArm));
  if (!map) return null;
  const names = ['Turret', 'UpperArm', 'Forearm', 'Wrist'];
  const tracksOf = (n, path) => clips.flatMap((c) => c.tracks.filter((t) => t.name === `${n}.${path}`).map((t) => ({ t, clip: c })));
  const homeClip = clips.find((c) => c.name === map.home);
  // a joint's hinge: the turn between its home (or first) key and the key furthest from it, across all clips
  const hinge = (n) => {
    const b = bone(n);
    const trs = tracksOf(n, 'quaternion');
    if (!b || !trs.length) return null;
    const homeTr = trs.find((x) => x.clip === homeClip)?.t ?? trs[0].t;
    const q0 = new THREE.Quaternion().fromArray(homeTr.values, 0);
    const keys = [];
    for (const { t } of trs) for (let i = 0; i < t.values.length; i += 4) keys.push(new THREE.Quaternion().fromArray(t.values, i));
    return { b, q0, keys, axis: farthest(q0, keys) };
  };
  const joints = {};
  for (const n of names) {
    const h = hinge(map[n]);
    if (!h) return null;
    const { b, q0, keys } = h;
    let far = q0, best = -1;
    for (const k of keys) { const a = q0.angleTo(k); if (a > best) { best = a; far = k; } }
    const d = q0.clone().invert().multiply(far);
    const axis = new THREE.Vector3(d.x, d.y, d.z);
    if (axis.lengthSq() < 1e-10) axis.set(0, 1, 0);
    joints[n] = { b, q0, axis: axis.normalize() };
  }
  const claw = bone(map.roll) ?? joints.Wrist.b;
  const spinJ = map.spin ? hinge(map.spin) : null;
  const rollJ = hinge(map.roll);
  const tipNode = bone(map.tip);
  const finger = (b) => {
    const trs = b ? tracksOf(b.name, 'position') : [];
    if (!trs.length) return null;
    const keys = [];
    for (const { t } of trs) for (let i = 0; i < t.values.length; i += 3) keys.push(new THREE.Vector3().fromArray(t.values, i));
    let lo = keys[0], hi = keys[0], far = -1;
    for (const k of keys) for (const m of keys) { const dd = k.distanceTo(m); if (dd > far) { far = dd; lo = k; hi = m; } }
    return { b, a: lo.clone(), c: hi.clone() };
  };
  const fingers = map.fingers.map((n) => finger(bone(n))).filter(Boolean);
  // which end of the travel is closed: where the two fingers are nearer each other
  let closedIsC = true;
  if (fingers.length === 2) closedIsC = fingers[0].c.distanceTo(fingers[1].c) < fingers[0].a.distanceTo(fingers[1].a);

  mixer.stopAllAction(); // this rig drives the joints itself from here on
  if (spinJ) spinJ.b.quaternion.copy(spinJ.q0); // the roll joints rest at home while solving
  if (rollJ) claw.quaternion.copy(rollJ.q0);

  const pose = (a) => {
    for (const n of names) {
      const j = joints[n];
      j.b.quaternion.copy(j.q0).multiply(_rq.setFromAxisAngle(j.axis, a[n] ?? 0));
    }
  };
  const tip = new THREE.Vector3(), clawP = new THREE.Vector3(), tmp = new THREE.Vector3();
  const measure = () => {
    obj.updateMatrixWorld(true);
    claw.getWorldPosition(clawP);
    if (tipNode) tipNode.getWorldPosition(tip);
    else if (fingers.length) {
      tip.set(0, 0, 0);
      for (const f of fingers) tip.add(f.b.getWorldPosition(tmp));
      tip.divideScalar(fingers.length);
    } else tip.copy(clawP);
    return tip;
  };
  const base = (bone('Base') ?? obj).getWorldPosition(new THREE.Vector3());

  // search the joint angles that put the claw tip on `target`, pointing down
  const solve = (target) => {
    const a = { Turret: 0, UpperArm: 0, Forearm: 0, Wrist: 0 };
    const wantYaw = Math.atan2(target.x - base.x, target.z - base.z);
    const yawErr = () => { const p = measure(); const y = Math.atan2(p.x - base.x, p.z - base.z); return Math.abs(Math.atan2(Math.sin(y - wantYaw), Math.cos(y - wantYaw))); };
    const scan = (key, lo, hi, steps, cost) => {
      let bestV = a[key], bestC = Infinity;
      for (let i = 0; i <= steps; i++) {
        a[key] = lo + ((hi - lo) * i) / steps;
        pose(a);
        const c = cost();
        if (c < bestC) { bestC = c; bestV = a[key]; }
      }
      a[key] = bestV;
      pose(a);
      return bestC;
    };
    const dist = () => measure().distanceTo(target);
    const down = () => { measure(); const d = tmp.copy(tip).sub(clawP).normalize(); return d.y + 1 + dist() * 40; };
    scan('Turret', -Math.PI, Math.PI, 72, yawErr);
    for (let pass = 0; pass < 4; pass++) {
      const span = pass === 0 ? 1.6 : 0.6 / pass;
      for (let it = 0; it < 2; it++) {
        scan('UpperArm', a.UpperArm - span, a.UpperArm + span, 24, dist);
        scan('Forearm', a.Forearm - span * 1.3, a.Forearm + span * 1.3, 24, dist);
      }
      scan('Wrist', a.Wrist - span, a.Wrist + span, 24, down);
      scan('Turret', a.Turret - 0.3, a.Turret + 0.3, 12, yawErr);
    }
    return { ...a, err: dist() };
  };

  // spots on the table top: towards the table's middle and to either side, within reach
  pose({});
  const restTip = measure().clone();
  const reach = Math.max(0.02, restTip.distanceTo(base));
  const mid = table.getCenter(new THREE.Vector3());
  const toMid = Math.atan2(mid.x - base.x, mid.z - base.z);
  const topY = table.max.y;

  // When a scene is supplied, mount a live 6-piece sci-fi assembly station (Quantum Core / Hover-Drone) with welding sparks!
  const station = scene ? createArmAssemblyStation(scene, { base, table, reach, variant }) : null;
  const clawQ0 = claw.quaternion.clone();
  const rollAxis = rollJ?.axis ?? (fingers.length === 2 ? fingers[0].b.position.clone().add(fingers[1].b.position).normalize() : new THREE.Vector3(0, 1, 0));
  if (!(rollAxis.lengthSq() > 0.5)) rollAxis.set(0, 1, 0);
  const ease = (x) => x * x * (3 - 2 * x);

  if (station) {
    station.root.updateMatrixWorld(true);
    const liftH = reach * 0.32;
    let homePose = null;
    let partPoses = [];
    let from = null;
    let cur = null;

    const recomputeTargets = () => {
      obj.updateMatrixWorld(true);
      (obj.getObjectByName('Base') ?? obj).getWorldPosition(base);
      station.pedestal.updateMatrixWorld(true);
      station.tray.updateMatrixWorld(true);
      const dirToPed = Math.atan2(station.pedestal.position.x - base.x, station.pedestal.position.z - base.z);
      const pedY = station.pedestal.position.y;
      homePose = solve(new THREE.Vector3(base.x + Math.sin(dirToPed) * reach * 0.35, pedY + reach * 0.78, base.z + Math.cos(dirToPed) * reach * 0.35));
      partPoses = [];
      for (let idx = 0; idx < station.partCount; idx++) {
        const tp = station.getTrayPickPos(idx);
        const bp = station.getBuildTargetPos(idx);
        partPoses.push({
          trayUp: solve(new THREE.Vector3(tp.x, tp.y + liftH, tp.z)),
          trayDown: solve(tp),
          buildUp: solve(new THREE.Vector3(bp.x, bp.y + liftH, bp.z)),
          buildDown: solve(bp),
        });
      }
      if (from && cur) {
        Object.assign(from, cur);
        pose(cur);
      }
    };
    recomputeTargets();

    // Pre-assemble 2 or 3 starter parts so the workbench is visually interesting the moment the room opens
    const startBuilt = variant % 2 === 0 ? 2 : 3;
    for (let k = 0; k < startBuilt; k++) station.placePart(k);

    let partIdx = startBuilt;
    // Build step phases per part: trayUp -> trayDown -> grab -> liftTray -> buildUp -> buildDown -> weld -> liftBuild -> (showcase if done)
    let phase = 'trayUp';
    let t = 0;
    let carrying = false;
    let spinT = 0;
    from = { ...homePose, grip: 0, roll: 0 };
    cur = { ...from };
    pose(cur);

    const stepTarget = () => {
      if (phase === 'showcase') return { to: homePose, dur: 4.8, grip: 0, roll: 0 };
      const pp = partPoses[partIdx % partPoses.length];
      switch (phase) {
        case 'trayUp':    return { to: pp.trayUp, dur: 0.75, grip: 0, roll: 0 };
        case 'trayDown':  return { to: pp.trayDown, dur: 0.52, grip: 0, roll: 0 };
        case 'grab':      return { to: pp.trayDown, dur: 0.28, grip: 1, roll: 0 };
        case 'liftTray':  return { to: pp.trayUp, dur: 0.48, grip: 1, roll: 0.8 };
        case 'buildUp':   return { to: pp.buildUp, dur: 0.85, grip: 1, roll: 1.5 };
        case 'buildDown': return { to: pp.buildDown, dur: 0.55, grip: 1, roll: 0 };
        case 'weld':      return { to: pp.buildDown, dur: 0.32, grip: 0, roll: 0 };
        case 'liftBuild': return { to: pp.buildUp, dur: 0.45, grip: 0, roll: 0 };
        default:          return { to: homePose, dur: 0.6, grip: 0, roll: 0 };
      }
    };

    return {
      poses: { home: homePose },
      reach,
      station,
      recomputeTargets,
      update(dt) {
        station.update(dt);
        const { to, dur, grip, roll } = stepTarget();
        t += dt;
        const k = Math.min(1, t / dur);
        const lead = ease(Math.min(1, k * 1.15)), mid2 = ease(k), lag = ease(Math.max(0, (k - 0.12) / 0.88));
        cur.Turret = from.Turret + (to.Turret - from.Turret) * lead;
        cur.UpperArm = from.UpperArm + (to.UpperArm - from.UpperArm) * mid2;
        cur.Forearm = from.Forearm + (to.Forearm - from.Forearm) * lag;
        cur.Wrist = from.Wrist + (to.Wrist - from.Wrist) * lag;
        cur.grip = from.grip + (grip - from.grip) * ease(k);
        cur.roll = from.roll + (roll - from.roll) * mid2;
        pose(cur);
        claw.quaternion.copy(clawQ0).multiply(_rq.setFromAxisAngle(rollAxis, cur.roll));
        if (spinJ?.axis) {
          spinT += dt;
          spinJ.b.quaternion.copy(spinJ.q0).multiply(_rq.setFromAxisAngle(spinJ.axis, Math.sin(spinT * 0.9) * 0.25 * (1 - cur.grip * 0.6)));
        }
        for (const f of fingers) {
          const open = closedIsC ? f.a : f.c, shut = closedIsC ? f.c : f.a;
          f.b.position.lerpVectors(open, shut, cur.grip);
        }
        if (carrying) {
          station.followClaw(measure(), cur.roll);
        }
        if (k >= 1) {
          Object.assign(from, to, { grip, roll });
          t = 0;
          if (phase === 'trayUp') phase = 'trayDown';
          else if (phase === 'trayDown') phase = 'grab';
          else if (phase === 'grab') {
            carrying = true;
            station.grabPart(partIdx, measure());
            phase = 'liftTray';
          } else if (phase === 'liftTray') phase = 'buildUp';
          else if (phase === 'buildUp') phase = 'buildDown';
          else if (phase === 'buildDown') {
            carrying = false;
            station.placePart(partIdx);
            phase = 'weld';
          } else if (phase === 'weld') phase = 'liftBuild';
          else if (phase === 'liftBuild') {
            partIdx++;
            if (partIdx >= station.partCount) phase = 'showcase';
            else phase = 'trayUp';
          } else if (phase === 'showcase') {
            station.resetBuild();
            partIdx = 0;
            phase = 'trayUp';
          }
        }
      },
    };
  }

  const spot = (da, r, up = 0) => new THREE.Vector3(base.x + Math.sin(toMid + da) * reach * r, topY + reach * 0.05 + up, base.z + Math.cos(toMid + da) * reach * r);
  const P = {
    home: solve(new THREE.Vector3(base.x + Math.sin(toMid) * reach * 0.35, topY + reach * 0.75, base.z + Math.cos(toMid) * reach * 0.35)),
    aUp: solve(spot(-0.6, 0.85, reach * 0.3)), aDown: solve(spot(-0.6, 0.85)),
    bUp: solve(spot(0.05, 1.0, reach * 0.3)), bDown: solve(spot(0.05, 1.0)),
    cUp: solve(spot(0.7, 0.85, reach * 0.3)), cDown: solve(spot(0.7, 0.85)),
  };
  // the routine: [pose, seconds to reach it, grip 0 open .. 1 closed, claw twirl (radians)]
  const seq = [
    ['home', 0.9, 0, 0], ['aUp', 1.0, 0, 0], ['aDown', 0.7, 0, 0], ['aDown', 0.35, 1, 0], ['aUp', 0.6, 1, 0],
    ['bUp', 1.1, 1, 1.6], ['bDown', 0.7, 1, 1.6], ['bDown', 0.35, 0, 1.6], ['bUp', 0.6, 0, 0.8],
    ['home', 0.9, 0, 0], ['cUp', 1.0, 0, 0], ['cDown', 0.7, 0, 0], ['cDown', 0.35, 1, 0], ['cUp', 0.6, 1, -1.2],
    ['aUp', 1.3, 1, -1.2], ['aDown', 0.7, 1, 0], ['aDown', 0.35, 0, 0], ['aUp', 0.6, 0, 0],
  ];
  let i = Math.floor(Math.random() * seq.length), t = 0;
  const from = { ...P[seq[i][0]], grip: 0, roll: 0 };
  const cur = { ...from };
  let spinT = 0;
  return {
    poses: P,
    reach,
    update(dt) {
      const [name, dur, grip, roll] = seq[i];
      const to = P[name];
      t += dt;
      const k = Math.min(1, t / dur);
      // the turret leads, the elbow and wrist follow a beat behind: overlapping motion
      const lead = ease(Math.min(1, k * 1.15)), mid2 = ease(k), lag = ease(Math.max(0, (k - 0.12) / 0.88));
      cur.Turret = from.Turret + (to.Turret - from.Turret) * lead;
      cur.UpperArm = from.UpperArm + (to.UpperArm - from.UpperArm) * mid2;
      cur.Forearm = from.Forearm + (to.Forearm - from.Forearm) * lag;
      cur.Wrist = from.Wrist + (to.Wrist - from.Wrist) * lag;
      cur.grip = from.grip + (grip - from.grip) * ease(k);
      cur.roll = from.roll + (roll - from.roll) * mid2;
      pose(cur);
      claw.quaternion.copy(clawQ0).multiply(_rq.setFromAxisAngle(rollAxis, cur.roll));
      if (spinJ?.axis) { // the forearm roll (J4) sways slowly, steadier while it holds something
        spinT += dt;
        spinJ.b.quaternion.copy(spinJ.q0).multiply(_rq.setFromAxisAngle(spinJ.axis, Math.sin(spinT * 0.9) * 0.35 * (1 - cur.grip * 0.5)));
      }
      for (const f of fingers) {
        const open = closedIsC ? f.a : f.c, shut = closedIsC ? f.c : f.a;
        f.b.position.lerpVectors(open, shut, cur.grip);
      }
      if (k >= 1) {
        Object.assign(from, to, { grip, roll });
        t = 0;
        i = (i + 1) % seq.length;
      }
    },
  };
}
