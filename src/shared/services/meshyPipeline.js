import * as THREE from 'three';
import JSZip from 'jszip';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';

/**
 * The Meshy premium pipeline for main-site tools (the Asset Arranger), as in the AI Game-Ready Optimiser's
 * autoRigClient.ts. Same Worker endpoints (worker/api/autorig.js), same rules: the owner's admin key runs free, a
 * licence's included runs come next, then a paid run already in this browser, else £2 through Stripe in a new tab.
 *
 *   fetchPipelineInfo(), runMeshyPipeline(scene, opts), payForRun(), buildMixamoPack(scene, name)
 */

const LICENCE_STORAGE_KEY = 'assetbench_license_v1'; // src/services/LicenseService.js
const PASS_STORAGE_KEY = 'assetbench_pipeline_pass_v1'; // shared with the optimiser

export class PipelineError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

const MESSAGES = {
  payment_needed: 'The premium pipeline is paid per run.',
  not_paid: 'The payment has not gone through yet.',
  pass_used: 'That paid run has already been used.',
  included_used: "You've used this month's included runs. More are £2 each.",
  busy: 'The premium pipeline is not taking runs right now. Try again later, or use the free Mixamo route.',
  stripe: 'The payment page could not be opened. Try again in a moment.',
  too_big: 'This model is too big to send. Optimise it first, then try again.',
  not_glb: 'The model could not be sent.',
  not_configured: 'The premium pipeline is not switched on for this site yet.',
  not_found: 'That job has expired.',
};

export function getStoredLicenceKey() {
  try {
    const data = JSON.parse(window.localStorage.getItem(LICENCE_STORAGE_KEY) || 'null');
    return typeof data?.key === 'string' && data.key.trim() ? data.key.trim() : null;
  } catch {
    return null;
  }
}

export function getSavedPass() {
  try {
    const v = window.localStorage.getItem(PASS_STORAGE_KEY);
    return v && /^pp_[0-9a-f]{32}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function savePass(pass) {
  try {
    if (pass) window.localStorage.setItem(PASS_STORAGE_KEY, pass);
    else window.localStorage.removeItem(PASS_STORAGE_KEY);
  } catch {
    /* storage off: the pass lives as long as the page */
  }
}

async function errorFrom(r) {
  const j = await r.json().catch(() => ({}));
  const code = String(j.error || `http_${r.status}`);
  return new PipelineError(code, MESSAGES[code] || j.message || `Meshy pipeline failed (${r.status})`);
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new PipelineError('cancelled', 'Cancelled'));
    });
  });

/** { configured, price, owner, included?, maxAnims, slots, costs, labels, balance? } or null when unreachable. */
export async function fetchPipelineInfo(signal) {
  const key = getStoredLicenceKey();
  try {
    const r = await fetch('/api/ai/autorig', { signal, headers: { Accept: 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) } });
    if (!r.ok) return null;
    const j = await r.json();
    return j && typeof j.configured === 'boolean' && j.costs ? j : null;
  } catch {
    return null;
  }
}

export async function passStatus(pass, signal) {
  const r = await fetch(`/api/ai/autorig/pass/${pass}`, { signal });
  if (r.status === 404) return 'missing';
  if (!r.ok) throw await errorFrom(r);
  return (await r.json()).status;
}

/** True when the last run with this paid pass failed, so its £2 can be refunded instead of used again. */
export async function canRefund(pass) {
  const r = await fetch(`/api/ai/autorig/pass/${pass}`).catch(() => null);
  return Boolean(r?.ok && (await r.json()).refundable);
}
export async function refundRun(pass) {
  const r = await fetch(`/api/ai/autorig/pass/${pass}/refund`, { method: 'POST' });
  if (!r.ok) throw await errorFrom(r);
  savePass(null);
}

/** How this visitor would run now: 'owner' | 'included' | 'paid' | 'pay'. */
export function runMode(info, savedPassPaid) {
  if (info?.owner && getStoredLicenceKey()) return 'owner';
  if (getStoredLicenceKey() && (info?.included?.left ?? 0) > 0) return 'included';
  if (savedPassPaid) return 'paid';
  return 'pay';
}

/**
 * Gets a token to run with: the owner's or licence key, a saved paid pass, or a new £2 payment. Call it straight
 * from the click: it opens the Stripe tab before anything else so the browser doesn't block it.
 */
export async function tokenForRun(info, { savedPassPaid, signal, onCheckout, consent = false } = {}) {
  const mode = runMode(info, savedPassPaid);
  if (mode === 'owner' || mode === 'included') return getStoredLicenceKey();
  if (mode === 'paid') return getSavedPass();
  const tab = window.open('', '_blank');
  let opened = false;
  try {
    const r = await fetch('/api/ai/autorig/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent }) });
    if (!r.ok) throw await errorFrom(r);
    const { pass, url } = await r.json();
    if (tab && !tab.closed) {
      tab.location.href = url;
      opened = true;
    }
    onCheckout?.(url);
    for (let i = 0; i < 600; i++) {
      const st = await passStatus(pass, signal).catch((e) => {
        if (e instanceof PipelineError) throw e;
        return 'pending';
      });
      if (st === 'paid') {
        savePass(pass);
        return pass;
      }
      if (st === 'used') throw new PipelineError('pass_used', MESSAGES.pass_used);
      if (st === 'missing') throw new PipelineError('not_found', 'That payment could not be found.');
      await sleep(3000, signal);
    }
    throw new PipelineError('timeout', 'No payment came through in 30 minutes.');
  } catch (e) {
    if (tab && !opened && !tab.closed) tab.close();
    throw e;
  }
}

function exportGlb(object) {
  return new Promise((resolve, reject) => new GLTFExporter().parse(object, (b) => resolve(b), reject, { binary: true }));
}

/** A copy with every skinned mesh baked into a plain mesh in its current shape, and no bones: Meshy rigs from scratch. */
export function staticCopy(scene) {
  const out = new THREE.Group();
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position || o.visible === false) return;
    const geo = o.geometry.clone();
    const pos = geo.attributes.position;
    const baked = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      baked[i * 3] = v.x;
      baked[i * 3 + 1] = v.y;
      baked[i * 3 + 2] = v.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(baked, 3));
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    geo.morphAttributes = {};
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, o.material);
    mesh.name = o.name;
    out.add(mesh);
  });
  return out;
}

/** Front, side and back pictures on white, for Meshy to remake the model from in a T-pose. Front is +Z. */
export function renderViews(scene, size = 1024) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const stage = new THREE.Scene();
  stage.background = new THREE.Color('#ffffff');
  stage.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  stage.add(key);
  const holder = new THREE.Group();
  holder.add(staticCopy(scene));
  stage.add(holder);
  stage.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const centre = box.getCenter(new THREE.Vector3());
  const dims = box.getSize(new THREE.Vector3());
  const half = (Math.max(dims.x, dims.y, dims.z) / 2) * 1.12;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, half * 20);
  const out = [];
  for (const dir of [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)]) {
    cam.position.copy(centre).addScaledVector(dir, half * 6);
    cam.lookAt(centre);
    cam.updateProjectionMatrix();
    key.position.copy(cam.position).add(new THREE.Vector3(0, half * 2, 0));
    renderer.render(stage, cam);
    out.push(renderer.domElement.toDataURL('image/png'));
  }
  renderer.dispose();
  renderer.forceContextLoss?.();
  return out;
}

/**
 * Runs the Meshy steps through the Worker; returns the rigged GLB and each animation GLB.
 * opts: { token, heightM, triangles, remake, remesh, anims: ['idle', …], signal, onProgress(steps) }
 */
export async function runMeshyPipeline(scene, opts) {
  const { token, signal, onProgress } = opts;
  const auth = { Authorization: `Bearer ${token}` };
  const qs = new URLSearchParams({
    height: (opts.heightM || 1.8).toFixed(2),
    tris: String(Math.round(opts.triangles || 0)),
    remesh: String(opts.remesh || 0),
    anims: (opts.anims || []).join(','),
  });
  const body = opts.remake
    ? new Blob([JSON.stringify({ images: renderViews(scene) })], { type: 'application/json' })
    : new Blob([await exportGlb(staticCopy(scene))], { type: 'model/gltf-binary' });
  const start = await fetch(`/api/ai/autorig?${qs}`, { method: 'POST', headers: auth, body, signal });
  if (!start.ok) throw await errorFrom(start);
  const started = await start.json();
  if (token.startsWith('pp_')) savePass(null); // the pass is used now (given back by the Worker if the rig fails)
  let steps = started.steps || [];
  onProgress?.(steps);
  let files = [];
  for (let i = 0; i < 400; i++) {
    await sleep(i === 0 ? 2500 : 6000, signal);
    const r = await fetch(`/api/ai/autorig/${started.id}`, { headers: auth, signal });
    if (!r.ok) throw await errorFrom(r);
    const s = await r.json();
    steps = s.steps || steps;
    onProgress?.(steps);
    if (s.status === 'failed') {
      if (s.passReturned && token.startsWith('pp_')) savePass(token);
      throw new PipelineError('failed', `Meshy couldn't finish: ${s.error || 'unknown reason'}.${s.passReturned ? " Your run hasn't been used: try again." : ''}`, { steps });
    }
    if (s.status === 'done') {
      files = s.files || [];
      break;
    }
  }
  if (!files.length) throw new PipelineError('timeout', 'Meshy is taking longer than 40 minutes. Try again later.');
  const get = async (name) => {
    const r = await fetch(`/api/ai/autorig/${started.id}/file/${name}`, { headers: auth, signal });
    if (!r.ok) throw await errorFrom(r);
    return r.arrayBuffer();
  };
  const rigged = await get('rigged');
  const animations = [];
  for (const f of files) {
    if (f.name === 'rigged') continue;
    try {
      animations.push({ ...f, bytes: await get(f.name) });
    } catch {
      /* skip an animation that won't download */
    }
  }
  return { rigged, animations, steps };
}

// ---- free route: Mixamo pack (OBJ + MTL + base-colour textures) ----

function textureToPng(tex) {
  const img = tex?.image;
  const w = Number(img?.width) || 0;
  const h = Number(img?.height) || 0;
  if (!img || !w || !h) return Promise.resolve(null);
  const scale = Math.min(2048, Math.max(w, h)) / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  try {
    if (tex.flipY === false) {
      ctx.translate(0, canvas.height);
      ctx.scale(1, -1);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  } catch {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export async function buildMixamoPack(scene, baseName) {
  const copy = staticCopy(scene);
  const mats = new Map();
  const entries = [];
  copy.traverse((o) => {
    if (!o.isMesh) return;
    const source = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!source) return;
    let name = mats.get(source);
    if (!name) {
      name = `mat${mats.size + 1}`;
      mats.set(source, name);
      entries.push({ name, color: source.color ? source.color.clone() : new THREE.Color(0.8, 0.8, 0.8), map: source.map || null });
    }
    const named = source.clone();
    named.name = name;
    o.material = named;
  });
  const zip = new JSZip();
  const lines = [];
  for (const e of entries) {
    lines.push(`newmtl ${e.name}`, `Kd ${e.color.r.toFixed(4)} ${e.color.g.toFixed(4)} ${e.color.b.toFixed(4)}`, 'Ka 0 0 0', 'Ks 0 0 0', 'd 1', 'illum 1');
    const blob = e.map ? await textureToPng(e.map) : null;
    if (blob) {
      zip.file(`${e.name}_basecolor.png`, blob);
      lines.push(`map_Kd ${e.name}_basecolor.png`);
    }
    lines.push('');
  }
  zip.file(`${baseName}.obj`, `mtllib ${baseName}.mtl\n${new OBJExporter().parse(copy)}`);
  zip.file(`${baseName}.mtl`, lines.join('\n'));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
