import * as THREE from 'three';
import JSZip from 'jszip';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { exportSceneToGLB } from '../glb/loaderAndAnalyser';

/**
 * Auto-rig for unrigged characters, API first (user, 23 Dec 2026: "yes private host, use APIs first, if there").
 *
 *  - Premium route, £2 a run: the site's Worker (/api/ai/autorig, worker/api/autorig.js) runs a Meshy pipeline:
 *    remake in a T-pose (optional), remesh (optional), rig, animations (optional). The visitor pays in a Stripe tab;
 *    the page waits for the pass that payment unlocks and runs with it. The Meshy key is a Worker secret.
 *  - Free route: a Mixamo pack (OBJ + MTL + textures in a zip) to upload at mixamo.com, then the rigged FBX comes
 *    back in through the optimiser's normal drop zone.
 */

export type PipelineStepKey = 'remake' | 'remesh' | 'rig' | 'anim';

export interface AutoRigInfo {
  configured: boolean;
  /** pence for one run */
  price: number;
  maxAnims: number;
  /** the owner's admin key: runs free and sees Meshy's costs and balance */
  owner: boolean;
  /** Meshy credits per step (visitors pay the same in Pro AI credits) */
  costs: Record<PipelineStepKey, number>;
  labels: Record<PipelineStepKey, string>;
  /** animation slots on offer: key -> label */
  slots: Record<string, string>;
  triLimit: number;
  maxBytes: number;
  /** what's left on the Meshy account: only for the owner's admin key */
  balance?: number | null;
  /** runs included with the visitor's licence this month */
  included?: { plan: string; perMonth: number; left: number };
}

export interface PipelineOptions {
  remake: boolean;
  /** quads to remesh to, or 0 to leave the topology (forced to 50,000 over the rig limit) */
  remesh: number;
  anims: string[];
}

export interface PipelineStep {
  id: string;
  label: string;
  status: 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
  progress: number;
  cost: number;
  note?: string;
}

export interface AutoRigFile {
  name: string;
  label: string;
}

export interface AutoRigProgress {
  phase: 'starting' | 'working' | 'downloading' | 'done';
  steps: PipelineStep[];
}

export class AutoRigError extends Error {
  code: string;
  steps?: PipelineStep[];
  constructor(code: string, message: string, steps?: PipelineStep[]) {
    super(message);
    this.code = code;
    this.steps = steps;
  }
}

const LICENCE_STORAGE_KEY = 'assetbench_license_v1'; // src/services/LicenseService.js on the main site

/** The visitor's Asset Bench licence key, if they have one in this browser (the frame shares the site's origin). */
export function getStoredLicenceKey(): string | null {
  try {
    const raw = window.localStorage.getItem(LICENCE_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { key?: string };
    return typeof data?.key === 'string' && data.key.trim() ? data.key.trim() : null;
  } catch {
    return null;
  }
}

export async function fetchAutoRigInfo(licenceKey: string | null, signal?: AbortSignal): Promise<AutoRigInfo | null> {
  try {
    const r = await fetch('/api/ai/autorig', {
      signal,
      headers: { Accept: 'application/json', ...(licenceKey ? { Authorization: `Bearer ${licenceKey}` } : {}) },
    });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || typeof j.configured !== 'boolean' || !j.costs) return null;
    return j as AutoRigInfo;
  } catch {
    return null;
  }
}

/** What the chosen steps cost, in Meshy credits. */
export function pipelineCost(info: AutoRigInfo, opts: PipelineOptions, triangles: number): { steps: { label: string; cost: number }[]; total: number } {
  const steps: { label: string; cost: number }[] = [];
  if (opts.remake) steps.push({ label: info.labels.remake, cost: info.costs.remake });
  if (opts.remesh || (!opts.remake && triangles > info.triLimit)) steps.push({ label: info.labels.remesh, cost: info.costs.remesh });
  steps.push({ label: info.labels.rig, cost: info.costs.rig });
  for (const a of opts.anims) steps.push({ label: info.slots[a] ?? a, cost: info.costs.anim });
  return { steps, total: steps.reduce((n, s) => n + s.cost, 0) };
}

const MESSAGES: Record<string, string> = {
  payment_needed: 'The premium pipeline is paid per run.',
  not_paid: 'The payment has not gone through yet.',
  pass_used: 'That paid run has already been used.',
  included_used: "You've used this month's included runs. More are £2 each.",
  busy: 'The premium pipeline is not taking runs right now. Try again later, or use the free Mixamo route.',
  stripe: 'The payment page could not be opened. Try again in a moment.',
  too_big: 'This model is too big to send. Optimise it first, then try again.',
  not_glb: 'The model could not be sent.',
  not_configured: 'The Meshy pipeline is not switched on for this site yet.',
  not_found: 'That job has expired.',
};

async function errorFrom(r: Response): Promise<AutoRigError> {
  const j = (await r.json().catch(() => ({}))) as { error?: string; message?: string; cost?: number; remaining?: number };
  const code = String(j.error || `http_${r.status}`);
  const msg = MESSAGES[code] || j.message || `Meshy pipeline failed (${r.status})`;
  return new AutoRigError(code, msg);
}

// ───────────────────────────── paying for a run ─────────────────────────────

const PASS_STORAGE_KEY = 'assetbench_pipeline_pass_v1';

/** A paid run not used yet (kept in this browser, so a reload after paying doesn't lose it). */
export function getSavedPass(): string | null {
  try {
    const v = window.localStorage.getItem(PASS_STORAGE_KEY);
    return v && /^pp_[0-9a-f]{32}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}
export function savePass(pass: string | null): void {
  try {
    if (pass) window.localStorage.setItem(PASS_STORAGE_KEY, pass);
    else window.localStorage.removeItem(PASS_STORAGE_KEY);
  } catch {
    /* storage off: the pass lives as long as the page */
  }
}

/** Starts a £2 Stripe Checkout; returns the pass it pays for and the Checkout link. `consent`: the buyer ticked the box. */
export async function startCheckout(consent: boolean): Promise<{ pass: string; url: string }> {
  const r = await fetch('/api/ai/autorig/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent }) });
  if (!r.ok) throw await errorFrom(r);
  const j = (await r.json()) as { pass: string; url: string };
  return { pass: j.pass, url: j.url };
}

export async function passStatus(pass: string, signal?: AbortSignal): Promise<'pending' | 'paid' | 'used' | 'refunded' | 'missing'> {
  const r = await fetch(`/api/ai/autorig/pass/${pass}`, { signal });
  if (r.status === 404) return 'missing';
  if (!r.ok) throw await errorFrom(r);
  const j = (await r.json()) as { status: 'pending' | 'paid' | 'used' | 'refunded'; job?: string };
  if (j.status === 'used' && j.job && getSavedPass() === pass) saveJob({ id: j.job, by: 'pass' });
  return j.status;
}

/** True when the last run with this pass failed, so its £2 can be refunded instead of used again. */
export async function canRefund(pass: string): Promise<boolean> {
  const r = await fetch(`/api/ai/autorig/pass/${pass}`).catch(() => null);
  return Boolean(r?.ok && ((await r.json()) as { refundable?: boolean }).refundable);
}
export async function refundRun(pass: string): Promise<void> {
  const r = await fetch(`/api/ai/autorig/pass/${pass}/refund`, { method: 'POST' });
  if (!r.ok) throw await errorFrom(r);
  savePass(null);
}

// ───────────────────────────── picking a run up again ─────────────────────────────

const JOB_STORAGE_KEY = 'assetbench_pipeline_job_v1';
const JOB_DAYS = 3; // how long the server keeps a job

/** A run whose result hasn't been loaded yet, so a reload or a lost connection doesn't lose it. */
export interface SavedJob {
  id: string;
  /** what it was started with: the paid pass, or the licence / owner key kept by the main site */
  by: 'pass' | 'key';
  at?: number;
}
export function getSavedJob(): SavedJob | null {
  try {
    const j = JSON.parse(window.localStorage.getItem(JOB_STORAGE_KEY) || 'null') as SavedJob | null;
    return j && /^[0-9a-f-]{36}$/.test(j.id) && Date.now() - (j.at ?? 0) < JOB_DAYS * 86400000 ? j : null;
  } catch {
    return null;
  }
}
export function saveJob(job: SavedJob | null): void {
  try {
    if (!job) window.localStorage.removeItem(JOB_STORAGE_KEY);
    else if (getSavedJob()?.id !== job.id) window.localStorage.setItem(JOB_STORAGE_KEY, JSON.stringify({ ...job, at: Date.now() }));
  } catch {
    /* storage off */
  }
}

/** Waits (every 3 s, up to 30 minutes) for the pass to be paid. */
export async function waitForPayment(pass: string, signal?: AbortSignal): Promise<void> {
  for (let i = 0; i < 600; i++) {
    const s = await passStatus(pass, signal).catch((e) => {
      if (e instanceof AutoRigError && !/^http_(5|429)/.test(e.code)) throw e;
      return 'pending' as const; // a dropped connection or a busy server: ask again
    });
    if (s === 'paid') return;
    if (s === 'used') throw new AutoRigError('pass_used', MESSAGES.pass_used);
    if (s === 'missing') throw new AutoRigError('not_found', 'That payment could not be found.');
    await sleep(3000, signal);
  }
  throw new AutoRigError('timeout', 'No payment came through in 30 minutes.');
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = window.setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      window.clearTimeout(t);
      reject(new AutoRigError('cancelled', 'Cancelled'));
    });
  });

/**
 * Pictures of the model from the front, side and back on white, for Meshy to remake it from (in a T-pose).
 * Front is +Z, the glTF convention.
 */
export function renderViews(scene: THREE.Object3D, size = 1024): string[] {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const stage = new THREE.Scene();
  stage.background = new THREE.Color('#ffffff');
  stage.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  stage.add(key);
  const copy = scene.clone(true);
  stage.add(copy);
  stage.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(copy, true);
  const centre = box.getCenter(new THREE.Vector3());
  const dims = box.getSize(new THREE.Vector3());
  const half = (Math.max(dims.x, dims.y, dims.z) / 2) * 1.12;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, half * 20);
  const out: string[] = [];
  for (const dir of [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)]) {
    cam.position.copy(centre).addScaledVector(dir, half * 6);
    cam.lookAt(centre);
    cam.updateProjectionMatrix();
    key.position.copy(cam.position).add(new THREE.Vector3(0, half * 2, 0));
    renderer.render(stage, cam);
    out.push(renderer.domElement.toDataURL('image/png'));
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

/** A copy with every skinned mesh baked into a plain mesh in its current shape, and no bones: Meshy rigs from scratch. */
export function staticCopy(scene: THREE.Object3D): THREE.Group {
  const out = new THREE.Group();
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh || !m.geometry?.attributes?.position || m.visible === false) return;
    const geo = m.geometry.clone();
    const pos = geo.attributes.position;
    const baked = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
      v.applyMatrix4(m.matrixWorld);
      baked[i * 3] = v.x;
      baked[i * 3 + 1] = v.y;
      baked[i * 3 + 2] = v.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(baked, 3));
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    geo.morphAttributes = {};
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, m.material);
    mesh.name = m.name;
    out.add(mesh);
  });
  return out;
}

/** What gets sent: 3 pictures for a remake, else the model. Made before any payment, so a model that's too big is never paid for. */
export async function pipelinePayload(scene: THREE.Object3D, remake: boolean, maxBytes: number): Promise<Blob> {
  const body = remake
    ? new Blob([JSON.stringify({ images: renderViews(scene) })], { type: 'application/json' })
    : new Blob([(await exportSceneToGLB(staticCopy(scene), [])) as BlobPart], { type: 'model/gltf-binary' });
  if (body.size > maxBytes) {
    const mb = (n: number) => (n / 1048576).toFixed(0);
    throw new AutoRigError('too_big', `This model is ${mb(body.size)} MB; the most that can be sent is ${mb(maxBytes)} MB. Optimise it first, then try again. Nothing was charged.`);
  }
  return body;
}

export interface PipelineResult {
  rigged: ArrayBuffer;
  animations: { name: string; label: string; bytes: ArrayBuffer }[];
  steps: PipelineStep[];
  spent: number | null;
}

/** Starts the chosen Meshy steps through the Worker and waits for the results. */
export async function runMeshyPipeline(
  body: Blob,
  opts: PipelineOptions & {
    /** a paid pass, or the owner's admin key */
    token: string;
    heightM: number;
    triangles: number;
    signal?: AbortSignal;
    onProgress?: (p: AutoRigProgress) => void;
  },
): Promise<PipelineResult> {
  const { token, signal, onProgress } = opts;
  const auth = { Authorization: `Bearer ${token}` };
  onProgress?.({ phase: 'starting', steps: [] });
  const qs = new URLSearchParams({
    height: opts.heightM.toFixed(2),
    tris: String(Math.round(opts.triangles)),
    remesh: String(opts.remesh || 0),
    anims: opts.anims.join(','),
  });
  const start = await fetch(`/api/ai/autorig?${qs}`, { method: 'POST', headers: auth, body, signal });
  if (!start.ok) throw await errorFrom(start);
  const started = (await start.json()) as { id: string; steps: PipelineStep[] };
  saveJob({ id: started.id, by: token.startsWith('pp_') ? 'pass' : 'key' });
  return collectRun(started.id, { token, signal, onProgress }, started.steps);
}

const MAX_MISSES = 20; // about 2 minutes without an answer

/** Follows a run that has been started (now, or before a reload) to its files. Polls every 6 s, for up to 40 minutes. */
export async function collectRun(
  id: string,
  opts: { token: string; signal?: AbortSignal; onProgress?: (p: AutoRigProgress) => void },
  firstSteps: PipelineStep[] = [],
): Promise<PipelineResult> {
  const { token, signal, onProgress } = opts;
  const auth = { Authorization: `Bearer ${token}` };
  onProgress?.({ phase: 'working', steps: firstSteps });

  let files: AutoRigFile[] = [];
  let steps: PipelineStep[] = firstSteps;
  let spent: number | null = null;
  let misses = 0;
  for (let i = 0; i < 400; i++) {
    await sleep(i === 0 ? 2500 : 6000, signal);
    const r = await fetch(`/api/ai/autorig/${id}`, { headers: auth, signal }).catch(() => null);
    if (signal?.aborted) throw new AutoRigError('cancelled', 'Cancelled');
    if (!r || r.status >= 500 || r.status === 429) {
      if (++misses < MAX_MISSES) continue; // Meshy carries on without us: ask again
      throw new AutoRigError('offline', "The connection was lost. Your run is still going: press “Get my last run” when you're back online.", steps);
    }
    misses = 0;
    if (!r.ok) {
      const err = await errorFrom(r);
      if (err.code === 'not_found') saveJob(null);
      throw err;
    }
    const s = (await r.json()) as { status: string; error?: string; steps: PipelineStep[]; files?: AutoRigFile[]; spent?: number | null; passReturned?: boolean };
    steps = s.steps ?? steps;
    if (s.status === 'failed') {
      saveJob(null);
      const err = new AutoRigError(
        'failed',
        `Meshy couldn't finish: ${s.error || 'unknown reason'}.${s.passReturned ? " Your paid run hasn't been used: try again, or with different steps." : ''}`,
        steps,
      );
      (err as AutoRigError & { passReturned?: boolean }).passReturned = Boolean(s.passReturned);
      throw err;
    }
    if (s.status === 'done') {
      files = s.files ?? [];
      spent = s.spent ?? null;
      break;
    }
    onProgress?.({ phase: 'working', steps });
  }
  if (!files.length) throw new AutoRigError('timeout', 'Meshy is taking longer than 40 minutes. Press “Get my last run” later to pick it up.', steps);

  onProgress?.({ phase: 'downloading', steps });
  const get = async (name: string) => {
    const r = await fetch(`/api/ai/autorig/${id}/file/${name}`, { headers: auth, signal });
    if (!r.ok) throw await errorFrom(r);
    return r.arrayBuffer();
  };
  const rigged = await get('rigged');
  const animations: { name: string; label: string; bytes: ArrayBuffer }[] = [];
  for (const f of files) {
    if (f.name === 'rigged') continue;
    try {
      animations.push({ ...f, bytes: await get(f.name) });
    } catch {
      /* an animation that won't download is skipped; the rig is what matters */
    }
  }
  onProgress?.({ phase: 'done', steps });
  return { rigged, animations, steps, spent };
}

// ───────────────────────────── free route: Mixamo pack ─────────────────────────────

function textureToPng(tex: THREE.Texture): Promise<Blob | null> {
  const img = tex.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
  const w = Number(img?.width) || 0;
  const h = Number(img?.height) || 0;
  if (!img || !w || !h) return Promise.resolve(null);
  const size = Math.min(2048, Math.max(w, h));
  const scale = size / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  try {
    // glTF textures are stored top-down (flipY = false); OBJ readers expect them bottom-up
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

/**
 * A zip Mixamo takes (OBJ + MTL + base-colour textures): upload it at mixamo.com, place the markers, then download
 * the rigged character as FBX ("With Skin", T-pose) and drop it back into the optimiser.
 */
export async function buildMixamoPack(scene: THREE.Object3D, baseName: string): Promise<Blob> {
  const copy = scene.clone(true);
  copy.updateMatrixWorld(true);
  const mats = new Map<THREE.Material, string>();
  const entries: { name: string; color: THREE.Color; map: THREE.Texture | null }[] = [];
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!source) return;
    let name = mats.get(source);
    if (!name) {
      name = `mat${mats.size + 1}`;
      mats.set(source, name);
      const m = source as THREE.MeshStandardMaterial;
      entries.push({ name, color: m.color ? m.color.clone() : new THREE.Color(0.8, 0.8, 0.8), map: m.map ?? null });
    }
    // OBJExporter writes "usemtl <material.name>": give each mesh a copy carrying the MTL name
    const named = source.clone();
    named.name = name;
    mesh.material = named;
  });
  const zip = new JSZip();
  const lines: string[] = [];
  for (const e of entries) {
    const c = e.color;
    lines.push(`newmtl ${e.name}`, `Kd ${c.r.toFixed(4)} ${c.g.toFixed(4)} ${c.b.toFixed(4)}`, 'Ka 0 0 0', 'Ks 0 0 0', 'd 1', 'illum 1');
    const blob = e.map ? await textureToPng(e.map) : null;
    if (blob) {
      const file = `${e.name}_basecolor.png`;
      zip.file(file, blob);
      lines.push(`map_Kd ${file}`);
    }
    lines.push('');
  }
  zip.file(`${baseName}.obj`, `mtllib ${baseName}.mtl\n${new OBJExporter().parse(copy)}`);
  zip.file(`${baseName}.mtl`, lines.join('\n'));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
