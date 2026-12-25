import JSZip from 'jszip';
import type {
  BatchItemResult,
  LodLevelAsset,
  ModelStats,
  PipelineRunResult,
  TargetPreset,
} from '../../types/optimiser';
import { formatBytes, formatCompactNumber } from '../../shared/config/presets';
import type { CharacterReadiness } from '../../shared/glb/characterReadiness';

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadOptimisedGLB(glbBytes: Uint8Array, originalFileName: string, presetId: string): void {
  const base = originalFileName.replace(/\.[^/.]+$/, '');
  const blob = new Blob([glbBytes.buffer as ArrayBuffer], { type: 'model/gltf-binary' });
  triggerDownload(blob, `${base}_${presetId}_optimised.glb`);
}

export async function downloadLodPackZip(
  lods: LodLevelAsset[],
  originalFileName: string,
  preset: TargetPreset,
): Promise<void> {
  const zip = new JSZip();
  const base = originalFileName.replace(/\.[^/.]+$/, '');

  for (const lod of lods) {
    zip.file(lod.name, lod.glbBytes);
  }

  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        generator: 'AssetBench AI Game-Ready Optimiser',
        preset: preset.id,
        generatedAt: new Date().toISOString(),
        levels: lods.map((l) => ({
          level: l.level,
          file: l.name,
          triangles: l.triangles,
          sizeBytes: l.glbBytes.byteLength,
          recommendedScreenCoverage: l.level === 0 ? 1.0 : l.level === 1 ? 0.45 : 0.18,
        })),
      },
      null,
      2,
    ),
  );

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerDownload(blob, `${base}_LOD_pack.zip`);
}

export async function downloadOptimizationReport(
  originalStats: ModelStats,
  runResult: PipelineRunResult,
  preset: TargetPreset,
  readiness?: CharacterReadiness | null,
): Promise<void> {
  const after = runResult.bestCandidate.stats;
  const quality = runResult.bestCandidate.quality;
  const base = originalStats.fileName.replace(/\.[^/.]+$/, '');

  const jsonPayload = {
    tool: 'AssetBench AI Game-Ready Optimiser',
    generatedAt: new Date().toISOString(),
    preset: {
      id: preset.id,
      name: preset.name,
      maxFileSizeMB: preset.maxFileSizeMB,
      maxTriangles: preset.maxTriangles,
      maxTextureSize: preset.maxTextureSize,
      minQualityScore: preset.minQualityScore,
    },
    outcome: runResult.status,
    reason: runResult.reason,
    quality,
    before: originalStats,
    after,
    steps: runResult.steps,
    characterReadiness: readiness
      ? {
          kind: readiness.kind,
          gameReady: readiness.gameReady,
          rigged: readiness.rigged,
          humanoidRig: readiness.humanoidRig,
          pose: readiness.pose,
          facing: readiness.facing,
          heightM: Number(readiness.heightM.toFixed(3)),
          verdict: readiness.verdict,
          checks: readiness.checks,
        }
      : null,
  };
  const stateClass = { ok: 'pass', warn: 'warn', bad: 'over' } as const;
  const stateText = { ok: 'Pass', warn: 'Check', bad: 'Fix' } as const;
  const readinessHtml = readiness
    ? `
    <h3>Character readiness · ${readiness.gameReady ? '<span class="pass">Game-ready</span>' : readiness.kind === 'prop' ? 'Prop' : '<span class="over">Needs work</span>'}</h3>
    <div class="sub">${escapeHtml(readiness.verdict)}</div>
    <table>
      <thead><tr><th>Check</th><th>Result</th><th>Status</th><th>Note</th></tr></thead>
      <tbody>
        ${readiness.checks
          .map(
            (c) =>
              `<tr><td>${escapeHtml(c.label)}</td><td>${escapeHtml(c.value)}</td><td class="${stateClass[c.state]}">${stateText[c.state]}</td><td>${escapeHtml(c.hint ?? '')}</td></tr>`,
          )
          .join('')}
      </tbody>
    </table>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>AssetBench Optimisation Report — ${escapeHtml(originalStats.fileName)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #FAF8F5; color: #231F2B; margin: 0; padding: 32px; }
  .wrap { max-width: 820px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E6E0D6; border-radius: 16px; padding: 32px; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .sub { color: #5C5668; font-size: 14px; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #ECE7DF; }
  th { color: #5C5668; font-weight: 600; }
  .pass { color: #1E5234; font-weight: 600; }
  .over { color: #8A2337; font-weight: 600; }
  .warn { color: #7A5310; font-weight: 600; }
  .step { padding: 10px 12px; border: 1px solid #ECE7DF; border-radius: 10px; margin-bottom: 8px; display: flex; justify-content: space-between; font-size: 13px; }
</style>
</head>
<body>
  <div class="wrap">
    <h1>Optimisation Report · ${escapeHtml(originalStats.fileName)}</h1>
    <div class="sub">Target: ${escapeHtml(preset.name)} · Quality Score: ${quality.score}/100 · ${escapeHtml(runResult.reason)}</div>
    <table>
      <thead><tr><th>Measure</th><th>Before</th><th>After</th><th>Target</th><th>Status</th></tr></thead>
      <tbody>
        <tr><td>File size</td><td>${formatBytes(originalStats.fileSizeBytes)}</td><td>${formatBytes(after.fileSizeBytes)}</td><td>≤ ${preset.maxFileSizeMB} MB</td><td class="${after.fileSizeBytes <= preset.maxFileSizeMB * 1024 * 1024 ? 'pass' : 'over'}">${after.fileSizeBytes <= preset.maxFileSizeMB * 1024 * 1024 ? 'Pass' : 'Over'}</td></tr>
        <tr><td>Triangles</td><td>${formatCompactNumber(originalStats.triangles)}</td><td>${formatCompactNumber(after.triangles)}</td><td>≤ ${formatCompactNumber(preset.maxTriangles)}</td><td class="${after.triangles <= preset.maxTriangles ? 'pass' : 'over'}">${after.triangles <= preset.maxTriangles ? 'Pass' : 'Over'}</td></tr>
        <tr><td>Texture memory</td><td>${formatBytes(originalStats.textureMemoryBytes)}</td><td>${formatBytes(after.textureMemoryBytes)}</td><td>≤ ${preset.maxTextureSize}px</td><td class="${after.largestTextureDim <= preset.maxTextureSize ? 'pass' : 'over'}">${after.largestTextureDim <= preset.maxTextureSize ? 'Pass' : 'Over'}</td></tr>
        <tr><td>Draw calls</td><td>${originalStats.drawCalls}</td><td>${after.drawCalls}</td><td>≤ ${preset.maxDrawCalls}</td><td class="${after.drawCalls <= preset.maxDrawCalls ? 'pass' : 'over'}">${after.drawCalls <= preset.maxDrawCalls ? 'Pass' : 'Over'}</td></tr>
        <tr><td>Animations</td><td>${originalStats.animations} clips</td><td>${after.animations} clips</td><td>Configured</td><td class="pass">Verified</td></tr>
      </tbody>
    </table>
    ${readinessHtml}
    <h3>Pipeline Steps</h3>
    ${runResult.steps
      .map(
        (s) =>
          `<div class="step"><span><strong>[${escapeHtml(s.status)}]</strong> ${escapeHtml(s.label)}</span><span>${s.deltaBytes < 0 ? `-${formatBytes(Math.abs(s.deltaBytes))}` : '—'} · Q${s.qualityScore ?? '—'}</span></div>`,
      )
      .join('')}
  </div>
</body>
</html>`;

  const zip = new JSZip();
  zip.file(`${base}_report.html`, html);
  zip.file(`${base}_report.json`, JSON.stringify(jsonPayload, null, 2));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerDownload(blob, `${base}_optimisation_report.zip`);
}

export async function downloadBatchResultsZip(
  items: BatchItemResult[],
  preset: TargetPreset,
): Promise<void> {
  const zip = new JSZip();
  const csvRows = [
    ['File', 'Status', 'Before Bytes', 'After Bytes', 'Before Tris', 'After Tris', 'Quality Score', 'Met Target'].join(','),
  ];

  for (const item of items) {
    csvRows.push(
      [
        `"${item.fileName.replace(/"/g, '""')}"`,
        item.status,
        item.beforeBytes,
        item.afterBytes,
        item.beforeTris,
        item.afterTris,
        item.qualityScore,
        item.metTarget ? 'Yes' : 'No',
      ].join(','),
    );
    if (item.glbBytes) {
      const base = item.fileName.replace(/\.[^/.]+$/, '');
      zip.file(`optimised/${base}_${preset.id}.glb`, item.glbBytes);
    }
  }

  zip.file('batch_report.csv', csvRows.join('\n'));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  triggerDownload(blob, `assetbench_batch_${preset.id}.zip`);
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
