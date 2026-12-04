import React from 'react';
import { X } from 'lucide-react';
import { AssetBenchLogo } from './AssetBenchLogo';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#060a13]/82 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#0d1628] border border-[#94a3b8]/[0.2] shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#94a3b8]/[0.14] bg-[#0a1120] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <AssetBenchLogo size="sm" />
            <div>
              <h2 className="text-[14px] font-bold uppercase tracking-wide text-[#e6edf7]">
                Asset Bench · RetopoLab Guide
              </h2>
              <p className="text-[11px] text-[#a5b4c8]">
                100% browser-local WebAssembly quad remeshing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#111c31] transition-colors cursor-pointer"
            aria-label="Close guide modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-[12px] text-[#a5b4c8]">
          <section className="space-y-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#ef4444]">
              Local WASM Pipeline
            </h3>
            <p className="leading-relaxed">
              Powered by <span className="font-mono text-[#e6edf7]">@autoremesher/wasm</span> and{' '}
              <span className="font-mono text-[#e6edf7]">meshoptimizer</span> inside a dedicated Web
              Worker with UV-seam-locked regularization, optimal planar-convex quad pairing, and{' '}
              <span className="font-mono text-[#e6edf7]">three-mesh-bvh</span> surface deviation
              measurement.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#ef4444]">
              Game Budgets &amp; Previous / Post Selector
            </h3>
            <p className="leading-relaxed">
              Pick a popular game engine target (Mobile, Roblox/VR, Unity, Game Char, UE5, or AAA)
              or dial any <strong className="text-[#34d399]">Quads</strong> or{' '}
              <strong className="text-[#38bdf8]">Vertices</strong> count. Click the center square
              chooser to flip between <strong className="text-[#38bdf8]">Previous</strong> and{' '}
              <strong className="text-[#34d399]">Post</strong>, then export{' '}
              <span className="font-mono text-[#34d399]">.obj</span> for true quads or{' '}
              <span className="font-mono text-[#38bdf8]">.glb</span> for game engines.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#ef4444]">
              Viewport Shortcuts
            </h3>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              {[
                ['Tab', 'Toggle Previous / Post'],
                ['W', 'Wireframe Overlay'],
                ['G', 'Toggle Studio Grid'],
                ['F', 'Frame Model'],
                ['1 – 7', 'Switch Display Mode'],
                ['Esc', 'Close Modal / Drawer'],
              ].map(([key, label]) => (
                <div
                  key={key}
                  className="flex items-center justify-between px-2.5 py-1.5 bg-[#060a13] border border-[#94a3b8]/[0.14]"
                >
                  <span className="text-[#38bdf8] font-semibold">{key}</span>
                  <span className="text-[#a5b4c8] font-sans">{label}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
