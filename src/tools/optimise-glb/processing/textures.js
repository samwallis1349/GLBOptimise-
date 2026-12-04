import { KHRTextureBasisu } from '@gltf-transform/extensions';
import { listTextureSlots, textureCompress } from '@gltf-transform/functions';

/**
 * Colour textures — safe to encode with perceptual lossy compression (WebP / ETC1S).
 * Data textures (normal, metallic-roughness, occlusion) store linear numeric vectors:
 * under WebP mode they are resized cleanly without lossy conversion; under KTX2 mode
 * they use high-precision UASTC with normal-map flags so lighting stays exact.
 */
const COLOUR_SLOTS = /^(baseColorTexture|emissiveTexture|sheenColorTexture|specularColorTexture)$/;
const BASIS_WASM_URL = `${import.meta.env?.BASE_URL || '/'}basis-encoder/basis_encoder.wasm`;

let ktx2EncoderPromise = null;
async function getKtx2Encoder() {
  if (!ktx2EncoderPromise) {
    ktx2EncoderPromise = import('ktx2-encoder').then((mod) => mod.encodeToKTX2);
  }
  return ktx2EncoderPromise;
}

const floorPow2 = (n) => 2 ** Math.floor(Math.log2(Math.max(1, n)));

function computeTargetDims(w, h, maxSize, powerOfTwo) {
  let tw = w;
  let th = h;
  if (maxSize && Math.max(tw, th) > maxSize) {
    const scale = maxSize / Math.max(tw, th);
    tw = Math.max(1, Math.round(tw * scale));
    th = Math.max(1, Math.round(th * scale));
  }
  if (powerOfTwo) {
    tw = Math.max(4, floorPow2(tw));
    th = Math.max(4, floorPow2(th));
  }
  return { width: tw, height: th, changed: tw !== w || th !== h };
}

function drawStepResized(bitmap, width, height) {
  let src = bitmap;
  let sw = bitmap.width;
  let sh = bitmap.height;
  while (sw > width * 2 || sh > height * 2) {
    const nw = Math.max(width, Math.floor(sw / 2));
    const nh = Math.max(height, Math.floor(sh / 2));
    const step = document.createElement('canvas');
    step.width = nw;
    step.height = nh;
    const sctx = step.getContext('2d');
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(src, 0, 0, nw, nh);
    src = step;
    sw = nw;
    sh = nh;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, width, height);
  return canvas;
}

function canvasHasAlpha(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 254) return true;
  }
  return false;
}

async function canvasToBytes(canvas, mime, quality) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  if (!blob) throw new Error(`Canvas could not encode ${mime}`);
  if (blob.type !== mime) throw new Error(`Browser substituted ${blob.type} for ${mime}`);
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Texture optimiser stage:
 *  - Step-halved resizing (power-of-two friendly for KTX2 / mipmaps)
 *  - Repacking (opaque colour textures stripped of dead alpha; data maps kept linear)
 *  - Format encoding: WebP (fast universal web) or KTX2 Basis Universal (ETC1S colour / UASTC data)
 */
export async function runTextures(document, plan, executed, warnings) {
  const textures = document.getRoot().listTextures();
  if (textures.length === 0) return { processed: 0, format: 'none', ktx2Encoded: 0 };

  const texPlan = plan.textures ?? {};
  const useKtx2 = texPlan.format === 'ktx2' || texPlan.toKtx2 === true;
  const useWebp = !useKtx2 && (texPlan.format === 'webp' || texPlan.toWebP === true);
  const canCanvas = typeof window !== 'undefined' && typeof createImageBitmap === 'function';

  // Fallback for non-browser / test environments without Canvas
  if (!canCanvas) {
    if (texPlan.resize && texPlan.maxSize) {
      await document.transform(textureCompress({ resize: [texPlan.maxSize, texPlan.maxSize] }));
      executed.push(`resize textures (max ${texPlan.maxSize}px)`);
    }
    if (useWebp) {
      await document.transform(textureCompress({ targetFormat: 'webp', slots: COLOUR_SLOTS }));
      executed.push('convert colour textures to WebP');
    }
    return { processed: textures.length, format: useWebp ? 'webp' : 'keep', ktx2Encoded: 0 };
  }

  let resizedCount = 0;
  let repackedCount = 0;
  let webpCount = 0;
  let ktx2Count = 0;
  let basisuExt = null;

  for (const tex of textures) {
    const raw = tex.getImage();
    const mime = tex.getMimeType() || 'image/png';
    if (!raw || mime === 'image/ktx2') continue;

    const slots = listTextureSlots(tex);
    const isColour = slots.length === 0 || slots.some((s) => COLOUR_SLOTS.test(s));
    const isNormal = slots.some((s) => /normal/i.test(s));

    let bitmap;
    try {
      bitmap = await createImageBitmap(new Blob([raw], { type: mime }));
    } catch {
      continue;
    }

    try {
      const dims = computeTargetDims(
        bitmap.width,
        bitmap.height,
        texPlan.resize ? texPlan.maxSize : null,
        useKtx2 || Boolean(texPlan.powerOfTwo)
      );
      const needsCanvas = dims.changed || useKtx2 || (useWebp && isColour) || texPlan.repack;
      if (!needsCanvas) continue;

      const canvas = drawStepResized(bitmap, dims.width, dims.height);
      if (dims.changed) resizedCount += 1;

      if (useKtx2) {
        try {
          const encodeToKTX2 = await getKtx2Encoder();
          const png = await canvasToBytes(canvas, 'image/png');
          const hasAlpha = canvasHasAlpha(canvas);
          const useUastc = !isColour || isNormal || hasAlpha;
          const ktx2Bytes = new Uint8Array(
            await encodeToKTX2(png, {
              isKTX2File: true,
              isUASTC: useUastc,
              qualityLevel: Math.round((texPlan.quality ?? 0.82) * 200),
              compressionLevel: 2,
              generateMipmap: true,
              isNormalMap: isNormal,
              wasmUrl: BASIS_WASM_URL,
            })
          );
          tex.setImage(ktx2Bytes).setMimeType('image/ktx2');
          if (!basisuExt) {
            basisuExt = document.createExtension(KHRTextureBasisu).setRequired(true);
          }
          ktx2Count += 1;
          continue;
        } catch (err) {
          warnings.push(`KTX2 encode fallback to WebP/PNG for "${tex.getName() || 'texture'}" (${err?.message || 'wasm unavailable'}).`);
        }
      }

      if (useWebp && isColour) {
        try {
          const webp = await canvasToBytes(canvas, 'image/webp', texPlan.quality ?? 0.82);
          if (dims.changed || webp.byteLength < raw.byteLength) {
            tex.setImage(webp).setMimeType('image/webp');
            webpCount += 1;
            continue;
          }
        } catch {
          /* fall through to PNG/JPEG repack */
        }
      }

      // Repack opaque colour textures or resized data textures cleanly
      if (dims.changed || texPlan.repack) {
        const hasAlpha = canvasHasAlpha(canvas);
        const outMime = isColour && !hasAlpha && mime === 'image/png' && texPlan.repack ? 'image/jpeg' : (mime === 'image/jpeg' ? 'image/jpeg' : 'image/png');
        const outBytes = await canvasToBytes(canvas, outMime, texPlan.quality ?? 0.88);
        if (dims.changed || outBytes.byteLength < raw.byteLength) {
          tex.setImage(outBytes).setMimeType(outMime);
          repackedCount += 1;
        }
      }
    } finally {
      bitmap.close?.();
    }
  }

  if (resizedCount > 0) executed.push(`resize ${resizedCount} texture${resizedCount === 1 ? '' : 's'} (max ${texPlan.maxSize}px)`);
  if (ktx2Count > 0) executed.push(`encode ${ktx2Count} texture${ktx2Count === 1 ? '' : 's'} to KTX2 (Basis Universal)`);
  if (webpCount > 0) executed.push(`convert ${webpCount} colour texture${webpCount === 1 ? '' : 's'} to WebP`);
  if (repackedCount > 0) executed.push(`repack ${repackedCount} texture${repackedCount === 1 ? '' : 's'}`);

  return {
    processed: textures.length,
    resizedCount,
    repackedCount,
    webpCount,
    ktx2Encoded: ktx2Count,
    format: ktx2Count > 0 ? 'ktx2' : webpCount > 0 ? 'webp' : 'keep',
  };
}
