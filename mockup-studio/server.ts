import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ZIP_EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.aistudio', '.git']);
const ZIP_EXCLUDED_FILES = new Set(['.env', '.env.local', 'bun.lock']);
const PRECOMPRESSED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff2', '.zip']);

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function collectProjectFiles(rootDir: string, currentDir = rootDir, out: string[] = []): string[] {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (ZIP_EXCLUDED_DIRS.has(entry.name)) continue;
      collectProjectFiles(rootDir, path.join(currentDir, entry.name), out);
    } else if (entry.isFile()) {
      if (ZIP_EXCLUDED_FILES.has(entry.name) || entry.name.endsWith('.zip')) continue;
      out.push(path.join(currentDir, entry.name));
    }
  }
  return out;
}

function buildAppZipBuffer(rootDir: string, folderPrefix = 'assetbench-merch-studio'): Buffer {
  const files = collectProjectFiles(rootDir);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const fullPath of files) {
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
    const zipEntryName = `${folderPrefix}/${relPath}`;
    const nameBuf = Buffer.from(zipEntryName, 'utf8');
    const rawData = fs.readFileSync(fullPath);
    const stat = fs.statSync(fullPath);
    const { dosTime, dosDate } = toDosTimeDate(stat.mtime);
    const crc = computeCrc32(rawData);

    const ext = path.extname(fullPath).toLowerCase();
    const useStore = PRECOMPRESSED_EXTS.has(ext) || rawData.length < 64;
    const method = useStore ? 0 : 8;
    const compressedData = useStore ? rawData : zlib.deflateRawSync(rawData, { level: 6 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedData.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressedData);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedData.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedData.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets in AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/download-app.zip', (_req, res) => {
    try {
      const zipBuffer = buildAppZipBuffer(__dirname);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="assetbench-merch-studio.zip"'
      );
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(zipBuffer);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to build application archive.';
      console.error('[/api/download-app.zip] Error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/pod/generate-listing', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/png',
        designName,
        productName,
        productId,
        materialSpec,
        printAreaSpec,
        swatchName,
        swatchHex,
        size,
        retailPrice,
        providerName,
        wholesaleUnitCost,
        availableSwatches = [],
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Artwork image data is required.' });
        return;
      }

      const ai = getGeminiClient();

      const swatchListText = Array.isArray(availableSwatches)
        ? availableSwatches
            .map((s: { id: string; name: string; hex: string }) => `${s.id} (${s.name}, ${s.hex})`)
            .join(', ')
        : '';

      const promptText = [
        `You are a UK Print-On-Demand (POD) merch specialist for AssetBench.co.uk (a 3D & game-dev asset studio).`,
        `Inspect the attached custom artwork ("${designName || 'Custom Design'}") that will be printed onto:`,
        `- Product: ${productName} (${productId})`,
        `- Blank Material: ${materialSpec}`,
        `- Print Spec: ${printAreaSpec}`,
        `- Selected Blank Color: ${swatchName} (${swatchHex})`,
        `- Selected Size/Model: ${size}`,
        `- Fulfillment Partner: ${providerName} (wholesale base £${wholesaleUnitCost}, current retail £${retailPrice})`,
        `- Available Blank Swatches: ${swatchListText}`,
        ``,
        `Generate a conversion-ready UK storefront listing tailored specifically to BOTH what is visually depicted in the artwork AND this exact product type (e.g., mug vs hoodie vs phone case vs t-shirt).`,
        `Also perform a real visual print-readiness & contrast inspection of how this artwork will look printed on ${swatchName} (${swatchHex}). If the contrast is great, mark status "optimal" and keep recommendedSwatchId as the current swatch; if another available swatch provides markedly sharper visual contrast, mark status "caution" and recommend that swatch ID from the available swatches list.`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description:
                  'Concise, high-converting UK merch listing title (max 72 chars) referencing both the artwork subject and product type.',
              },
              description: {
                type: Type.STRING,
                description:
                  '2 to 3 crisp sentences describing the artwork visual style and blank quality for UK buyers.',
              },
              bulletPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Exactly 4 concise feature bullet points tailored to the artwork and blank.',
              },
              seoTags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '8 concise Etsy/Shopify SEO search tags (2-3 words each, lowercase).',
              },
              suggestedRetailGbp: {
                type: Type.NUMBER,
                description: 'Recommended UK retail price in GBP (e.g. 24.99).',
              },
              printReadiness: {
                type: Type.OBJECT,
                properties: {
                  status: {
                    type: Type.STRING,
                    description: 'Either "optimal" or "caution".',
                  },
                  contrastLevel: {
                    type: Type.STRING,
                    description: 'One of "High", "Medium", or "Low".',
                  },
                  note: {
                    type: Type.STRING,
                    description:
                      'One concise sentence explaining how the artwork colors contrast with the selected blank color and print method.',
                  },
                  recommendedSwatchId: {
                    type: Type.STRING,
                    description:
                      'ID of the best blank swatch from the available swatches list (use current swatch id if already optimal).',
                  },
                  recommendedSwatchName: {
                    type: Type.STRING,
                    description: 'Human-readable name of the recommended blank swatch.',
                  },
                },
                required: [
                  'status',
                  'contrastLevel',
                  'note',
                  'recommendedSwatchId',
                  'recommendedSwatchName',
                ],
              },
            },
            required: [
              'title',
              'description',
              'bulletPoints',
              'seoTags',
              'suggestedRetailGbp',
              'printReadiness',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ listing: parsed });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate AI POD listing.';
      console.error('[/api/pod/generate-listing] Error:', message);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AssetBench Mockup Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
