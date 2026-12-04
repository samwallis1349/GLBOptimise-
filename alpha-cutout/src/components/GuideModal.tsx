import React, { useState } from 'react';
import { X } from 'lucide-react';

interface GuideModalProps {
  onClose: () => void;
}

const STEPS = [
  {
    title: '1. Load into SpriteSheet Forge',
    body: 'Drop any sprite sheet or merch graphic onto the stage, paste with Ctrl+V, click Upload Image, or pick a built-in Asset Bench sample.',
  },
  {
    title: '2. Key & Refine Edges',
    body: 'Click directly on the background to sample its color (Shift+Click to add multiple swatches). Dial in Tolerance, Softness, Spill removal, and Choke.',
  },
  {
    title: '3. Touch Up & Slice Frames',
    body: 'Switch to Erase or Keep brushes for pixel-exact manual masks, then cut sprites automatically via Auto Islands or a Uniform Grid.',
  },
  {
    title: '4. Inspect & Export Local Bundles',
    body: 'Step through cut frames in the circular Lens, proof edges in Apparel mode, and download transparent PNGs, packed sheets, JSON atlases, or a .ZIP bundle.',
  },
];

export const GuideModal: React.FC<GuideModalProps> = ({ onClose }) => {
  const [step, setStep] = useState(0);
  const current = STEPS[step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SpriteSheet Forge Quick Guide"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] rounded-xl bg-[#0B0F17] border border-[#F44D4D]/75 shadow-[0_20px_60px_rgba(0,0,0,0.85)] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] font-bold tracking-[0.14em] text-[#F44D4D]">
            GUIDE · STEP {step + 1} / {STEPS.length}
          </span>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {STEPS.map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-1.5 rounded-full transition-colors ${
                    i === step ? 'bg-[#F44D4D]' : 'bg-[#333D52]'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close guide"
              className="p-1 rounded-md border border-[#273044] text-[#9AA5B8] hover:text-white hover:border-[#F44D4D] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="font-display text-base font-bold text-white">{current.title}</h3>
          <p className="text-xs leading-relaxed text-[#A3AFC4]">{current.body}</p>
        </div>

        <div className="pt-3 border-t border-[#1E2535] flex items-center justify-between">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="px-3 py-1.5 rounded-lg border border-[#273044] text-xs font-medium text-[#A3AFC4] hover:text-white disabled:opacity-30 cursor-pointer"
          >
            Back
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="px-4 py-1.5 rounded-lg bg-[#F44D4D] hover:bg-[#FF5E5E] text-white text-xs font-semibold cursor-pointer"
            >
              Next Step
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-[#241D11] border border-[#D49B2A] text-[#F5C14E] text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
