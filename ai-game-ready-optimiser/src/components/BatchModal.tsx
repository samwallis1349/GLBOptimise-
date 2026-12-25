import { useRef, useState } from 'react';
import { Check, Download, FolderUp, Lock, Play, X } from 'lucide-react';
import type { BatchItemResult, TargetPreset } from '../types/optimiser';
import { formatBytes, formatCompactNumber } from '../shared/config/presets';
import { disposeObject3D, loadModelFromFiles } from '../shared/glb/loaderAndAnalyser';
import { runAutoOptimisePipeline } from '../tools/ai-optimiser/pipeline';
import { downloadBatchResultsZip } from '../tools/ai-optimiser/exporters';

interface BatchModalProps {
  open: boolean;
  onClose: () => void;
  preset: TargetPreset;
  isFullAccess: boolean;
  onRequestUpgrade: () => void;
}

export function BatchModal({
  open,
  onClose,
  preset,
  isFullAccess,
  onRequestUpgrade,
}: BatchModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<BatchItemResult[]>([]);
  const [running, setRunning] = useState(false);

  if (!open) return null;

  const handleSelectFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const valid = Array.from(fileList).filter((f) =>
      /\.(glb|gltf|fbx|obj|stl|zip)$/i.test(f.name),
    );
    setFiles(valid);
    setResults(
      valid.map((f, i) => ({
        id: `${f.name}-${i}`,
        fileName: f.name,
        status: 'pending',
        beforeBytes: f.size,
        afterBytes: 0,
        beforeTris: 0,
        afterTris: 0,
        qualityScore: 0,
        metTarget: false,
      })),
    );
  };

  const handleRunBatch = async () => {
    if (!isFullAccess) {
      onRequestUpgrade();
      return;
    }
    if (files.length === 0 || running) return;
    setRunning(true);

    const nextResults = [...results];
    for (let i = 0; i < files.length; i++) {
      nextResults[i] = { ...nextResults[i], status: 'processing' };
      setResults([...nextResults]);
      try {
        const loaded = await loadModelFromFiles([files[i]]);
        const run = await runAutoOptimisePipeline(loaded, {
          preset,
          keepAnimations: true,
          keepRig: true,
          generateLods: false,
          lockedOffSteps: new Set(),
          onProgress: () => {},
        });
        nextResults[i] = {
          ...nextResults[i],
          status: 'done',
          beforeBytes: loaded.stats.fileSizeBytes,
          afterBytes: run.bestCandidate.stats.fileSizeBytes,
          beforeTris: loaded.stats.triangles,
          afterTris: run.bestCandidate.stats.triangles,
          qualityScore: run.bestCandidate.quality.score,
          metTarget: run.bestCandidate.meetsAllTargets,
          glbBytes: run.bestCandidate.glbBytes,
        };
        disposeObject3D(loaded.scene);
        run.history.forEach((h) => disposeObject3D(h.scene));
      } catch (err) {
        nextResults[i] = {
          ...nextResults[i],
          status: 'error',
          error: err instanceof Error ? err.message : 'Failed to process file',
        };
      }
      setResults([...nextResults]);
    }
    setRunning(false);
  };

  const completedCount = results.filter((r) => r.status === 'done').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ab-backdrop)] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--ab-border)]">
          <div>
            <h2 id="batch-modal-title" className="text-lg font-bold text-[var(--ab-ink)]">
              Batch-optimise a folder
            </h2>
            <p className="text-xs text-[var(--ab-ink-2)] mt-0.5">
              Preset: {preset.name} ({preset.shortLabel}) · Exports optimised ZIP + CSV report
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 flex items-center justify-center rounded-lg text-[var(--ab-ink-2)] hover:bg-[var(--ab-surface-subtle)]"
            aria-label="Close batch optimiser"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {!isFullAccess && (
            <div className="rounded-xl bg-[var(--ab-warn-bg)] border border-[var(--ab-warn-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-[var(--ab-warn-ink)]">
                <Lock className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  Batch folder processing is included with <strong>Full Access</strong> or{' '}
                  <strong>Lifetime</strong>. Unlock below to run multi-file exports.
                </span>
              </div>
              <button
                type="button"
                onClick={onRequestUpgrade}
                className="px-4 py-2 min-h-[44px] rounded-lg bg-[var(--ab-accent)] hover:bg-[var(--ab-accent-hover)] text-[var(--ab-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Unlock Full Access
              </button>
            </div>
          )}

          <div
            onClick={() => inputRef.current?.click()}
            className="rounded-xl border-2 border-dashed border-[var(--ab-border-strong)] bg-[var(--ab-surface-subtle)] hover:border-[var(--ab-accent-border)] hover:bg-[var(--ab-accent-soft)] p-6 text-center transition-colors cursor-pointer"
          >
            <FolderUp className="w-6 h-6 mx-auto text-[var(--ab-ink-muted)] mb-2" />
            <p className="text-sm font-medium text-[var(--ab-ink)]">
              Select multiple 3D files (GLB, glTF, FBX, OBJ, STL, ZIP)
            </p>
            <p className="text-xs text-[var(--ab-ink-2)] mt-1">
              All files are processed locally in your browser. Nothing is uploaded.
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".glb,.gltf,.fbx,.obj,.stl,.zip"
              className="hidden"
              onChange={(e) => handleSelectFiles(e.target.files)}
            />
          </div>

          {results.length > 0 && (
            <div className="border border-[var(--ab-border)] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--ab-surface-subtle)] text-[var(--ab-ink-2)] border-b border-[var(--ab-border)]">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">File</th>
                    <th className="py-2.5 px-3 font-medium text-right">Size</th>
                    <th className="py-2.5 px-3 font-medium text-right">Tris</th>
                    <th className="py-2.5 px-3 font-medium text-right">Quality</th>
                    <th className="py-2.5 px-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ab-divider)] tabular-nums">
                  {results.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-3 font-medium text-[var(--ab-ink)] truncate max-w-[180px]">
                        {item.fileName}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--ab-ink-2)] font-mono">
                        {item.status === 'done'
                          ? `${formatBytes(item.beforeBytes)} → ${formatBytes(item.afterBytes)}`
                          : formatBytes(item.beforeBytes)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--ab-ink-2)] font-mono">
                        {item.status === 'done' ? formatCompactNumber(item.afterTris) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--ab-ink-2)] font-mono">
                        {item.status === 'done' ? `${item.qualityScore}/100` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 text-[var(--ab-ok-ink)] font-medium">
                            <Check className="w-3.5 h-3.5" /> Done
                          </span>
                        )}
                        {item.status === 'processing' && (
                          <span className="text-[var(--ab-warn-ink)] font-medium">Optimising…</span>
                        )}
                        {item.status === 'pending' && (
                          <span className="text-[var(--ab-ink-muted)]">Queued</span>
                        )}
                        {item.status === 'error' && (
                          <span className="text-[var(--ab-err-ink)]" title={item.error}>
                            Error
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleRunBatch}
              disabled={files.length === 0 || running}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[var(--ab-accent)] hover:bg-[var(--ab-accent-hover)] disabled:opacity-50 text-[var(--ab-accent-ink)] text-sm font-semibold transition-colors"
            >
              <Play className="w-4 h-4" />
              {running ? 'Running batch…' : `Run on ${files.length} file${files.length === 1 ? '' : 's'}`}
            </button>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={() => downloadBatchResultsZip(results, preset)}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[var(--ab-ok-bg)] hover:bg-[var(--ab-ok-bg-hover)] border border-[var(--ab-ok-border)] text-[var(--ab-ok-ink)] text-sm font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                Download ZIP + CSV ({completedCount})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
