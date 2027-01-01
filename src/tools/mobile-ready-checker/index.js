import './mobile-ready-checker.css';
import { FixPlan } from '../../shared/components/FixPlan.js';

/**
 * Mobile Ready Checker is a self-contained page (public/tools/mobile-ready-checker/),
 * framed like Alpha Cutout. The frame grows to fit the page, which posts its
 * height; its "fix with" links may navigate this tab to the matching tool.
 *
 * Function Pipeline Bridge: when the user triggers the hybrid Function Pipeline
 * inside the iframe (Model In → Reduce → Auto-Rig → Multi-IDE Export), this
 * host runs our bundled glTF-Transform / Meshopt / KTX2 / JSZip engine in
 * pipelineBridge.js and streams progress + binary outputs back to the frame.
 */
export function mount(container) {
  const page = document.createElement('section');
  page.className = 'tool-column mobile-ready-page'; // 22 Nov: the content column, as a card like every tool
  page.innerHTML = '<iframe class="mobile-ready-frame" src="/tools/mobile-ready-checker/index.html" title="Mobile Poly Budget Checker" sandbox="allow-scripts allow-same-origin allow-downloads allow-top-navigation-by-user-activation" allow="clipboard-write" loading="eager"></iframe>';
  const frame = page.querySelector('iframe');
  let alive = true;

  const postToFrame = (msg, transfer = []) => {
    if (!alive || !frame.contentWindow) return;
    frame.contentWindow.postMessage(msg, '*', transfer);
  };

  const onMessage = async (event) => {
    if (event.source !== frame.contentWindow) return;
    // ✨ a check finished (or the target changed): its fix plan under the frame
    if (event.data?.type === 'assetbench:check') {
      page.querySelector('.fix-plan')?.remove();
      const { target, score, problems } = event.data;
      page.append(FixPlan({ tool: 'mobile-ready-checker', target: String(target ?? ''), score, problems: Array.isArray(problems) ? problems : [] }));
      return;
    }
    if (event.data?.type === 'assetbench:run-pipeline') {
      const { requestId, buffer, filename, options } = event.data;
      try {
        const { runFunctionPipeline } = await import('./pipelineBridge.js');
        const result = await runFunctionPipeline({
          buffer,
          filename,
          options,
          onProgress: (prog) => postToFrame({ type: 'assetbench:pipeline-progress', requestId, ...prog }),
        });
        const transfer = [];
        if (result.primaryBuffer instanceof ArrayBuffer) transfer.push(result.primaryBuffer);
        if (result.zipBuffer instanceof ArrayBuffer) transfer.push(result.zipBuffer);
        postToFrame(
          {
            type: 'assetbench:pipeline-result',
            requestId,
            ok: true,
            primaryBuffer: result.primaryBuffer,
            primaryFilename: result.primaryFilename,
            zipBuffer: result.zipBuffer,
            zipFilename: result.zipFilename,
            summary: result.summary,
          },
          transfer
        );
      } catch (err) {
        console.error('[FunctionPipeline]', err);
        postToFrame({
          type: 'assetbench:pipeline-result',
          requestId,
          ok: false,
          error: err?.message || 'Pipeline failed unexpectedly.',
        });
      }
      return;
    }
    if (event.data?.type === 'assetbench:run-optimise-glb') {
      const { requestId, buffer, filename, presetId, advancedOverrides } = event.data;
      try {
        const [{ analyseGlb }, { optimiseModel }, { default: JSZip }] = await Promise.all([
          import('../optimise-glb/glb/analyse.js'),
          import('../optimise-glb/glb/optimise.js'),
          import('jszip'),
        ]);
        const safeName = filename || 'model.glb';
        postToFrame({ type: 'assetbench:optimise-progress', requestId, text: 'Analysing GLB…' });
        const originalAnalysis = await analyseGlb(buffer, { filename: safeName, bytes: buffer.byteLength });
        const res = await optimiseModel({
          originalBuffer: buffer,
          originalAnalysis,
          presetId: presetId || 'environment',
          advancedOverrides: advancedOverrides || null,
          onProgress: (text) => postToFrame({ type: 'assetbench:optimise-progress', requestId, text }),
          onStage: (id, status, summary) => postToFrame({ type: 'assetbench:optimise-stage', requestId, id, status, summary }),
        });
        const outBuf = res.buffer;
        if (!res.success || !outBuf) {
          const failMsg = res.validation?.checks?.find((c) => c.status === 'FAIL')?.message || res.error || 'Optimisation failed validation.';
          postToFrame({
            type: 'assetbench:optimise-result',
            requestId,
            ok: false,
            error: failMsg,
          });
          return;
        }
        const base = safeName.replace(/\.glb$/i, '');
        const outName = `${base}_optimised.glb`;
        let packBuffer = null;
        let packFilename = null;
        if (res.lods && res.lods.length > 0) {
          const zip = new JSZip();
          zip.file(outName, outBuf);
          for (const lod of res.lods) zip.file(lod.filename, lod.buffer);
          zip.file(
            `${base}_performance-report.json`,
            JSON.stringify(
              {
                model: safeName,
                preset: presetId || 'environment',
                performanceBefore: originalAnalysis.performance ?? null,
                performanceAfter: res.analysis?.performance ?? res.performanceAfter ?? null,
                lods: res.lods.map(({ level, ratio, triangles, bytes, filename: fn }) => ({ level, ratio, triangles, bytes, filename: fn })),
                report: res.report ?? null,
              },
              null,
              2
            )
          );
          const blob = await zip.generateAsync({ type: 'blob' });
          packBuffer = await blob.arrayBuffer();
          packFilename = `${base}_modular_pack.zip`;
        }
        const transfer = [outBuf];
        if (packBuffer) transfer.push(packBuffer);
        postToFrame(
          {
            type: 'assetbench:optimise-result',
            requestId,
            ok: true,
            optimisedBuffer: outBuf,
            optimisedFilename: outName,
            packBuffer,
            packFilename,
            bytesBefore: buffer.byteLength,
            bytesAfter: outBuf.byteLength,
            trisBefore: originalAnalysis.geometry.triangleCount,
            trisAfter: res.analysis?.geometry?.triangleCount ?? originalAnalysis.geometry.triangleCount,
            lodCount: res.lods?.length ?? 0,
            readiness: (res.analysis?.performance ?? res.performanceAfter)?.readiness ?? null,
            warnings: res.report?.warnings ?? [],
          },
          transfer
        );
      } catch (err) {
        console.error('[CompactOptimiseGLB]', err);
        postToFrame({
          type: 'assetbench:optimise-result',
          requestId,
          ok: false,
          error: err?.message || 'GLB optimisation failed.',
        });
      }
      return;
    }
    if (event.data?.type !== 'assetbench:height') return;
    const height = Number(event.data.height);
    if (height > 0) frame.style.height = `${Math.ceil(height)}px`;
  };
  window.addEventListener('message', onMessage);

  container.replaceChildren(page);
  return () => {
    alive = false;
    window.removeEventListener('message', onMessage);
    page.remove();
  };
}
