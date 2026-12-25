import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '16mb' }));

const hasGeminiKey = () =>
  Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');

const getGeminiClient = () => {
  if (!hasGeminiKey()) return null;
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: hasGeminiKey(),
  });
});

app.post('/api/analyze-map', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Missing imageBase64 payload.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI analysis service is not configured on this server.',
        code: 'AI_NOT_CONFIGURED',
      });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const safeMime =
      mimeType && ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)
        ? mimeType
        : 'image/jpeg';

    const prompt = `Analyze this isometric game map image for procedural environment animation.
Identify visual regions using normalized image coordinates where x=0 is left, x=1 is right, y=0 is top, y=1 is bottom.
Detect up to 24 high-confidence regions across these semantic categories:
- "water" (lakes, ponds, canals, rivers, ocean)
- "waterfall" (cascading vertical water falls)
- "trees" (trees, pine canopies, bushes, foliage)
- "buildings" (houses, towers, ruins, walls — used as depth occluders)
- "windows" (lit or glass building windows)
- "lanterns" (street lamps, lanterns, torches, glowing neon signs)
- "chimneys" (chimney tops, steam vents, fires, torches that emit smoke/steam)
- "sky" (upper sky / horizon area if visible)
- "ground" (open ground, grass fields, meadows)
- "roads" (cobblestone streets, dirt paths, bridges)
- "vegetation" (grass patches, wildflowers, reeds)

For each region, provide normalized bounding center (cx, cy), radii (rx, ry), optional polygon points (3 to 8 [x,y] pairs for irregular shapes like rivers or forests), and confidence (0.4 to 1.0).
Also recommend the best scene mood preset id from: "peaceful-village", "enchanted-forest", "cyberpunk-city", "snowy-settlement", "haunted-village", "tropical-island", "medieval-kingdom", "rainy-evening", "magical-night", "volcanic-landscape", and a concise 1-sentence scene summary.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            recommendedPreset: { type: 'string' },
            suggestedTimeOfDay: {
              type: 'string',
              enum: ['morning', 'day', 'sunset', 'night'],
            },
            regions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: {
                    type: 'string',
                    enum: [
                      'water',
                      'waterfall',
                      'trees',
                      'buildings',
                      'windows',
                      'lanterns',
                      'chimneys',
                      'sky',
                      'ground',
                      'roads',
                      'vegetation',
                    ],
                  },
                  label: { type: 'string' },
                  cx: { type: 'number' },
                  cy: { type: 'number' },
                  rx: { type: 'number' },
                  ry: { type: 'number' },
                  confidence: { type: 'number' },
                  polygon: {
                    type: 'array',
                    items: {
                      type: 'array',
                      items: { type: 'number' },
                    },
                  },
                },
                required: ['category', 'label', 'cx', 'cy', 'rx', 'ry', 'confidence'],
              },
            },
          },
          required: ['summary', 'recommendedPreset', 'suggestedTimeOfDay', 'regions'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response from AI map analyzer.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      source: 'gemini',
      ...parsed,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Map analysis failed.';
    console.error('[analyze-map]', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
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
    console.log(`AssetBench Isometric World Animator listening on http://localhost:${PORT}`);
  });
}

startServer();
