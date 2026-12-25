/**
 * Pure TypeScript GIF89a Animated GIF Encoder with 256-color RGB cube + grayscale palette
 * and full LZW compression with Netscape 2.0 infinite-loop block.
 */

class ByteStream {
  private chunks: number[] = [];

  writeByte(b: number) {
    this.chunks.push(b & 0xff);
  }

  writeShort(v: number) {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff);
  }

  writeString(s: string) {
    for (let i = 0; i < s.length; i++) {
      this.chunks.push(s.charCodeAt(i) & 0xff);
    }
  }

  writeBytes(arr: Uint8Array | number[]) {
    for (let i = 0; i < arr.length; i++) {
      this.chunks.push(arr[i] & 0xff);
    }
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

// Build a balanced 256-color global palette (6x7x6 = 252 color cube + 4 extra neutral steps)
function buildGlobalPalette(): Uint8Array {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        pal[idx++] = Math.round((r * 255) / 5);
        pal[idx++] = Math.round((g * 255) / 6);
        pal[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  const extras = [
    [16, 16, 14],
    [85, 85, 85],
    [170, 170, 170],
    [245, 245, 240],
  ];
  for (const [r, g, b] of extras) {
    pal[idx++] = r;
    pal[idx++] = g;
    pal[idx++] = b;
  }
  return pal;
}

function quantizeFrameToIndices(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const count = width * height;
  const out = new Uint8Array(count);
  // Subtle ordered Bayer 2x2 dithering keeps water/sky gradients smooth
  const bayer = [
    [-6, 4],
    [6, -4],
  ];
  for (let y = 0; y < height; y++) {
    const by = y & 1;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const p = i * 4;
      const d = bayer[by][x & 1];
      const r = Math.max(0, Math.min(255, rgba[p] + d));
      const g = Math.max(0, Math.min(255, rgba[p + 1] + d));
      const b = Math.max(0, Math.min(255, rgba[p + 2] + d));
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 6) / 255);
      const bi = Math.round((b * 5) / 255);
      out[i] = ri * 42 + gi * 6 + bi;
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const output: number[] = [];

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  // Hash-table dictionary for fast LZW lookup (max 4096 entries)
  const TABLE_SIZE = 5003;
  const keys = new Int32Array(TABLE_SIZE).fill(-1);
  const vals = new Int16Array(TABLE_SIZE);

  const resetTable = () => {
    keys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  let bitBuf = 0;
  let bitCount = 0;
  const subBlock: number[] = [];

  const flushSubBlock = () => {
    if (subBlock.length > 0) {
      output.push(subBlock.length, ...subBlock);
      subBlock.length = 0;
    }
  };

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      subBlock.push(bitBuf & 0xff);
      if (subBlock.length === 255) flushSubBlock();
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  emitCode(clearCode);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let hash = ((key * 2654435761) >>> 0) % TABLE_SIZE;
    let found = -1;

    while (keys[hash] !== -1) {
      if (keys[hash] === key) {
        found = vals[hash];
        break;
      }
      hash = (hash + 1) % TABLE_SIZE;
    }

    if (found !== -1) {
      prefix = found;
    } else {
      emitCode(prefix);
      if (nextCode < 4096) {
        keys[hash] = key;
        vals[hash] = nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emitCode(clearCode);
        resetTable();
      }
      prefix = k;
    }
  }

  emitCode(prefix);
  emitCode(eoiCode);
  if (bitCount > 0) {
    subBlock.push(bitBuf & 0xff);
  }
  flushSubBlock();
  output.push(0); // block terminator
  return output;
}

export class AnimatedGifEncoder {
  private width: number;
  private height: number;
  private delayCs: number; // centiseconds per frame
  private stream = new ByteStream();
  private started = false;

  constructor(width: number, height: number, fps: number) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.delayCs = Math.max(2, Math.round(100 / Math.max(1, fps)));
  }

  private writeHeader() {
    this.started = true;
    const palette = buildGlobalPalette();
    this.stream.writeString('GIF89a');
    this.stream.writeShort(this.width);
    this.stream.writeShort(this.height);
    // Global Color Table Flag=1, Color Res=7, Sort=0, Size=7 (256 colors) -> 0xF7
    this.stream.writeByte(0xf7);
    this.stream.writeByte(0); // Background index
    this.stream.writeByte(0); // Aspect ratio
    this.stream.writeBytes(palette);

    // NETSCAPE2.0 Infinite Loop Application Extension
    this.stream.writeBytes([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00,
    ]);
  }

  public addFrame(imageData: ImageData) {
    if (!this.started) this.writeHeader();

    // Graphics Control Extension
    this.stream.writeBytes([0x21, 0xf9, 0x04, 0x04]); // Disposal=1 (do not dispose)
    this.stream.writeShort(this.delayCs);
    this.stream.writeBytes([0x00, 0x00]);

    // Image Descriptor
    this.stream.writeByte(0x2c);
    this.stream.writeShort(0);
    this.stream.writeShort(0);
    this.stream.writeShort(this.width);
    this.stream.writeShort(this.height);
    this.stream.writeByte(0x00); // No local color table

    const minCodeSize = 8;
    this.stream.writeByte(minCodeSize);
    const indices = quantizeFrameToIndices(imageData.data, this.width, this.height);
    const compressed = lzwEncode(indices, minCodeSize);
    this.stream.writeBytes(compressed);
  }

  public finish(): Blob {
    if (!this.started) this.writeHeader();
    this.stream.writeByte(0x3b); // GIF trailer
    const bytes = this.stream.toUint8Array();
    return new Blob([bytes.buffer as ArrayBuffer], { type: 'image/gif' });
  }
}
