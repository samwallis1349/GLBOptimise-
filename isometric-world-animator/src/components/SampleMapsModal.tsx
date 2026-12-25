import React from 'react';
import { Download, Upload, X } from 'lucide-react';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { SampleMapInfo } from '../types/animator';

interface SampleMapsModalProps {
  open: boolean;
  onClose: () => void;
  currentMapUrl: string;
  onSelectSample: (sample: SampleMapInfo) => void;
  onTriggerFileUpload: () => void;
}

export const SampleMapsModal: React.FC<SampleMapsModalProps> = ({
  open,
  onClose,
  currentMapUrl,
  onSelectSample,
  onTriggerFileUpload,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-[780px] bg-[#161613] border border-[#2F2E27] rounded shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="h-12 shrink-0 px-5 border-b border-[#272721] bg-[#131310] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#F4F3EE]">
            Load Isometric Map
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#8C897E] hover:text-[#F4F3EE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Upload Custom Artwork */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onTriggerFileUpload();
            }}
            className="w-full py-4 px-4 rounded border border-dashed border-[#3B392F] hover:border-[#D99B26] bg-[#12120F] hover:bg-[#191813] flex items-center justify-center gap-3 transition-colors cursor-pointer"
          >
            <Upload className="w-5 h-5 text-[#F0B94B]" />
            <div className="text-left">
              <div className="text-[13px] font-semibold text-[#F4F3EE]">
                Upload Your Own Isometric Map
              </div>
              <div className="text-[11.5px] text-[#8B887D]">
                PNG, JPG, or WebP — preserves exact original resolution and crisp geometry
              </div>
            </div>
          </button>

          {/* Built-in Sample Worlds */}
          <div className="space-y-2.5">
            <div className="text-[12px] font-medium text-[#A8A59A]">
              Sample Worlds
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SAMPLE_MAPS.map((sample) => {
                const isActive = currentMapUrl === sample.url;
                return (
                  <div
                    key={sample.id}
                    className={`group rounded border overflow-hidden transition-colors bg-[#12120F] flex flex-col ${
                      isActive
                        ? 'border-[#D99B26]'
                        : 'border-[#272721] hover:border-[#49463A]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSample(sample);
                        onClose();
                      }}
                      className="text-left cursor-pointer flex-1"
                    >
                      <div className="aspect-video bg-[#1B1B17] overflow-hidden">
                        <img
                          src={sample.url}
                          alt={sample.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                      </div>
                      <div className="p-2.5 pb-1.5">
                        <div
                          className={`text-[12.5px] font-semibold ${
                            isActive ? 'text-[#F0B94B]' : 'text-[#F4F3EE]'
                          }`}
                        >
                          {sample.name}
                        </div>
                        <div className="text-[11px] text-[#807D72] mt-0.5 line-clamp-2">
                          {sample.subtitle}
                        </div>
                      </div>
                    </button>
                    <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSample(sample);
                          onClose();
                        }}
                        className="text-[11px] font-medium text-[#F0B94B] hover:underline cursor-pointer"
                      >
                        Load into Viewport
                      </button>
                      <a
                        href={sample.url}
                        download={`${sample.id}.jpg`}
                        className="text-[11px] text-[#9E9B90] hover:text-[#F4F3EE] flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        Download JPG
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
