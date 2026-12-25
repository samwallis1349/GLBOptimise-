import JSZip from 'jszip';
import { BakeSettings } from '../types/animator';
import { AnimatedGifEncoder } from './gifEncoder';
import { muxAnimatedWebP } from './webpMuxer';
import { RenderSnapshotState, WorldRenderer } from './WorldRenderer';

export interface BakeProgress {
  phase: 'rendering' | 'encoding' | 'packaging' | 'done' | 'cancelled';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  message: string;
}

export interface BakeResult {
  primaryBlob: Blob;
  primaryFilename: string;
  zipBlob: Blob;
  zipFilename: string;
  frameCount: number;
  width: number;
  height: number;
  durationSec: number;
  fps: number;
}

export function detectSupportedVideoMime(preferMp4: boolean): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = preferMp4
    ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=h264', 'video/mp4']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode frame as ${type}`));
      },
      type,
      quality
    );
  });
}

async function recordVideoFromFrames(
  frames: HTMLCanvasElement[],
  width: number,
  height: number,
  fps: number,
  mimeType: string,
  onTick: (i: number) => void,
  signal: AbortSignal
): Promise<Blob> {
  const recCanvas = document.createElement('canvas');
  recCanvas.width = width;
  recCanvas.height = height;
  const ctx = recCanvas.getContext('2d')!;

  const stream = recCanvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: Math.min(18_000_000, Math.max(2_500_000, width * height * 6)),
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
    recorder.onerror = () => reject(new Error('Video recording failed.'));
  });

  recorder.start();
  const frameMs = Math.max(16, Math.round(1000 / fps));

  for (let i = 0; i < frames.length; i++) {
    if (signal.aborted) {
      recorder.stop();
      throw new DOMException('Cancelled', 'AbortError');
    }
    ctx.drawImage(frames[i], 0, 0, width, height);
    onTick(i);
    await new Promise((r) => setTimeout(r, frameMs));
  }

  recorder.stop();
  return stopped;
}

export async function bakeWorldAnimation(
  worldRenderer: WorldRenderer,
  snapshot: RenderSnapshotState,
  settings: BakeSettings,
  mapName: string,
  onProgress: (p: BakeProgress) => void,
  signal: AbortSignal
): Promise<BakeResult> {
  const { width: baseW, height: baseH } = worldRenderer.getImageDimensions();
  // Cap maximum output dimension to safe browser GPU limits (4096px) while preserving exact scale ratio
  const maxDim = 4096;
  const desiredW = Math.round(baseW * settings.scale);
  const desiredH = Math.round(baseH * settings.scale);
  const clampRatio = Math.min(1, maxDim / Math.max(desiredW, desiredH));
  // Ensure even dimensions for video codecs
  const outW = Math.max(64, Math.floor((desiredW * clampRatio) / 2) * 2);
  const outH = Math.max(64, Math.floor((desiredH * clampRatio) / 2) * 2);

  const duration = snapshot.timeline.duration;
  const fps = settings.fps;
  const totalFrames = Math.max(4, Math.round(duration * fps));
  const safeBaseName =
    mapName.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() ||
    'isometric_world';

  const qualityFloat =
    settings.quality === 'production' ? 0.94 : settings.quality === 'balanced' ? 0.85 : 0.72;

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = outW;
  frameCanvas.height = outH;
  const frameCtx = frameCanvas.getContext('2d', { willReadFrequently: true })!;

  const zip = new JSZip();
  const needPngFrames =
    settings.format === 'png-sequence' ||
    settings.format === 'game-package' ||
    settings.includeFramesInZip;
  const needSpriteSheet =
    settings.format === 'sprite-sheet' ||
    settings.format === 'game-package' ||
    settings.includeSpriteSheetInZip;
  const needWebP = settings.format === 'webp' || settings.format === 'game-package';
  const needGif = settings.format === 'gif';
  const needVideo = settings.format === 'webm' || settings.format === 'mp4';

  // For GIF or SpriteSheet, cap individual frame resolution if 4x would exhaust browser memory
  const gifScale = needGif ? Math.min(1, 960 / Math.max(outW, outH)) : 1;
  const gifW = Math.max(64, Math.round(outW * gifScale));
  const gifH = Math.max(64, Math.round(outH * gifScale));
  const gifEncoder = needGif ? new AnimatedGifEncoder(gifW, gifH, fps) : null;
  const gifTmpCanvas = needGif ? document.createElement('canvas') : null;
  if (gifTmpCanvas) {
    gifTmpCanvas.width = gifW;
    gifTmpCanvas.height = gifH;
  }

  // Sprite sheet layout calculation (grid capped safely to max 4096px canvas)
  const cols = Math.ceil(Math.sqrt(totalFrames));
  const rows = Math.ceil(totalFrames / cols);
  const maxSheetDim = 4096;
  const cellScale = needSpriteSheet
    ? Math.min(1, maxSheetDim / Math.max(cols * outW, rows * outH))
    : 1;
  const cellW = Math.max(32, Math.floor(outW * cellScale));
  const cellH = Math.max(32, Math.floor(outH * cellScale));
  const spriteSheetCanvas = needSpriteSheet ? document.createElement('canvas') : null;
  const spriteSheetCtx = spriteSheetCanvas ? spriteSheetCanvas.getContext('2d')! : null;
  if (spriteSheetCanvas) {
    spriteSheetCanvas.width = cols * cellW;
    spriteSheetCanvas.height = rows * cellH;
  }

  const webpFrameBlobs: Blob[] = [];
  const videoFrames: HTMLCanvasElement[] = [];
  const framesFolder = needPngFrames ? zip.folder('frames') : null;

  // ================== STEP 1: DETERMINISTIC GPU FRAME RENDERING ==================
  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      throw new DOMException('Cancelled', 'AbortError');
    }

    const t = (i / totalFrames) * duration;
    worldRenderer.renderDeterministicFrameToCanvas(snapshot, t, outW, outH, frameCanvas);

    if (needWebP) {
      const wb = await canvasToBlob(frameCanvas, 'image/webp', qualityFloat);
      webpFrameBlobs.push(wb);
    }

    if (needGif && gifEncoder && gifTmpCanvas) {
      const gCtx = gifTmpCanvas.getContext('2d', { willReadFrequently: true })!;
      gCtx.drawImage(frameCanvas, 0, 0, gifW, gifH);
      gifEncoder.addFrame(gCtx.getImageData(0, 0, gifW, gifH));
    }

    if (needPngFrames && framesFolder) {
      const pngBlob = await canvasToBlob(frameCanvas, 'image/png');
      const padded = String(i + 1).padStart(4, '0');
      framesFolder.file(`frame_${padded}.png`, pngBlob);
    }

    if (needSpriteSheet && spriteSheetCtx) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      spriteSheetCtx.drawImage(frameCanvas, c * cellW, r * cellH, cellW, cellH);
    }

    if (needVideo) {
      const copy = document.createElement('canvas');
      copy.width = outW;
      copy.height = outH;
      copy.getContext('2d')!.drawImage(frameCanvas, 0, 0);
      videoFrames.push(copy);
    }

    onProgress({
      phase: 'rendering',
      currentFrame: i + 1,
      totalFrames,
      percent: Math.round(((i + 1) / totalFrames) * 68),
      message: `Rendering frame ${i + 1} of ${totalFrames} (${outW}×${outH})`,
    });

    // Yield to browser so UI stays 100% responsive and Cancel works immediately
    await yieldFrame();
  }

  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

  // ================== STEP 2: ENCODING PRIMARY ANIMATION ==================
  onProgress({
    phase: 'encoding',
    currentFrame: totalFrames,
    totalFrames,
    percent: 74,
    message: `Encoding ${settings.format.toUpperCase()} output...`,
  });
  await yieldFrame();

  let primaryBlob: Blob;
  let primaryFilename = `${safeBaseName}_animated.webp`;

  if (needWebP) {
    const webpBlob = await muxAnimatedWebP(webpFrameBlobs, outW, outH, fps);
    zip.file(`${safeBaseName}_animated.webp`, webpBlob);
    primaryBlob = webpBlob;
    primaryFilename = `${safeBaseName}_animated.webp`;
  } else if (needGif && gifEncoder) {
    const gifBlob = gifEncoder.finish();
    zip.file(`${safeBaseName}_animated.gif`, gifBlob);
    primaryBlob = gifBlob;
    primaryFilename = `${safeBaseName}_animated.gif`;
  } else if (needVideo) {
    const preferMp4 = settings.format === 'mp4';
    const mime = detectSupportedVideoMime(preferMp4) ?? detectSupportedVideoMime(false);
    if (!mime) {
      throw new Error('This browser does not support video MediaRecorder encoding. Try Animated WebP or GIF.');
    }
    const isMp4 = mime.includes('mp4');
    const videoBlob = await recordVideoFromFrames(
      videoFrames,
      outW,
      outH,
      fps,
      mime,
      (idx) => {
        onProgress({
          phase: 'encoding',
          currentFrame: idx + 1,
          totalFrames,
          percent: 72 + Math.round(((idx + 1) / totalFrames) * 18),
          message: `Encoding video stream (${idx + 1}/${totalFrames})...`,
        });
      },
      signal
    );
    const ext = isMp4 ? 'mp4' : 'webm';
    primaryFilename = `${safeBaseName}_animated.${ext}`;
    zip.file(primaryFilename, videoBlob);
    primaryBlob = videoBlob;
  } else if (settings.format === 'sprite-sheet' && spriteSheetCanvas) {
    const sheetBlob = await canvasToBlob(spriteSheetCanvas, 'image/png');
    primaryFilename = `${safeBaseName}_spritesheet.png`;
    primaryBlob = sheetBlob;
  } else {
    // png-sequence primary is the ZIP itself (assigned after packaging)
    primaryBlob = await canvasToBlob(frameCanvas, 'image/png');
    primaryFilename = `${safeBaseName}_frames.zip`;
  }

  // Add sprite sheet + atlas metadata JSON if requested
  if (needSpriteSheet && spriteSheetCanvas) {
    const sheetBlob = await canvasToBlob(spriteSheetCanvas, 'image/png');
    zip.file(`${safeBaseName}_spritesheet.png`, sheetBlob);
    zip.file(
      `${safeBaseName}_spritesheet.json`,
      JSON.stringify(
        {
          image: `${safeBaseName}_spritesheet.png`,
          frameWidth: cellW,
          frameHeight: cellH,
          columns: cols,
          rows,
          frameCount: totalFrames,
          fps,
          durationSec: duration,
          seamlessLoop: snapshot.timeline.seamlessLoop,
        },
        null,
        2
      )
    );
  }

  // Always include animation-settings.json if checked (default true)
  if (settings.includeSettingsJson || settings.format === 'game-package') {
    const enabledEffects = Object.values(snapshot.effects).filter((e) => e.enabled);
    const settingsPayload = {
      tool: 'AssetBench Isometric World Animator',
      exportedAt: new Date().toISOString(),
      mapName,
      output: {
        format: settings.format,
        width: outW,
        height: outH,
        scale: settings.scale,
        fps,
        durationSec: duration,
        frameCount: totalFrames,
        seamlessLoop: snapshot.timeline.seamlessLoop,
      },
      dayNight: snapshot.dayNight,
      timeline: snapshot.timeline,
      activeEffects: enabledEffects,
      patches: snapshot.patches,
      objects: (snapshot.objects || []).map((o) => ({
        id: o.id,
        name: o.name,
        u: o.u,
        v: o.v,
        scale: o.scale,
        pitchCorrection: o.pitchCorrection,
        rotationDeg: o.rotationDeg,
        flipX: o.flipX,
        depthLayer: o.depthLayer,
        detectedAngleDeg: o.detectedAngleDeg,
        animatedGif: Boolean(o.isAnimatedGif),
        motion:
          o.motionMode && o.motionMode !== 'none'
            ? { mode: o.motionMode, speed: o.motionSpeed, radius: o.motionRadius, path: o.pathPoints, pathLoop: o.pathLoop }
            : null,
      })),
      masks: snapshot.masks.map((m) => ({
        id: m.id,
        name: m.name,
        channel: m.channel,
        visible: m.visible,
        aiGenerated: Boolean(m.aiGenerated),
      })),
    };
    zip.file('animation-settings.json', JSON.stringify(settingsPayload, null, 2));
  }

  // ================== STEP 3: PACKAGE ZIP ==================
  onProgress({
    phase: 'packaging',
    currentFrame: totalFrames,
    totalFrames,
    percent: 92,
    message: 'Compressing downloadable ZIP package...',
  });
  await yieldFrame();

  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const zipFilename = `${safeBaseName}_assetbench_package.zip`;

  if (settings.format === 'png-sequence' || settings.format === 'game-package') {
    primaryBlob = zipBlob;
    primaryFilename = zipFilename;
  }

  onProgress({
    phase: 'done',
    currentFrame: totalFrames,
    totalFrames,
    percent: 100,
    message: 'Bake complete — ready to download.',
  });

  // Explicit touch to prevent unused variable lint
  void frameCtx;

  return {
    primaryBlob,
    primaryFilename,
    zipBlob,
    zipFilename,
    frameCount: totalFrames,
    width: outW,
    height: outH,
    durationSec: duration,
    fps,
  };
}
