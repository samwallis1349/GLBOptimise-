import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { AlertCircle, Bot, Box, Check, Dices, Download, FileArchive, Film, Grid, Image as ImageIcon, Layers, Trash2, Type, Upload, X } from 'lucide-react';
import { CharacterViewport } from '../src/components/CharacterViewport';
import { GenerateButton } from '../src/components/GenerateButton';
import { ANIMATION_LIBRARY } from '../src/factory/animation/animationEngine';
import { triggerBlobDownload } from '../src/factory/export/zipPackager';
import type { RiggedCharacterHandle } from '../src/factory/generation/characterBuilder';
import { renderAnimationCardThumbnails } from '../src/factory/isometric/isometricRenderer';
import type { AnimationName, CharacterPalette, CharacterProject, CharacterStyle } from '../src/factory/types';
import benchbotFile from '../public/models/benchbot.glb';
import { paletteFromImage, paletteFromText } from './palette';
import { exportQuickCharacter } from './riggedGlb';
import { canvasPng, renderSheets, sheetGif, type PixelSize, type Sheet, type SheetKind } from './sprites';

// The free Character Factory: BenchBot to play with, and quick characters made in the browser. No server, no AI, no
// payments. A quick character is always the same body; words, a picture or the swatches set its colours, and the
// style changes its proportions and finish, so the wording here never promises more than that.

const STYLES: CharacterStyle[] = ['Stylised 3D', 'Realistic', 'Cartoon', 'Low-poly', 'Fantasy', 'Sci-fi'];
const FREE_ANIMATIONS: AnimationName[] = ['idle', 'walk', 'run'];
const ALL_ANIMATIONS = ANIMATION_LIBRARY.map((a) => a.id);
const SWATCHES: Array<[keyof CharacterPalette, string]> = [
  ['skin', 'Skin'], ['hair', 'Hair'], ['primaryOutfit', 'Outfit'], ['secondaryOutfit', 'Leather'], ['accent', 'Scarf'], ['metal', 'Metal'], ['boots', 'Boots'],
];
const IDEAS = ['Forest ranger with a green coat and red scarf', 'Sci-fi pilot in a white suit with orange trim', 'Shadow rogue with silver hair', 'Royal knight in a blue tunic with a gold cape'];
const PIXEL_SIZES: PixelSize[] = [32, 48, 64, 96];
const STORE_KEY = 'ab-character-factory-v1';
const MAX_SAVED = 12;

interface QuickCharacter { id: string; name: string; style: CharacterStyle; palette: CharacterPalette; seed: number }

// a same-origin path: the loader sends anything starting with http through the paid version's proxy
const benchbotUrl = new URL(benchbotFile, window.location.href).pathname;
const BENCHBOT_ID = 'benchbot';

const readSaved = (): QuickCharacter[] => {
  try {
    const list = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((c) => c?.id && c?.palette && STYLES.includes(c.style)).slice(0, MAX_SAVED) : [];
  } catch { return []; }
};
const fileName = (name: string) => name.trim().replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'Character';
const nameFrom = (text: string) => {
  const words = text.match(/[A-Za-z][A-Za-z-]*/g)?.filter((w) => !/^(a|an|the|with|and|in|of|on)$/i.test(w)).slice(0, 2) ?? [];
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || 'Quick character';
};
const randomHex = (s: number, l: number) => {
  const h = Math.random() * 360, a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
};

export default function FreeApp() {
  const [saved, setSaved] = useState<QuickCharacter[]>(readSaved);
  const [activeId, setActiveId] = useState(BENCHBOT_ID);
  const [revision, setRevision] = useState(0); // a new revision rebuilds the body in the view
  const [method, setMethod] = useState<'text' | 'image'>('text');
  const [prompt, setPrompt] = useState('');
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [style, setStyle] = useState<CharacterStyle>('Stylised 3D');
  const [animation, setAnimation] = useState<AnimationName>('idle');
  const [pixelSize, setPixelSize] = useState<PixelSize>(64);
  const [thumbs, setThumbs] = useState<Partial<Record<AnimationName, string>>>({});
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const handleRef = useRef<RiggedCharacterHandle | null>(null);

  const active = saved.find((c) => c.id === activeId) ?? null; // null = BenchBot
  const name = active?.name ?? 'BenchBot';
  const downloadable = FREE_ANIMATIONS.includes(animation);
  const animationLabel = ANIMATION_LIBRARY.find((a) => a.id === animation)!.label;

  useEffect(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* private window: kept until the tab closes */ } }, [saved]);
  useEffect(() => {
    if (!message || message.bad) return;
    const t = window.setTimeout(() => setMessage(null), 5000);
    return () => window.clearTimeout(t);
  }, [message]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);

  // colour changes come in a stream while a swatch is dragged: rebuild once they pause
  const paletteKey = active ? JSON.stringify(active.palette) : '';
  const firstPalette = useRef(true);
  useEffect(() => {
    if (firstPalette.current) { firstPalette.current = false; return; }
    const t = window.setTimeout(() => setRevision((r) => r + 1), 250);
    return () => window.clearTimeout(t);
  }, [paletteKey]);

  const project = useMemo(() => ({
    id: `${activeId}:${revision}`, name, style: active?.style ?? 'Stylised 3D', seed: active?.seed ?? 1, palette: active?.palette,
    meshyRefs: active ? {} : { glbUrl: benchbotUrl },
  }) as unknown as CharacterProject, [activeId, revision, active?.style]); // eslint-disable-line react-hooks/exhaustive-deps

  const onHandle = useCallback((handle: RiggedCharacterHandle) => {
    handle.root.getObjectByName('HairCap')?.rotation.set(-0.5, 0, 0); // the shared body's hairline sits on the eyes
    handleRef.current = handle;
    setReady(true);
    window.setTimeout(() => {
      if (handleRef.current !== handle) return;
      try { setThumbs(renderAnimationCardThumbnails(handle, ALL_ANIMATIONS).cards); } catch { /* the cards show icons instead */ }
    }, 150);
  }, []);

  const pick = (id: string) => { if (id === activeId) return; setReady(false); setThumbs({}); setActiveId(id); setAnimation('idle'); setMessage(null); };
  const add = (character: QuickCharacter) => { setReady(false); setThumbs({}); setSaved((list) => [character, ...list].slice(0, MAX_SAVED)); setActiveId(character.id); setAnimation('idle'); setMessage(null); };
  const change = (patch: Partial<QuickCharacter>) => setSaved((list) => list.map((c) => (c.id === activeId ? { ...c, ...patch } : c)));
  const remove = (id: string) => { if (id === activeId) pick(BENCHBOT_ID); setSaved((list) => list.filter((c) => c.id !== id)); };
  const newCharacter = (label: string, palette: CharacterPalette, look = style): QuickCharacter => ({ id: crypto.randomUUID(), name: label, style: look, palette, seed: 1 + Math.floor(Math.random() * 99999) });

  const takeImage = useCallback((file?: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setMessage({ bad: true, text: 'Choose a PNG, JPG or WebP picture.' }); return; }
    setMethod('image'); setMessage(null);
    setImage({ file, url: URL.createObjectURL(file) });
  }, []);
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/')); if (file) { e.preventDefault(); takeImage(file); } };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [takeImage]);

  const make = async () => {
    if (method === 'text') {
      if (prompt.trim().length < 3) { setMessage({ bad: true, text: 'Describe your character first, or press Surprise me.' }); return; }
      add(newCharacter(nameFrom(prompt), paletteFromText(prompt, style)));
      return;
    }
    if (!image) { setMessage({ bad: true, text: 'Add a picture first, or switch to Words.' }); return; }
    try { add(newCharacter(nameFrom(image.file.name.replace(/\.\w+$/, '').replace(/[_\d-]+/g, ' ')), await paletteFromImage(image.file, style))); }
    catch { setMessage({ bad: true, text: 'That picture could not be read. Try another one.' }); }
  };
  const surprise = () => {
    const look = STYLES[Math.floor(Math.random() * STYLES.length)];
    const skins = ['#F1C9A8', '#E0A982', '#B97A50', '#8A5534', '#5E3A24'];
    setStyle(look);
    add(newCharacter('Surprise hero', {
      skin: skins[Math.floor(Math.random() * skins.length)], hair: randomHex(0.45, 0.35), primaryOutfit: randomHex(0.4, 0.32),
      secondaryOutfit: randomHex(0.35, 0.28), accent: randomHex(0.75, 0.5), metal: randomHex(0.12, 0.68), boots: randomHex(0.35, 0.2),
    }, look));
  };

  const save = async (label: string, work: (handle: RiggedCharacterHandle) => Promise<[Blob, string]>) => {
    const handle = handleRef.current;
    if (!handle || busy) return;
    setBusy(label); setMessage(null);
    await new Promise((resolve) => setTimeout(resolve, 30)); // let the button say what it's doing first
    try {
      const [blob, file] = await work(handle);
      triggerBlobDownload(blob, file);
      setMessage({ bad: false, text: `${file} is ready.` });
    } catch (error) {
      console.error('[Character Factory]', error);
      setMessage({ bad: true, text: `That download did not work: ${error instanceof Error ? error.message : 'unknown error'}` });
    } finally { setBusy(null); }
  };
  const glb = async (handle: RiggedCharacterHandle): Promise<Blob> => {
    if (active) return new Blob([await exportQuickCharacter(handle, fileName(name), FREE_ANIMATIONS)], { type: 'model/gltf-binary' });
    const response = await fetch(benchbotUrl);
    if (!response.ok) throw new Error('BenchBot could not be fetched.');
    return response.blob();
  };
  const sheetName = (s: Sheet) => `${fileName(name)}_${s.animation}_${s.kind === 'pixel' ? `pixel_${s.size}px` : `isometric_${s.size}px`}`;
  const oneSheet = async (handle: RiggedCharacterHandle, kind: SheetKind) => (await renderSheets(handle, [{ kind, animation }], pixelSize))[0];
  const everything = async (handle: RiggedCharacterHandle): Promise<[Blob, string]> => {
    const zip = new JSZip();
    zip.file(`${fileName(name)}.glb`, await glb(handle));
    const jobs = FREE_ANIMATIONS.flatMap((a) => (['pixel', 'isometric'] as SheetKind[]).map((kind) => ({ kind, animation: a })));
    for (const sheet of await renderSheets(handle, jobs, pixelSize)) {
      zip.file(`sprites/${sheetName(sheet)}.png`, await canvasPng(sheet.canvas));
      zip.file(`gifs/${sheetName(sheet)}.gif`, sheetGif(sheet));
    }
    zip.file('README.txt', [
      `${name} - made with Asset Bench Character Factory (www.assetbench.co.uk/character-factory)`, '',
      `${fileName(name)}.glb   rigged character with animation clips${active ? ' (Idle, Walk, Run)' : ''}`,
      'sprites/   sprite sheets: 8 frames across, 4 rows (front, left, back, right), transparent background',
      'gifs/      the front row of each sheet as a looping GIF', '',
    ].join('\r\n'));
    return [await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `${fileName(name)}_pack.zip`];
  };

  const tile = 'rounded-xl border border-white/12 bg-[#171613] px-3 py-2.5 text-left transition-colors hover:border-amber-400/60 disabled:opacity-45 disabled:hover:border-white/12 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-amber-300';
  const downloads: Array<{ key: string; title: string; note: string; icon: React.ReactNode; off?: boolean; run: (h: RiggedCharacterHandle) => Promise<[Blob, string]> }> = [
    { key: 'glb', title: 'Rigged GLB', note: active ? 'Idle, walk and run inside' : 'BenchBot and his clips', icon: <Box className="w-4 h-4" />, run: async (h) => [await glb(h), `${fileName(name)}.glb`] },
    { key: 'pixel', title: 'Pixel sprites', note: `${animationLabel}, 4 directions`, icon: <Grid className="w-4 h-4" />, off: !downloadable, run: async (h) => { const s = await oneSheet(h, 'pixel'); return [await canvasPng(s.canvas), `${sheetName(s)}.png`]; } },
    { key: 'iso', title: 'Isometric sprites', note: `${animationLabel}, 4 directions`, icon: <Layers className="w-4 h-4" />, off: !downloadable, run: async (h) => { const s = await oneSheet(h, 'isometric'); return [await canvasPng(s.canvas), `${sheetName(s)}.png`]; } },
    { key: 'gif', title: 'Pixel GIF', note: `${animationLabel}, looping`, icon: <Film className="w-4 h-4" />, off: !downloadable, run: async (h) => { const s = await oneSheet(h, 'pixel'); return [sheetGif(s), `${sheetName(s)}.gif`]; } },
  ];

  return (
    <main className="mx-auto w-full max-w-[1400px] p-2.5 sm:p-3">
      <div className="ab-outer-frame rounded-[24px] p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
          {/* make */}
          <section className="ab-panel flex flex-col gap-3.5 rounded-[20px] p-4 lg:col-span-4" aria-label="Make a character">
            <div>
              <h1 className="font-display text-[22px] font-bold leading-tight text-stone-50">Make a quick character</h1>
              <p className="mt-1 text-[13px] leading-relaxed text-stone-300">One rigged body, your colours and style. Words or a picture set the colours, then you can change any of them.</p>
            </div>

            <div className="grid grid-cols-2 rounded-full border border-white/10 bg-[#11100e] p-0.5" role="tablist" aria-label="Start from">
              {([['text', 'Words', Type], ['image', 'Picture', ImageIcon]] as const).map(([id, label, Icon]) => (
                <button key={id} type="button" role="tab" aria-selected={method === id} onClick={() => setMethod(id)} className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold ${method === id ? 'ab-amber-btn' : 'text-stone-300 hover:text-white'}`}>
                  <Icon className="h-3.5 w-3.5" />{label}
                </button>
              ))}
            </div>

            {method === 'text' ? (
              <div className="space-y-2">
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={300} rows={2} aria-label="Describe your character" placeholder={IDEAS[0]}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void make(); } }}
                  className="w-full resize-none rounded-2xl border border-white/12 bg-[#11100e] px-3 py-2 text-[13px] text-stone-100 placeholder:text-stone-500 focus:border-amber-400/70 focus:outline-none" />
                <div className="flex flex-wrap gap-1.5">
                  {IDEAS.slice(1).map((idea) => <button key={idea} type="button" onClick={() => setPrompt(idea)} className="cursor-pointer rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-stone-300 hover:border-amber-400/50 hover:text-amber-200">{idea.split(' ').slice(0, 2).join(' ')}</button>)}
                </div>
              </div>
            ) : (
              <label onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); takeImage(e.dataTransfer.files?.[0]); }}
                className={`flex min-h-[84px] cursor-pointer items-center gap-3 rounded-2xl border border-dashed px-3.5 py-2.5 ${dragging ? 'border-amber-400 bg-amber-400/10' : 'border-white/20 bg-[#12110f] hover:border-amber-400/50'}`}>
                {image ? <img src={image.url} alt="Your picture" className="h-16 w-16 shrink-0 rounded-xl bg-black/40 object-contain" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5"><Upload className="h-4 w-4 text-amber-300" /></span>}
                <span className="min-w-0 text-[13px]"><b className="block truncate font-semibold text-stone-100">{image ? image.file.name : 'Drop, browse or paste a picture'}</b><span className="text-[12px] text-stone-400">{image ? 'Choose another' : 'Only its colours are used. It never leaves your browser.'}</span></span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { takeImage(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            )}

            <div>
              <div className="mb-1.5 text-[12px] font-medium text-stone-300" id="style-label">Style</div>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-labelledby="style-label">
                {STYLES.map((s) => { const on = (active?.style ?? style) === s; return (
                  <button key={s} type="button" role="radio" aria-checked={on} onClick={() => { setStyle(s); if (active && active.style !== s) { setReady(false); change({ style: s }); } }} className={`cursor-pointer rounded-xl border px-2 py-1.5 text-[12px] font-medium ${on ? 'border-amber-400/80 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-[#141310] text-stone-300 hover:border-amber-300/40'}`}>{s}</button>
                ); })}
              </div>
            </div>

            {active && (
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-stone-300">Colours</div>
                <div className="grid grid-cols-7 gap-1.5">
                  {SWATCHES.map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer flex-col items-center gap-1 text-[10px] text-stone-400">
                      <input type="color" value={active.palette[key]} onChange={(e) => change({ palette: { ...active.palette, [key]: e.target.value } })} className="h-8 w-full cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5" aria-label={`${label} colour`} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-auto space-y-2">
              <GenerateButton title="Make character" subtitle="Free, made in your browser" onClick={make} disabled={Boolean(busy)} />
              <button type="button" onClick={surprise} disabled={Boolean(busy)} className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/12 bg-[#1a1916] py-2 text-[13px] font-medium text-stone-200 hover:border-amber-400/50 disabled:opacity-50"><Dices className="h-4 w-4 text-amber-400" />Surprise me</button>
            </div>
          </section>

          {/* view */}
          <section className="flex h-[440px] flex-col lg:col-span-4 lg:h-auto lg:min-h-[600px]" aria-label="Character preview">
            <CharacterViewport character={project} activeAnimation={animation} onCharacterHandleReady={onHandle} />
          </section>

          {/* animate + download */}
          <section className="ab-panel flex flex-col gap-3.5 rounded-[20px] p-4 lg:col-span-4" aria-label="Animate and download">
            <div className="flex items-center justify-between gap-2">
              {active
                ? <input value={active.name} maxLength={32} onChange={(e) => change({ name: e.target.value })} aria-label="Character name" className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent font-display text-lg font-bold text-stone-50 hover:border-white/15 focus:border-amber-400/60 focus:outline-none" />
                : <h2 className="font-display text-lg font-bold text-stone-50">BenchBot</h2>}
              <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">Free</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {ANIMATION_LIBRARY.map((a) => { const on = animation === a.id; return (
                <button key={a.id} type="button" aria-pressed={on} onClick={() => setAnimation(a.id)} className={`cursor-pointer rounded-xl border p-1 text-center ${on ? 'border-amber-400/80 bg-amber-400/15' : 'border-white/10 bg-[#141310] hover:border-amber-300/40'}`}>
                  <span className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-black/35">{thumbs[a.id] ? <img src={thumbs[a.id]} alt="" className="h-full w-full object-contain" /> : <Bot className="h-4 w-4 text-stone-600" />}</span>
                  <span className={`block pt-0.5 text-[11px] font-medium ${on ? 'text-amber-200' : 'text-stone-300'}`}>{a.label}</span>
                </button>
              ); })}
            </div>
            {!downloadable && <p className="-mt-1 text-[12px] text-amber-200/90">{animationLabel} is preview only. Sprites and GIFs come with idle, walk and run.</p>}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-stone-300" id="px-label">Pixel sprite size</span>
              <div className="flex gap-1" role="radiogroup" aria-labelledby="px-label">
                {PIXEL_SIZES.map((n) => <button key={n} type="button" role="radio" aria-checked={pixelSize === n} onClick={() => setPixelSize(n)} className={`font-mono-tabular cursor-pointer rounded-lg border px-2.5 py-1 text-[12px] ${pixelSize === n ? 'border-amber-400/80 bg-amber-400/15 text-amber-100' : 'border-white/10 text-stone-400 hover:text-stone-200'}`}>{n}</button>)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {downloads.map((d) => (
                <button key={d.key} type="button" className={tile} disabled={!ready || Boolean(busy) || d.off} onClick={() => save(d.key, d.run)}>
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-stone-100"><span className="text-amber-400">{d.icon}</span>{busy === d.key ? 'Making…' : d.title}</span>
                  <span className="mt-0.5 block text-[11px] text-stone-400">{d.note}</span>
                </button>
              ))}
            </div>
            <button type="button" disabled={!ready || Boolean(busy)} onClick={() => save('zip', everything)} className="ab-amber-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-2.5 text-[14px] font-bold disabled:cursor-not-allowed disabled:opacity-50">
              {busy === 'zip' ? <><FileArchive className="h-4 w-4 animate-pulse" />Packing…</> : <><Download className="h-4 w-4" />Download everything (ZIP)</>}
            </button>
            <div aria-live="polite">
              {message && (
                <div className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-[12px] ${message.bad ? 'border-red-400/40 bg-red-500/15 text-red-200' : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'}`}>
                  <span className="flex min-w-0 gap-1.5 break-words">{message.bad ? <AlertCircle className="h-4 w-4 shrink-0" /> : <Check className="h-4 w-4 shrink-0" />}{message.text}</span>
                  <button type="button" aria-label="Dismiss" onClick={() => setMessage(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
                </div>
              )}
            </div>

            <div className="mt-auto">
              <div className="mb-1.5 text-[12px] font-medium text-stone-300">Your characters</div>
              <div className="flex flex-wrap gap-1.5">
                {[{ id: BENCHBOT_ID, name: 'BenchBot', palette: null }, ...saved].map((c) => (
                  <span key={c.id} className={`inline-flex items-center rounded-full border text-[12px] ${c.id === activeId ? 'border-amber-400/80 bg-amber-400/15 text-amber-100' : 'border-white/12 bg-[#171613] text-stone-300'}`}>
                    <button type="button" onClick={() => pick(c.id)} className="flex cursor-pointer items-center gap-1.5 py-1.5 pl-2.5 pr-2.5">
                      {c.palette ? <i className="h-3 w-3 rounded-full border border-white/30" style={{ background: `linear-gradient(135deg, ${c.palette.primaryOutfit} 50%, ${c.palette.accent} 50%)` }} /> : <Bot className="h-3.5 w-3.5 text-amber-400" />}
                      <span className="max-w-[120px] truncate">{c.name || 'Unnamed'}</span>
                    </button>
                    {c.palette && <button type="button" onClick={() => remove(c.id)} aria-label={`Delete ${c.name}`} className="cursor-pointer py-1.5 pr-2.5 text-stone-500 hover:text-red-300"><Trash2 className="h-3 w-3" /></button>}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
