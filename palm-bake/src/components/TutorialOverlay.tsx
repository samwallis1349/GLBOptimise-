import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { DockTab } from '../types/baker';

/**
 * 20 Nov (user: "simplify and make a small tutorial"): five short steps, shown on the first visit and from the ? in
 * the top bar. Each step opens the dock tab it talks about, so the controls it names are on screen.
 */
const STEPS: { tab: DockTab; title: string; text: string }[] = [
  {
    tab: 'files',
    title: 'Your character',
    text: 'The AssetBench Robot is loaded to start you off. Drop your own rigged GLB anywhere on the screen, or pick one in Character.',
  },
  {
    tab: 'files',
    title: 'Add or dual-wield weapons',
    text: 'Pick a website weapon, starter prop, or upload your own GLB. Click the Dual button on any weapon to duplicate it into both hands.',
  },
  {
    tab: 'transform',
    title: 'Line it up',
    text: 'Drag the gizmo in the 3D view (W move, E rotate, R scale) or choose a grip preset until the hand closes round it.',
  },
  {
    tab: 'preview',
    title: 'Preview it baked',
    text: 'Preview bakes the character and its props into one model, so you see the prop move exactly with the hand in every clip.',
  },
  {
    tab: 'export',
    title: 'Export',
    text: 'Export GLB downloads the baked character with every animation. The prop is part of the rig, ready for your engine.',
  },
];

interface TutorialOverlayProps {
  open: boolean;
  onClose: () => void;
  onShowTab: (tab: DockTab) => void;
}

export function TutorialOverlay({ open, onClose, onShowTab }: TutorialOverlayProps) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  useEffect(() => {
    if (open) onShowTab(STEPS[step].tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;

  return (
    <div className="fixed left-1/2 top-[72px] z-40 w-[min(420px,calc(100vw-24px))] -translate-x-1/2" role="dialog" aria-label="How to use Weapon Bake">
      <div className="rounded-2xl border border-amber-500/35 bg-[#111622]/97 p-4 shadow-2xl shadow-black/60">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 className="mt-1 font-display text-lg font-semibold text-white">{s.title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close the tutorial" className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{s.text}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-5 bg-amber-500 text-[#0b0e15]' : 'w-1.5 bg-white/20'}`} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep((v) => v - 1)} className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer">
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? onClose() : setStep((v) => v + 1))}
              className="rounded-lg bg-amber-500 text-[#0b0e15] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-400 cursor-pointer"
            >
              {last ? 'Got it' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
