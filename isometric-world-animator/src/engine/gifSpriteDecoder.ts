import type { IsometricObject } from '../types/animator';

export interface DecodedSpriteFrame {
  canvas: HTMLCanvasElement;
  delayMs: number;
  cumulativeEndMs: number;
}

export interface DecodedGifSprite {
  width: number;
  height: number;
  frames: DecodedSpriteFrame[];
  totalDurationMs: number;
  hasAlpha: boolean;
  previewUrl: string;
}

export interface EvaluatedSpritePose {
  u: number;
  v: number;
  flipX: boolean;
  frameIndex: number;
}

/** Sprites are drawn small on the map, so big GIFs are shrunk as they load: 180 full-HD frames would need 1.5 GB. */
const MAX_SPRITE_SIDE = 512;
const MAX_SPRITE_FRAMES = 180;
const fitScale = (w: number, h: number) => Math.min(1, MAX_SPRITE_SIDE / Math.max(1, w, h));

/**
 * Which way "along the map's grid" runs, in map fractions: across 1, down by the slope of the grid lines.
 * lineAngleDeg is the angle the lines are drawn at; aspect is map width / height. Shared by the walk and its guide line.
 */
export function patrolAxis(lineAngleDeg: number, aspect: number): { du: number; dv: number } {
  const rad = (lineAngleDeg * Math.PI) / 180;
  return { du: Math.cos(rad), dv: Math.sin(rad) * Math.max(0.1, aspect) };
}

/**
 * Pure-TS GIF87a/89a LZW frame decoder fallback for browsers without WebCodecs ImageDecoder.
 * Properly handles local/global color tables, transparency, interlacing, and disposal methods.
 */
function decodeGifPureJs(buffer: ArrayBuffer): DecodedGifSprite {
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  const readByte = () => bytes[pos++] ?? 0;
  const readU16 = () => {
    const lo = readByte();
    const hi = readByte();
    return lo | (hi << 8);
  };
  const readSubBlocks = (): Uint8Array => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (pos < bytes.length) {
      const len = readByte();
      if (len === 0) break;
      const slice = bytes.subarray(pos, pos + len);
      chunks.push(slice);
      total += slice.length;
      pos += len;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  };

  // Header ("GIF87a" or "GIF89a")
  pos = 6;
  const width = Math.max(1, readU16());
  const height = Math.max(1, readU16());
  if (!/^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6))) || width * height > 40_000_000) {
    throw new Error('Not a readable GIF');
  }
  const scale = fitScale(width, height);
  const packed = readByte();
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;
  readByte(); // bgColorIndex
  readByte(); // pixelAspectRatio

  let gct: Uint8Array | null = null;
  if (hasGct) {
    gct = bytes.subarray(pos, pos + gctSize * 3);
    pos += gctSize * 3;
  }

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d', { willReadFrequently: true })!;

  const frames: DecodedSpriteFrame[] = [];
  let cumulativeMs = 0;
  let detectedAlpha = false;

  let gceDelayMs = 100;
  let gceDisposal = 0;
  let gceTransparent = false;
  let gceTransIndex = 0;

  const lzwDecode = (minCodeSize: number, data: Uint8Array, pixelCount: number): Uint8Array => {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;

    const prefix = new Int32Array(4096);
    const suffix = new Uint8Array(4096);
    const stack = new Uint8Array(4096);
    for (let i = 0; i < clearCode; i++) {
      prefix[i] = -1;
      suffix[i] = i;
    }

    const out = new Uint8Array(pixelCount);
    let outPos = 0;
    let bitPos = 0;
    const totalBits = data.length * 8;

    const readCode = (): number => {
      if (bitPos + codeSize > totalBits) return eoiCode;
      let code = 0;
      for (let i = 0; i < codeSize; i++) {
        const bp = bitPos + i;
        if ((data[bp >> 3] >> (bp & 7)) & 1) {
          code |= 1 << i;
        }
      }
      bitPos += codeSize;
      return code;
    };

    let prevCode = -1;
    let firstChar = 0;

    while (outPos < pixelCount) {
      const code = readCode();
      if (code === eoiCode) break;
      if (code === clearCode) {
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
        prevCode = -1;
        continue;
      }

      let cur = code;
      let stackPtr = 0;

      if (cur >= nextCode) {
        if (prevCode < 0) break;
        stack[stackPtr++] = firstChar;
        cur = prevCode;
      }

      while (cur >= clearCode && stackPtr < 4096) {
        stack[stackPtr++] = suffix[cur];
        cur = prefix[cur];
      }
      firstChar = suffix[cur];
      stack[stackPtr++] = firstChar;

      while (stackPtr > 0 && outPos < pixelCount) {
        out[outPos++] = stack[--stackPtr];
      }

      if (prevCode >= 0 && nextCode < 4096) {
        prefix[nextCode] = prevCode;
        suffix[nextCode] = firstChar;
        nextCode++;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      }
      prevCode = code;
    }

    return out;
  };

  while (pos < bytes.length && frames.length < MAX_SPRITE_FRAMES) {
    const blockId = readByte();
    if (blockId === 0x3b) break; // Trailer

    if (blockId === 0x21) {
      // Extension block
      const label = readByte();
      if (label === 0xf9) {
        // Graphic Control Extension
        readByte(); // block size (4)
        const flags = readByte();
        gceDisposal = (flags >> 2) & 0x07;
        gceTransparent = (flags & 0x01) !== 0;
        const delayCs = readU16();
        gceDelayMs = Math.max(30, (delayCs <= 1 ? 10 : delayCs) * 10);
        gceTransIndex = readByte();
        readByte(); // terminator
        if (gceTransparent) detectedAlpha = true;
      } else {
        readSubBlocks();
      }
    } else if (blockId === 0x2c) {
      // Image Descriptor
      const left = readU16();
      const top = readU16();
      const fw = readU16();
      const fh = readU16();
      const ipacked = readByte();
      const hasLct = (ipacked & 0x80) !== 0;
      const interlaced = (ipacked & 0x40) !== 0;
      const lctSize = hasLct ? 1 << ((ipacked & 0x07) + 1) : 0;

      let ct = gct;
      if (hasLct) {
        ct = bytes.subarray(pos, pos + lctSize * 3);
        pos += lctSize * 3;
      }

      const minCodeSize = readByte();
      const lzwData = readSubBlocks();
      const indices = lzwDecode(minCodeSize, lzwData, fw * fh);

      let savedPrev: ImageData | null = null;
      if (gceDisposal === 3) {
        savedPrev = compCtx.getImageData(0, 0, width, height);
      }

      const patchCanvas = document.createElement('canvas');
      patchCanvas.width = Math.max(1, fw);
      patchCanvas.height = Math.max(1, fh);
      const patchCtx = patchCanvas.getContext('2d')!;
      const imgData = patchCtx.createImageData(Math.max(1, fw), Math.max(1, fh));
      const d = imgData.data;

      const writeRow = (srcRow: number, dstRow: number) => {
        for (let x = 0; x < fw; x++) {
          const ci = indices[srcRow * fw + x];
          const di = (dstRow * fw + x) * 4;
          if (gceTransparent && ci === gceTransIndex) {
            d[di + 3] = 0;
          } else if (ct && ci * 3 + 2 < ct.length) {
            d[di] = ct[ci * 3];
            d[di + 1] = ct[ci * 3 + 1];
            d[di + 2] = ct[ci * 3 + 2];
            d[di + 3] = 255;
          }
        }
      };

      if (interlaced) {
        const starts = [0, 4, 2, 1];
        const steps = [8, 8, 4, 2];
        let srcRow = 0;
        for (let pass = 0; pass < 4; pass++) {
          for (let y = starts[pass]; y < fh; y += steps[pass]) {
            writeRow(srcRow++, y);
          }
        }
      } else {
        for (let y = 0; y < fh; y++) {
          writeRow(y, y);
        }
      }

      patchCtx.putImageData(imgData, 0, 0);
      compCtx.drawImage(patchCanvas, left, top);

      // Snapshot composited frame
      const frameCanvas = document.createElement('canvas');
      frameCanvas.width = Math.max(1, Math.round(width * scale));
      frameCanvas.height = Math.max(1, Math.round(height * scale));
      frameCanvas.getContext('2d')!.drawImage(compCanvas, 0, 0, frameCanvas.width, frameCanvas.height);

      cumulativeMs += gceDelayMs;
      frames.push({
        canvas: frameCanvas,
        delayMs: gceDelayMs,
        cumulativeEndMs: cumulativeMs,
      });

      // Handle disposal
      if (gceDisposal === 2) {
        compCtx.clearRect(left, top, fw, fh);
      } else if (gceDisposal === 3 && savedPrev) {
        compCtx.putImageData(savedPrev, 0, 0);
      }

      // Reset GCE defaults for next frame
      gceDelayMs = 100;
      gceDisposal = 0;
      gceTransparent = false;
      gceTransIndex = 0;
    } else {
      break;
    }
  }

  if (!frames.length) throw new Error('This GIF has no pictures in it');
  const previewUrl = frames[0].canvas.toDataURL('image/png');
  return {
    width: frames[0].canvas.width,
    height: frames[0].canvas.height,
    frames,
    totalDurationMs: Math.max(100, cumulativeMs),
    hasAlpha: detectedAlpha,
    previewUrl,
  };
}

/**
 * Decodes an animated .gif File into individual composited canvas frames.
 * Uses native WebCodecs ImageDecoder when available, with pure-TS GIF89a LZW fallback.
 */
export async function decodeAnimatedGifFile(file: File): Promise<DecodedGifSprite> {
  const buffer = await file.arrayBuffer();

  const AnyWin = window as unknown as {
    ImageDecoder?: {
      isTypeSupported(type: string): Promise<boolean>;
      new (init: { data: ArrayBuffer; type: string }): {
        tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } };
        decode(opts: { frameIndex: number }): Promise<{
          image: {
            displayWidth: number;
            displayHeight: number;
            duration?: number | null;
            close(): void;
          };
        }>;
        close(): void;
      };
    };
  };

  if (AnyWin.ImageDecoder) {
    try {
      const supported = await AnyWin.ImageDecoder.isTypeSupported('image/gif');
      if (supported) {
        const decoder = new AnyWin.ImageDecoder({ data: buffer.slice(0), type: 'image/gif' });
        await decoder.tracks.ready;
        const count = Math.min(MAX_SPRITE_FRAMES, decoder.tracks.selectedTrack?.frameCount ?? 1);
        const frames: DecodedSpriteFrame[] = [];
        let width = 128;
        let height = 128;
        let cumulativeMs = 0;
        let hasAlpha = false;

        for (let i = 0; i < count; i++) {
          const res = await decoder.decode({ frameIndex: i });
          const vf = res.image;
          const scale = fitScale(vf.displayWidth, vf.displayHeight);
          width = Math.max(1, Math.round((vf.displayWidth || width) * scale));
          height = Math.max(1, Math.round((vf.displayHeight || height) * scale));

          const c = document.createElement('canvas');
          c.width = width;
          c.height = height;
          const ctx = c.getContext('2d', { willReadFrequently: i === 0 })!;
          ctx.drawImage(vf as unknown as CanvasImageSource, 0, 0, width, height);

          if (i === 0) {
            const d = ctx.getImageData(0, 0, width, height).data;
            let transparentPx = 0;
            for (let p = 3; p < d.length; p += 16) {
              if (d[p] < 235) transparentPx++;
            }
            hasAlpha = transparentPx > (d.length / 16) * 0.02;
          }

          const rawUs = vf.duration ?? 100_000;
          const delayMs = Math.max(30, rawUs > 0 ? Math.round(rawUs / 1000) : 100);
          cumulativeMs += delayMs;
          frames.push({
            canvas: c,
            delayMs,
            cumulativeEndMs: cumulativeMs,
          });
          vf.close();
        }
        decoder.close();

        if (frames.length > 0) {
          return {
            width,
            height,
            frames,
            totalDurationMs: Math.max(100, cumulativeMs),
            hasAlpha,
            previewUrl: frames[0].canvas.toDataURL('image/png'),
          };
        }
      }
    } catch {
      // Fall through cleanly to pure-TS LZW decoder
    }
  }

  return decodeGifPureJs(buffer);
}

/**
 * Generates an 8-frame procedural isometric walking traveler sprite so users can immediately
 * test walking paths, frame playback, and auto-flip direction even without uploading a GIF first.
 */
export function createDemoWalkingSprite(): DecodedGifSprite {
  const width = 128;
  const height = 160;
  const frameCount = 8;
  const delayMs = 110;
  const frames: DecodedSpriteFrame[] = [];
  let cumulativeMs = 0;

  for (let i = 0; i < frameCount; i++) {
    const phase = (i / frameCount) * Math.PI * 2;
    const stride = Math.sin(phase);
    const bounce = Math.abs(Math.sin(phase)) * 5.5;
    const armSwing = -stride * 11;
    const legSwing = stride * 12;

    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const footY = height * 0.86;

    // Ground contact shadow (2:1 isometric ellipse)
    ctx.fillStyle = 'rgba(10, 10, 8, 0.36)';
    ctx.beginPath();
    ctx.ellipse(cx, footY + 4, 24 - bounce * 0.6, 11 - bounce * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Back leg
    ctx.strokeStyle = '#2B2620';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 4, footY - 36 - bounce);
    ctx.lineTo(cx - 4 - legSwing, footY - 2 - Math.max(0, -stride) * 6);
    ctx.stroke();

    // Back boot
    ctx.fillStyle = '#5C3A21';
    ctx.beginPath();
    ctx.ellipse(cx - 2 - legSwing, footY - Math.max(0, -stride) * 6, 7.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front leg
    ctx.strokeStyle = '#3B342B';
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(cx + 4, footY - 36 - bounce);
    ctx.lineTo(cx + 4 + legSwing, footY - 2 - Math.max(0, stride) * 6);
    ctx.stroke();

    // Front boot
    ctx.fillStyle = '#6E4526';
    ctx.beginPath();
    ctx.ellipse(cx + 7 + legSwing, footY - Math.max(0, stride) * 6, 8, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cloak / Tunic torso (AssetBench warm amber-bronze cloak)
    const bodyY = footY - 56 - bounce;
    ctx.fillStyle = '#A86E22';
    ctx.beginPath();
    ctx.moveTo(cx - 18, bodyY + 24);
    ctx.lineTo(cx - 13, bodyY - 18);
    ctx.lineTo(cx + 15, bodyY - 18);
    ctx.lineTo(cx + 21, bodyY + 24);
    ctx.closePath();
    ctx.fill();

    // Tunic highlight fold
    ctx.fillStyle = '#D99B26';
    ctx.beginPath();
    ctx.moveTo(cx - 2, bodyY - 16);
    ctx.lineTo(cx + 14, bodyY - 16);
    ctx.lineTo(cx + 17, bodyY + 20);
    ctx.lineTo(cx + 1, bodyY + 20);
    ctx.closePath();
    ctx.fill();

    // Belt
    ctx.fillStyle = '#2B1F14';
    ctx.fillRect(cx - 16, bodyY + 4, 34, 6);
    ctx.fillStyle = '#F0B94B';
    ctx.fillRect(cx + 2, bodyY + 3.5, 7, 7);

    // Swinging lantern / walking staff arm (faces right by default)
    ctx.strokeStyle = '#8C5B20';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx + 8, bodyY - 10);
    ctx.lineTo(cx + 14 + armSwing, bodyY + 12);
    ctx.stroke();

    // Small glowing lantern held in hand
    const handX = cx + 16 + armSwing;
    const handY = bodyY + 15;
    const glow = ctx.createRadialGradient(handX, handY + 5, 1, handX, handY + 5, 16);
    glow.addColorStop(0, 'rgba(255, 224, 130, 0.92)');
    glow.addColorStop(0.45, 'rgba(240, 185, 75, 0.35)');
    glow.addColorStop(1, 'rgba(240, 185, 75, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(handX, handY + 5, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF3C4';
    ctx.beginPath();
    ctx.arc(handX, handY + 5, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Head & traveler hood/hat
    const headY = bodyY - 28;
    ctx.fillStyle = '#E8C5A0';
    ctx.beginPath();
    ctx.arc(cx + 2, headY, 12, 0, Math.PI * 2);
    ctx.fill();

    // Hat brim & crown
    ctx.fillStyle = '#2A251D';
    ctx.beginPath();
    ctx.ellipse(cx + 1, headY - 8, 20, 6, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3B3328';
    ctx.beginPath();
    ctx.moveTo(cx - 11, headY - 9);
    ctx.lineTo(cx - 2, headY - 26);
    ctx.lineTo(cx + 12, headY - 9);
    ctx.closePath();
    ctx.fill();
    // Gold hat band
    ctx.strokeStyle = '#F0B94B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 10, headY - 10);
    ctx.lineTo(cx + 11, headY - 10);
    ctx.stroke();

    // Crisp eye facing right
    ctx.fillStyle = '#1E1A15';
    ctx.beginPath();
    ctx.arc(cx + 8, headY - 1, 1.8, 0, Math.PI * 2);
    ctx.fill();

    cumulativeMs += delayMs;
    frames.push({
      canvas: c,
      delayMs,
      cumulativeEndMs: cumulativeMs,
    });
  }

  return {
    width,
    height,
    frames,
    totalDurationMs: cumulativeMs,
    hasAlpha: true,
    previewUrl: frames[0].canvas.toDataURL('image/png'),
  };
}

/**
 * Pure deterministic pose & walk-frame evaluator for an IsometricObject.
 * Used identically by live preview, timeline scrubbing, End->Start crossfade, and Bake exports!
 */
export function evaluateSpritePose(
  obj: IsometricObject,
  timeSec: number,
  loopPhase: number,
  loopDuration: number,
  usePeriodic: boolean,
  lineAngleDeg: number,
  mapAspect: number,
  frames?: DecodedSpriteFrame[],
  totalDurationMs?: number
): EvaluatedSpritePose {
  const mode = obj.motionMode || 'none';
  const speed = Math.max(0.1, obj.motionSpeed ?? 1.0);
  const radius = Math.max(0.02, obj.motionRadius ?? 0.11);
  const autoFlip = obj.autoFlipDirection !== false;
  const baseFlip = Boolean(obj.flipX);
  const facesLeft = Boolean(obj.facingLeftByDefault);

  // Normalized periodic progress 0..1 along motion cycle
  const cycleDuration = Math.max(0.5, loopDuration / Math.max(0.2, speed));
  const rawProgress = usePeriodic
    ? (loopPhase * Math.max(1, Math.round(speed))) % 1
    : (((timeSec / cycleDuration) % 1) + 1) % 1;

  let u = obj.u;
  let v = obj.v;
  let movingLeft: boolean | null = null;

  if (mode === 'bob') {
    const ang = rawProgress * Math.PI * 2;
    v = obj.v + Math.sin(ang) * 0.014;
  } else if (mode === 'patrol') {
    // Walk smoothly back and forth along the map's isometric axis
    const { du: ax, dv: ay } = patrolAxis(lineAngleDeg, mapAspect);
    // Ping-pong triangle wave with gentle turnaround easing
    const tri = rawProgress < 0.5 ? rawProgress * 2 : (1 - rawProgress) * 2;
    const eased = tri * tri * (3 - 2 * tri);
    const signed = eased * 2 - 1; // -1..+1
    u = obj.u + ax * signed * radius;
    v = obj.v + ay * signed * radius;
    movingLeft = rawProgress >= 0.5;
  } else if (mode === 'circle') {
    // Smooth 2:1 isometric ellipse walk
    const ang = rawProgress * Math.PI * 2;
    u = obj.u + Math.cos(ang) * radius;
    v = obj.v + Math.sin(ang) * radius * 0.52;
    const du = -Math.sin(ang);
    movingLeft = du < 0;
  } else if (mode === 'path' && obj.pathPoints && obj.pathPoints.length >= 2) {
    const pts = obj.pathPoints;
    const loopType = obj.pathLoop || 'ping-pong';

    // Build segment list (closed loop appends return segment to start; ping-pong mirrors)
    const walkPts =
      loopType === 'loop'
        ? [...pts, pts[0]]
        : [...pts, ...pts.slice(0, -1).reverse()];

    let totalLen = 0;
    const segLens: number[] = [];
    for (let i = 0; i < walkPts.length - 1; i++) {
      const len = Math.hypot(walkPts[i + 1].u - walkPts[i].u, walkPts[i + 1].v - walkPts[i].v);
      segLens.push(len);
      totalLen += len;
    }

    if (totalLen > 0.0001) {
      let targetDist = rawProgress * totalLen;
      for (let i = 0; i < segLens.length; i++) {
        const segLen = segLens[i];
        if (targetDist <= segLen || i === segLens.length - 1) {
          const frac = segLen > 0.00001 ? Math.max(0, Math.min(1, targetDist / segLen)) : 0;
          const a = walkPts[i];
          const b = walkPts[i + 1];
          u = a.u + (b.u - a.u) * frac;
          v = a.v + (b.v - a.v) * frac;
          const du = b.u - a.u;
          if (Math.abs(du) > 0.001) {
            movingLeft = du < 0;
          }
          break;
        }
        targetDist -= segLen;
      }
    } else {
      u = pts[0].u;
      v = pts[0].v;
    }
  }

  // Compute flipX cleanly from walk direction (respecting whether the original GIF faces left or right)
  let flipX = baseFlip;
  if (autoFlip && movingLeft !== null) {
    const naturalFlip = facesLeft ? !movingLeft : movingLeft;
    flipX = baseFlip ? !naturalFlip : naturalFlip;
  }

  // Select walk frame deterministically from timeSec & frameRateScale
  let frameIndex = 0;
  if (frames && frames.length > 1 && totalDurationMs && totalDurationMs > 0) {
    const rate = Math.max(0.2, obj.frameRateScale ?? 1.0);
    // A seamless loop needs a whole number of walk cycles, or the feet jump where the end meets the start
    const cycles = Math.max(1, Math.round((loopDuration * 1000 * rate) / totalDurationMs));
    const ms = usePeriodic
      ? ((((loopPhase * cycles) % 1) + 1) % 1) * totalDurationMs
      : (((timeSec * 1000 * rate) % totalDurationMs) + totalDurationMs) % totalDurationMs;
    for (let i = 0; i < frames.length; i++) {
      if (ms < frames[i].cumulativeEndMs || i === frames.length - 1) {
        frameIndex = i;
        break;
      }
    }
  }

  return {
    u: Math.max(0.01, Math.min(0.99, u)),
    v: Math.max(0.01, Math.min(0.99, v)),
    flipX,
    frameIndex,
  };
}
