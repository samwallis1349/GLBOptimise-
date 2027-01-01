import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { Box, Check, ChevronDown, Cog, Download, FileArchive, FileBox, Film, Gamepad2, Grid, Image as ImageIcon, Info, Layers, Loader2, Maximize2, Pause, Play, RotateCcw, Sparkles, Star, Trash2, Type, User, X } from 'lucide-react';
import { AssetBenchLogo } from '../src/components/AssetBenchLogo';
import sample from './sample.glb';
import logo from '../public/assetbench-logo.svg';
import { CONSENT } from '../../src/shared/config/buyWords.js';
import { FACTORY_CATEGORIES, FACTORY_MODEL, FACTORY_PACKS, FACTORY_STYLES } from '../../src/shared/config/factory.js';
import { soldByHtml } from '../../src/shared/components/consentBox.js';
import { addClips, createStage, inFiles, loadJob, loadSample, renderSheets, FRAMES, type Loaded, type Sheet } from './engine';

interface JobStep { id: string; label: string; status: 'waiting' | 'running' | 'done' | 'failed'; progress: number; note?: string }
interface Job { id: string; kind: 'character' | 'model'; name: string; tier: 'none' | 'starter' | 'game_ready'; steps: JobStep[]; files: string[]; failed: boolean; created: number }

const ANIMATIONS = ['idle', 'walk', 'run', 'attack', 'hit', 'jump', 'victory', 'dodge'];
const STARTER = ['idle', 'walk', 'run'];

async function api(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`/api/factory${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
}

/** The picture, no bigger than 1536 px a side, so it is quick to send. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL('image/png');
  return png.length < 5_000_000 ? png : canvas.toDataURL('image/jpeg', 0.9);
}

function gif(sheet: Sheet, row: number): Uint8Array {
  const zoom = sheet.kind === 'pixel' ? 4 : 1;
  const size = sheet.size * zoom;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  const out = GIFEncoder();
  for (const frame of sheet.rows[row]) {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(frame, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const palette = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true });
    out.writeFrame(applyPalette(data, palette, 'rgba4444'), size, size, { palette, delay: Math.round((sheet.seconds * 1000) / FRAMES), transparent: true, transparentIndex: Math.max(0, palette.findIndex((c) => c[3] === 0)), dispose: 2 });
  }
  out.finish();
  return out.bytes();
}

const png = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('A picture could not be saved.'))), 'image/png'));

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function Studio() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [open, setOpen] = useState(true);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<'character' | 'model'>('character');
  const [input, setInput] = useState<'image' | 'text'>('image');
  const [image, setImage] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState(FACTORY_STYLES[0]);
  const [category, setCategory] = useState(FACTORY_CATEGORIES[0]);
  const [pack, setPack] = useState<'starter' | 'game_ready'>('starter');
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [paying, setPaying] = useState<{ url: string; tier: string } | null>(null);
  const [anim, setAnim] = useState('idle');
  const [playing, setPlaying] = useState(true);
  const [phase, setPhase] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDivElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);

  const job = jobs.find((j) => j.id === activeId && j.kind === tab) ?? null;
  // what can be chosen: a job's clips are fetched one at a time, the sample arrives with all of its own
  const clips = job && job.files.some((f) => f.endsWith('.glb')) ? inFiles(job.files, ANIMATIONS) : loaded ? Object.keys(loaded.clips) : [];
  const running = job?.steps.some((s) => s.status === 'waiting' || s.status === 'running') ?? false;
  const put = useCallback((next: Job) => setJobs((list) => (list.some((j) => j.id === next.id) ? list.map((j) => (j.id === next.id ? next : j)) : [next, ...list])), []);

  const refresh = useCallback(async () => {
    const data = await api('');
    setSignedIn(data.signedIn);
    setOpen(data.ready);
    setJobs(data.jobs);
  }, []);
  useEffect(() => { refresh().catch(() => setOpen(false)); }, [refresh]);
  // signing in happens in another tab
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') refresh().catch(() => {}); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [refresh]);

  // while the chosen job is unpaid or being made, ask the server to move it on
  const watching = job && (job.tier === 'none' || running || paying) ? job.id : null;
  useEffect(() => {
    if (!watching) return;
    let stopped = false;
    let timer: number;
    const tick = async () => {
      try {
        const data = await api(`/${watching}`);
        if (stopped) return;
        put(data.job);
        // the payment has arrived once the job has the pack that was being bought
        setPaying((p) => (p && data.job.tier === p.tier ? null : p));
      } catch { /* asked again shortly */ }
      if (!stopped) timer = window.setTimeout(tick, 5000);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [watching, put]);

  useEffect(() => {
    stage.current = createStage(host.current!);
    stage.current.onTick(setPhase);
    return () => stage.current?.dispose();
  }, []);

  // load the model again only when its files change
  const fileKey = job && job.tier !== 'none' ? `${job.id}|${job.files.join()}` : '';
  useEffect(() => {
    let stale = false;
    setLoaded(null); // so a ZIP can't be drawn from the model that was showing before
    const wanted = job && job.files.some((f) => f.endsWith('.glb'));
    const load = wanted ? loadJob(job.id, job.files) : loadSample(sample);
    load.then((next) => {
      if (stale) return;
      setLoaded(next);
      stage.current?.show(next);
    }).catch(() => { if (!stale) setError('The model could not be shown. Your files are still safe.'); });
    return () => { stale = true; };
  }, [fileKey]);
  useEffect(() => {
    let stale = false;
    const own = loaded && job && job.files.some((f) => f.endsWith('.glb'));
    (own ? addClips(loaded, job.id, inFiles(job.files, [anim])) : Promise.resolve())
      .then(() => { if (!stale) stage.current?.play(anim); })
      .catch(() => { if (!stale) setError('That animation could not be loaded. Please try again.'); });
    return () => { stale = true; };
  }, [anim, loaded]);
  useEffect(() => { stage.current?.setPlaying(playing); }, [playing]);

  /** Opens Stripe in a new tab. The tab is opened before asking, so the browser doesn't block it. */
  async function pay(tier: string, start: () => Promise<{ id?: string; url: string }>) {
    setError('');
    setPaying(null);
    const tabbed = window.open('', '_blank');
    setBusy('Opening payment…');
    try {
      const data = await start();
      if (tabbed) tabbed.location.href = data.url;
      setPaying({ url: data.url, tier });
      setTicked(false);
      if (data.id) setActiveId(data.id);
      await refresh();
    } catch (e) {
      tabbed?.close();
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  const buy = () => pay(tab === 'model' ? 'starter' : pack, () => api('/checkout', 'POST', { kind: tab, tier: pack, prompt: input === 'text' ? prompt : '', image: input === 'image' ? image : null, style, category, consent: true }));
  const upgrade = () => pay('game_ready', () => api(`/${job!.id}/upgrade`, 'POST', { consent: true }));
  const act = async (action: 'retry' | 'refund') => {
    setError('');
    try { put((await api(`/${job!.id}/${action}`, 'POST', {})).job); } catch (e) { setError((e as Error).message); }
  };
  const remove = async (id: string) => {
    if (!confirm('Delete this and its files? This can’t be undone.')) return;
    try { await api(`/${id}`, 'DELETE'); await refresh(); } catch (e) { setError((e as Error).message); }
  };

  async function zipEverything() {
    if (!job) return;
    setError('');
    try {
      const zip = new JSZip();
      for (const file of job.files.filter((f) => job.tier === 'game_ready' || !f.endsWith('.fbx'))) {
        setBusy(`Fetching ${file}…`);
        const res = await fetch(`/api/factory/${job.id}/file/${file}`);
        if (!res.ok) throw new Error(`${file} could not be fetched.`);
        zip.file(file.endsWith('.png') ? 'portrait.png' : `models/${file}`, await res.blob());
      }
      if (job.tier === 'game_ready' && loaded && clips.length) {
        setBusy('Loading the animations…');
        await addClips(loaded, job.id, clips);
        const sheets = await renderSheets(loaded, (done, total) => setBusy(`Drawing sprites ${done} of ${total}…`));
        for (const sheet of sheets) {
          zip.file(`sprites/${sheet.kind}/${sheet.animation}.png`, await png(sheet.canvas));
          zip.file(`sprites/${sheet.kind}/${sheet.animation}.json`, JSON.stringify({ frameSize: sheet.size, framesPerRow: FRAMES, rows: ['front', 'right', 'back', 'left'], seconds: sheet.seconds }, null, 2));
          zip.file(`gifs/${sheet.kind}-${sheet.animation}.gif`, gif(sheet, 0));
        }
        stage.current?.show(loaded);
        stage.current?.play(anim);
      }
      setBusy('Packing the ZIP…');
      save(await zip.generateAsync({ type: 'blob' }), `${job.name.replace(/[^\w-]+/g, '_')}.zip`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const made = input === 'image' ? Boolean(image) : prompt.trim().length >= 3;
  const price = tab === 'model' ? FACTORY_MODEL.price : FACTORY_PACKS[pack].price;
  const canBuy = signedIn && open && made && ticked && !busy;
  const has = (id: string) => job?.steps.filter((s) => s.id === id || s.id.startsWith(`${id}:`)) ?? [];
  const state = (id: string) => {
    const s = has(id);
    if (!s.length) return 'none';
    return s.some((x) => x.status === 'failed') ? 'failed' : s.every((x) => x.status === 'done') ? 'done' : s.some((x) => x.status === 'running') ? 'running' : 'waiting';
  };
  const pipeline = tab === 'model' ? [['model', 'Generate'], ['texture', 'Colour']] : [['model', 'Generate'], ['texture', 'Colour'], ['rig', 'Rig'], ['anim', 'Animate']];
  const shown = pipeline.filter(([id]) => !(id === 'texture' && job && job.tier !== 'none' && !has('texture').length));
  const outputs = [['GLB', FileBox, 'starter'], ['FBX', FileBox, 'game_ready'], ['Pixel Sprites', Grid, 'game_ready'], ['Isometric Frames', Layers, 'game_ready'], ['GIFs', Film, 'game_ready'], ['ZIP', FileArchive, 'starter']] as const;
  const pill = (on: boolean) => `px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${on ? 'ab-amber-btn' : 'bg-[#151412] border border-white/16 text-stone-200 hover:border-amber-400/55'}`;
  const select = 'w-full appearance-none rounded-full bg-[#100f0d] border border-white/18 pl-4 pr-9 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-400/70 cursor-pointer';
  const mine = jobs.filter((j) => j.kind === tab);

  return (
    <div className="bg-[#070706] text-stone-100 p-2 sm:p-3">
      <div className="ab-outer-frame mx-auto w-full max-w-[1440px] rounded-[30px] p-3 sm:p-4 flex flex-col gap-3.5">
        <header className="flex flex-wrap items-center justify-between gap-3 px-2">
          <div className="flex items-center gap-4">
            <AssetBenchLogo logoUrl={logo} />
            <div className="hidden sm:block h-8 w-px bg-white/15" />
            <Gamepad2 className="hidden sm:block w-7 h-7 text-[#ffc53d]" />
            <div className="leading-tight">
              <h1 className="font-display text-[17px] font-bold">Game Character Factory</h1>
              <p className="text-[11.5px] text-stone-400">Create. Animate. Export.</p>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-2.5" aria-label="Studio modes">
            <button type="button" className={pill(tab === 'character')} onClick={() => { setTab('character'); setActiveId(null); }}><User className="w-3.5 h-3.5" />Character Factory</button>
            <button type="button" className={pill(tab === 'model')} onClick={() => { setTab('model'); setActiveId(null); }}><Box className="w-3.5 h-3.5" />Standard Model</button>
            <a className={pill(false)} href="/account" target="_blank" rel="noopener"><User className="w-3.5 h-3.5" />{signedIn ? 'Account' : 'Sign in'}</a>
          </nav>
        </header>

        {!open && <p className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-2 text-xs">The factory is closed for a moment. Please try again later.</p>}
        {error && (
          <div role="alert" className="rounded-xl border border-red-400/35 bg-red-500/12 px-4 py-2 text-xs text-red-200 flex justify-between gap-3">
            <span>{error}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setError('')}><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        <div className="ab-tool-shell rounded-[26px] p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <aside className="lg:col-span-3 ab-panel rounded-[22px] p-4 flex flex-col gap-3.5">
            <div className="grid grid-cols-2 p-1 rounded-full bg-[#100f0d] border border-white/14">
              {([['image', 'Image', ImageIcon], ['text', 'Text', Type]] as const).map(([id, label, Icon]) => (
                <button key={id} type="button" onClick={() => setInput(id)} className={`py-2.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${input === id ? 'ab-amber-btn' : 'text-stone-300'}`}><Icon className="w-4 h-4" />{label}</button>
              ))}
            </div>
            {input === 'image' ? (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) shrink(f).then(setImage).catch(() => setError('That picture could not be read.')); }}
                className="rounded-2xl border border-dashed border-white/25 bg-[#161513] hover:border-amber-400/55 min-h-[150px] flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer"
              >
                {image ? <img src={image} alt="Your reference" className="max-h-28 rounded-xl object-contain" /> : <><ImageIcon className="w-10 h-10" /><span className="text-sm font-semibold">Drop your image here</span><span className="text-xs text-stone-400">or click to browse</span></>}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) shrink(f).then(setImage).catch(() => setError('That picture could not be read.')); e.target.value = ''; }} />
              </label>
            ) : (
              <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} maxLength={500} aria-label="Description" placeholder={tab === 'character' ? 'Forest ranger with a green coat and red scarf…' : 'A wooden treasure chest with iron bands…'} className="rounded-2xl bg-[#11100e] border border-white/14 px-3.5 py-2.5 text-xs resize-none focus:outline-none focus:border-amber-400/70" />
            )}
            {tab === 'character' && <p className="text-[10.5px] text-stone-400">Best with a T-pose or A-pose: no weapons, bags or long gowns.</p>}
            <label className="text-xs font-semibold flex flex-col gap-1.5">{tab === 'character' ? 'Character Style' : 'Style'}
              <span className="relative"><select value={style} onChange={(e) => setStyle(e.target.value)} className={select}>{FACTORY_STYLES.map((s: string) => <option key={s}>{s}</option>)}</select><ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" /></span>
            </label>
            <label className="text-xs font-semibold flex flex-col gap-1.5">{tab === 'character' ? 'Character Type' : 'Category'}
              <span className="relative">
                {tab === 'character'
                  ? <select className={select} defaultValue="Humanoid"><option>Humanoid</option><option disabled>Quadruped (soon)</option></select>
                  : <select value={category} onChange={(e) => setCategory(e.target.value)} className={select}>{FACTORY_CATEGORIES.map((c: string) => <option key={c}>{c}</option>)}</select>}
                <ChevronDown className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </span>
            </label>
            <div className="mt-auto space-y-2">
              <label className="flex gap-2 text-[11px] text-stone-300 leading-snug cursor-pointer">
                <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} className="mt-0.5 accent-amber-400" />
                <span>{CONSENT.factory}</span>
              </label>
              {signedIn === false ? (
                <a href="/account" target="_blank" rel="noopener" className="ab-generate-btn text-[#11100c] w-full rounded-full py-3 text-sm font-bold flex items-center justify-center gap-2">Sign in to create</a>
              ) : (
                <button type="button" onClick={buy} disabled={!canBuy} className="ab-generate-btn text-[#11100c] w-full rounded-full py-3 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed">
                  <Sparkles className="w-4 h-4" />{tab === 'model' ? `Create model – ${price}` : `Create ${FACTORY_PACKS[pack].name} – ${price}`}
                </button>
              )}
              <div className="text-[10.5px] text-stone-400 [&_a]:underline" dangerouslySetInnerHTML={{ __html: soldByHtml({ cancel: true }) }} />
            </div>
          </aside>

          <section ref={viewer} className="lg:col-span-5 ab-panel rounded-[22px] relative min-h-[440px] flex flex-col overflow-hidden bg-[#0d0c0a]">
            <div className="absolute top-3 inset-x-3 flex justify-between z-10">
              <span className="px-3 py-1.5 rounded-full bg-black/50 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"><Box className="w-3.5 h-3.5" />{job && job.files.some((f) => f.endsWith('.glb')) ? job.name : 'Sample character'}</span>
              <span className="flex gap-2">
                <button type="button" aria-label="Reset view" onClick={() => stage.current?.reset()} className="w-8 h-8 rounded-full bg-black/50 border border-white/15 grid place-items-center cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /></button>
                <button type="button" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : viewer.current?.requestFullscreen())} className="w-8 h-8 rounded-full bg-black/50 border border-white/15 grid place-items-center cursor-pointer"><Maximize2 className="w-3.5 h-3.5" /></button>
              </span>
            </div>
            <div ref={host} className="flex-1 min-h-0 relative [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:w-full [&>canvas]:h-full" />
            {(running || busy || paying) && (
              <div role="status" className="absolute inset-x-4 bottom-16 z-10 rounded-2xl bg-black/80 border border-amber-400/35 px-4 py-3 text-xs space-y-1">
                {busy && <p className="flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" />{busy}</p>}
                {paying && <p>Pay in the new tab, then come back here. <a href={paying.url} target="_blank" rel="noopener" className="underline text-amber-300">Open the payment page</a></p>}
                {running && job!.steps.filter((s) => s.status === 'running').map((s) => <p key={s.id}>{s.label}: {Math.round(s.progress)}%</p>)}
                {running && <p className="text-stone-400">This takes a few minutes. You can close the page and come back.</p>}
              </div>
            )}
            <div className="flex items-center gap-3 px-4 py-3 border-t border-white/10">
              <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying((p) => !p)} className="w-9 h-9 rounded-full bg-[#171614] border border-white/18 grid place-items-center cursor-pointer">{playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</button>
              <input type="range" className="ab-slider flex-1" min={0} max={29} value={Math.round(phase * 29)} disabled={!clips.length} aria-label="Frame" onChange={(e) => { const p = Number(e.target.value) / 29; setPlaying(false); setPhase(p); stage.current?.seek(p); }} />
              <span className="text-xs font-mono-tabular text-stone-300">{Math.round(phase * 29) + 1} / 30</span>
            </div>
          </section>

          <aside className="lg:col-span-4 ab-panel rounded-[22px] p-4 flex flex-col gap-3">
            <h2 className="font-upgrade text-sm font-bold flex items-center gap-2"><Star className="w-4 h-4 text-[#ffc53d] fill-current" />{tab === 'character' ? 'Upgrade Your Character Pack' : 'Your models'}</h2>
            {tab === 'character' && (['starter', 'game_ready'] as const).map((id) => {
              const p = FACTORY_PACKS[id];
              const canUpgrade = id === 'game_ready' && job?.tier === 'starter' && !running;
              return (
                <button key={id} type="button" onClick={() => setPack(id)} aria-pressed={pack === id} className={`text-left rounded-2xl px-4 py-3 flex items-center justify-between gap-3 cursor-pointer ${pack === id ? 'ab-tier-active' : 'bg-[#151412] border border-white/12'}`}>
                  <span>
                    <span className="block font-upgrade font-bold text-sm">{p.name}{job?.tier === id && <Check className="inline w-3.5 h-3.5 ml-1.5 text-emerald-300" />}</span>
                    <span className="block text-[11px] text-stone-400">{p.gets.join(' · ')}</span>
                  </span>
                  <span className="ab-amber-btn rounded-full px-3.5 py-1.5 text-sm font-bold whitespace-nowrap">{canUpgrade ? `+${p.upgradePrice}` : p.price}</span>
                </button>
              );
            })}
            {tab === 'character' && job?.tier === 'starter' && !running && (
              <div className="space-y-1">
                <button type="button" onClick={upgrade} disabled={!ticked || Boolean(busy)} className="ab-amber-btn w-full rounded-full py-2.5 text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed">Upgrade {job.name} to Game Ready – {FACTORY_PACKS.game_ready.upgradePrice}</button>
                <p className="text-[10.5px] text-stone-400">{ticked ? 'Open for 3 days after making the character.' : 'Tick the box under the form first. Open for 3 days after making the character.'}</p>
              </div>
            )}
            {tab === 'character' && (
              <div className="grid grid-cols-4 gap-1.5">
                {ANIMATIONS.map((name) => (
                  <button key={name} type="button" disabled={!clips.includes(name)} onClick={() => { setAnim(name); setPlaying(true); }} className={`rounded-xl border px-1 py-3 text-[11px] font-semibold capitalize flex flex-col items-center gap-1 ${anim === name && clips.includes(name) ? 'border-amber-400 bg-amber-400/10' : 'border-white/12 bg-[#151412]'} ${clips.includes(name) ? 'cursor-pointer' : 'opacity-45'}`}>
                    <User className="w-5 h-5" />{name}
                    {!STARTER.includes(name) && <span className="text-[9px] text-amber-300/80 normal-case">Game Ready</span>}
                  </button>
                ))}
              </div>
            )}

            {job?.failed && (
              <div className="rounded-xl border border-red-400/35 bg-red-500/10 p-3 text-xs space-y-2">
                {job.steps.filter((s) => s.status === 'failed').slice(0, 2).map((s) => <p key={s.id}><b>{s.label}</b> failed: {s.note}</p>)}
                <div className="flex gap-2">
                  <button type="button" onClick={() => act('retry')} className="ab-amber-btn rounded-full px-3 py-1.5 font-bold cursor-pointer">Try again, free</button>
                  <button type="button" onClick={() => act('refund')} className="rounded-full border border-white/25 px-3 py-1.5 cursor-pointer">Refund me</button>
                </div>
              </div>
            )}

            {job && job.tier !== 'none' && job.files.some((f) => f.endsWith('.glb')) && !running && (
              <div className="space-y-2">
                <button type="button" onClick={zipEverything} disabled={Boolean(busy)} className="ab-amber-btn w-full rounded-full py-2.5 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"><Download className="w-4 h-4" />Download everything (ZIP)</button>
                <div className="flex flex-wrap gap-1.5">
                  {job.files.filter((f) => f !== 'thumb.png' && (job.tier === 'game_ready' || !f.endsWith('.fbx'))).map((f) => <a key={f} href={`/api/factory/${job.id}/file/${f}`} download={f} className="rounded-full border border-white/15 bg-[#151412] px-2.5 py-1 text-[11px]">{f}</a>)}
                </div>
              </div>
            )}

            {mine.length > 0 && (
              <ul className="space-y-1 max-h-40 overflow-auto">
                {mine.map((j) => (
                  <li key={j.id} className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${j.id === activeId ? 'border-amber-400/60' : 'border-white/10'}`}>
                    <button type="button" onClick={() => { setActiveId(j.id); setPaying(null); setAnim('idle'); }} className="flex-1 text-left truncate cursor-pointer">{j.name}<span className="text-stone-500"> · {j.tier === 'none' ? 'waiting for payment' : j.failed ? 'needs attention' : j.steps.some((s) => s.status !== 'done') ? 'being made' : 'ready'}</span></button>
                    <button type="button" aria-label={`Delete ${j.name}`} onClick={() => remove(j.id)} className="text-stone-500 hover:text-red-300 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}

            {tab === 'character' && (
              <a href="/palm-bake" target="_blank" rel="noopener" className="mt-auto rounded-full border border-white/12 bg-[#151412] px-3.5 py-2 text-[11.5px] inline-flex items-center gap-2"><Info className="w-4 h-4" />Weapons &amp; equipment: use AssetBench Weapon Baker</a>
            )}
          </aside>
        </div>

        <div className="ab-pipeline-shell rounded-[24px] px-5 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
            <Cog className="w-6 h-6 text-[#ffc53d] shrink-0" />
            <span className="text-xs font-bold leading-tight shrink-0">Production<br />Pipeline</span>
            <ol className="flex flex-1 flex-wrap items-start justify-between gap-1 min-w-0">
              {[...shown, ...(tab === 'character' ? [['sprites', 'Sprites'], ['package', 'Package']] : [['package', 'Package']])].map(([id, label]) => {
                const s = id === 'sprites' || id === 'package' ? (job && job.tier !== 'none' && !running && !job.failed && job.files.length && (id === 'package' || job.tier === 'game_ready') ? 'done' : 'none') : state(id);
                return (
                  <li key={id} className="flex flex-col items-center gap-1 text-[10.5px]">
                    <span className={`w-7 h-7 rounded-full grid place-items-center ${s === 'done' ? 'ab-step-core-complete text-[#11100c]' : s === 'failed' ? 'bg-red-500/40' : 'ab-step-core-incomplete border border-amber-400/40'}`}>
                      {s === 'done' ? <Check className="w-4 h-4" /> : s === 'running' ? <Loader2 className="w-4 h-4 animate-spin" /> : s === 'failed' ? <X className="w-4 h-4" /> : null}
                    </span>
                    {label}
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Your Output Includes:</p>
            <ul className="flex flex-wrap gap-1.5">
              {(tab === 'model' ? outputs.filter(([n]) => n === 'GLB' || n === 'ZIP') : outputs).map(([name, Icon, from]) => (
                <li key={name} title={from === 'game_ready' ? 'Game Ready' : 'Every pack'} className="w-[62px] rounded-xl border border-white/12 bg-[#151412] py-2 flex flex-col items-center gap-1 text-[10px] text-center leading-tight">
                  <Icon className="w-4 h-4" />{name}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
