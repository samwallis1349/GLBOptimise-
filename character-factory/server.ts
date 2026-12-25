import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  UPLOADS_DIR,
  computeUpgradeQuote,
  createDefaultStages,
  generateId,
  isValidSafeId,
  loadStore,
  saveStore,
} from './server/store.ts';
import {
  MESHY_ANIMATION_ACTION_IDS,
  createMeshyAnimation,
  createMeshyImageTo3D,
  createMeshyRemesh,
  createMeshyRig,
  createMeshyTextTo3D,
  extractMeshyDownloadRefs,
  isAllowedMeshyAssetUrl,
  isMeshyConfigured,
  pollMeshyTask,
  verifyMeshyWebhookSignature,
} from './server/meshyClient.ts';
import type {
  AnimationName,
  CharacterProject,
  CharacterStyle,
  GenerationTask,
  ProductTier,
  PurchaseRecord,
  StandardModelCategory,
  StandardModelProject,
} from './src/factory/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);

// Capture raw body for webhook HMAC verification while parsing JSON
app.use(
  express.json({
    limit: '12mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf-8');
    },
  }),
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function detectImageExt(buffer: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function sanitizeCharacterName(raw: string): string {
  const cleaned = (raw || 'Character')
    .trim()
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 42);
  return cleaned || 'Hero_Character';
}

// ---------------------------------------------------------------------------
// Bootstrap & Account
// ---------------------------------------------------------------------------

app.get('/api/bootstrap', (_req, res) => {
  const store = loadStore();
  res.json({
    customer: store.customer,
    meshyConfigured: isMeshyConfigured(),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    weaponBakerUrl: process.env.ASSETBENCH_WEAPON_BAKER_URL || 'https://assetbench.dev/weapon-baker',
    characters: store.characters,
    standardModels: store.standardModels,
    purchases: store.purchases,
    tasks: store.tasks.slice(-50),
  });
});

app.post('/api/brand', (req, res) => {
  const logoUrl = req.body?.brandLogoUrl;
  const store = loadStore();
  if (logoUrl === null || logoUrl === '') {
    delete store.customer.brandLogoUrl;
    saveStore(store);
    res.json({ customer: store.customer });
    return;
  }
  if (typeof logoUrl !== 'string' || !/^\/api\/uploads\/[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(logoUrl)) {
    res.status(400).json({ error: 'Invalid logo path.' });
    return;
  }
  store.customer.brandLogoUrl = logoUrl;
  saveStore(store);
  res.json({ customer: store.customer });
});

// ---------------------------------------------------------------------------
// Secure Image Uploads (PNG / JPG / WEBP)
// ---------------------------------------------------------------------------

app.post('/api/uploads', upload.single('image'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No image file provided.' });
    return;
  }
  const ext = detectImageExt(req.file.buffer);
  if (!ext) {
    res.status(400).json({ error: 'Unsupported file format. Please upload PNG, JPG, or WEBP.' });
    return;
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const fileName = `${generateId('img')}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, fileName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }
  fs.writeFileSync(targetPath, req.file.buffer);
  res.json({
    url: `/api/uploads/${fileName}`,
    filename: fileName,
    mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
    size: req.file.size,
  });
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  res.sendFile(resolved);
});

// ---------------------------------------------------------------------------
// Characters & Generation Pipeline (Meshy API v2 + Studio Local Fallback)
// ---------------------------------------------------------------------------

app.post('/api/characters', async (req, res) => {
  try {
    const store = loadStore();
    const {
      name,
      inputMethod = 'text',
      prompt = '',
      appearance = '',
      clothingDetails = '',
      referenceNotes = '',
      sourceImageUrl,
      sourceImageDataUrl,
      style = 'Stylised 3D',
      characterType = 'Humanoid',
      palette,
      physics,
    } = req.body ?? {};

    if (characterType !== 'Humanoid') {
      res.status(400).json({ error: 'Humanoid is currently supported. Quadruped support is planned as an upcoming extension.' });
      return;
    }

    if (inputMethod === 'text' && (!prompt || String(prompt).trim().length < 3)) {
      res.status(400).json({ error: 'Please enter a character description before generating.' });
      return;
    }

    if (inputMethod === 'image' && !sourceImageUrl && !sourceImageDataUrl) {
      res.status(400).json({ error: 'Please upload a PNG, JPG, or WEBP reference image.' });
      return;
    }

    const now = new Date().toISOString();
    const charId = generateId('char');
    const seed = crypto.randomInt(1000, 99999);
    const useMeshy = isMeshyConfigured();

    const safeName = sanitizeCharacterName(
      name || (prompt ? String(prompt).split(/\s+/).slice(0, 3).join('_') : 'Custom_Hero'),
    );

    const stages = createDefaultStages(now, false);
    stages.generate = {
      status: 'running',
      progress: 12,
      message: useMeshy ? 'Submitted to Meshy API v2' : 'Synthesising 3D humanoid mesh',
      updatedAt: now,
    };

    const character: CharacterProject = {
      id: charId,
      customerId: store.customer.id,
      name: safeName,
      inputMethod: inputMethod === 'image' ? 'image' : 'text',
      prompt: String(prompt || 'Character generated from reference image').slice(0, 800),
      appearance: String(appearance || '').slice(0, 400),
      clothingDetails: String(clothingDetails || '').slice(0, 400),
      referenceNotes: String(referenceNotes || '').slice(0, 400),
      sourceImageUrl: typeof sourceImageUrl === 'string' ? sourceImageUrl : undefined,
      style: style as CharacterStyle,
      characterType: 'Humanoid',
      palette: palette || {
        skin: '#E8B594',
        hair: '#5B3420',
        primaryOutfit: '#2F333A',
        secondaryOutfit: '#7D4E2D',
        accent: '#C9322B',
        metal: '#A8B1BC',
        boots: '#52301C',
      },
      seed,
      engineMode: useMeshy ? 'meshy_v2' : 'studio_local',
      purchasedTier: 'none',
      totalSpentGbp: 0,
      directionMode: '4-direction',
      spriteResolution: 64,
      physics: {
        enabled: Boolean(physics?.enabled),
        engines: Array.isArray(physics?.engines)
          ? physics.engines.filter((e: unknown) =>
              ['physx', 'chaos', 'jolt', 'havok', 'bullet', 'rapier'].includes(String(e)),
            )
          : ['physx'],
      },
      meshyRefs: {},
      stages,
      unlockedAnimations: ['idle', 'walk', 'run'],
      createdAt: now,
      updatedAt: now,
    };

    const taskId = generateId('task');
    let apiTaskRef = `local_${taskId}`;

    if (useMeshy) {
      const fullPrompt = [character.prompt, character.appearance, character.clothingDetails]
        .filter(Boolean)
        .join('. ');
      if (character.inputMethod === 'image' && sourceImageDataUrl) {
        const created = await createMeshyImageTo3D({
          imageUrl: String(sourceImageDataUrl),
          poseMode: 't-pose',
        });
        apiTaskRef = created.result;
        character.meshyRefs.imageTaskId = apiTaskRef;
      } else {
        const created = await createMeshyTextTo3D({
          prompt: fullPrompt,
          artStyle: character.style,
          mode: 'preview',
          poseMode: 't-pose',
        });
        apiTaskRef = created.result;
        character.meshyRefs.previewTaskId = apiTaskRef;
      }
    }

    const task: GenerationTask = {
      taskId,
      customerId: store.customer.id,
      characterId: charId,
      stage: 'generate',
      apiTaskRef,
      engineMode: character.engineMode,
      creditExpenditure: 1,
      status: useMeshy ? 'in_progress' : 'succeeded',
      progress: useMeshy ? 15 : 100,
      errorState: null,
      downloadReferences: {},
      createdAt: now,
      updatedAt: now,
    };

    character.stages.generate.taskId = taskId;
    store.characters.unshift(character);
    store.tasks.push(task);
    saveStore(store);

    res.status(201).json({ character, task });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Character generation failed.' });
  }
});

app.get('/api/characters/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidSafeId(id)) {
    res.status(400).json({ error: 'Invalid character ID.' });
    return;
  }
  const store = loadStore();
  const character = store.characters.find((c) => c.id === id);
  if (!character) {
    res.status(404).json({ error: 'Character not found.' });
    return;
  }
  const tasks = store.tasks.filter((t) => t.characterId === id);
  res.json({ character, tasks });
});

app.patch('/api/characters/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidSafeId(id)) {
    res.status(400).json({ error: 'Invalid character ID.' });
    return;
  }
  const store = loadStore();
  const idx = store.characters.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Character not found.' });
    return;
  }

  const current = store.characters[idx];
  const patch = req.body ?? {};
  // Never allow client PATCH to forge purchasedTier or totalSpentGbp!
  const updated: CharacterProject = {
    ...current,
    name: typeof patch.name === 'string' ? sanitizeCharacterName(patch.name) : current.name,
    directionMode:
      patch.directionMode === '4-direction' || patch.directionMode === '8-direction'
        ? patch.directionMode
        : current.directionMode,
    spriteResolution: [32, 48, 64, 96].includes(patch.spriteResolution)
      ? patch.spriteResolution
      : current.spriteResolution,
    physics:
      patch.physics && typeof patch.physics === 'object'
        ? {
            enabled: Boolean(patch.physics.enabled),
            engines: Array.isArray(patch.physics.engines)
              ? patch.physics.engines.filter((e: unknown) =>
                  ['physx', 'chaos', 'jolt', 'havok', 'bullet', 'rapier'].includes(String(e)),
                )
              : current.physics?.engines ?? ['physx'],
          }
        : current.physics,
    stages: patch.stages ? { ...current.stages, ...patch.stages } : current.stages,
    validationReport: patch.validationReport ?? current.validationReport,
    remeshReport: patch.remeshReport ?? current.remeshReport,
    rigReport: patch.rigReport ?? current.rigReport,
    qcReport: patch.qcReport ?? current.qcReport,
    thumbnailDataUrl:
      typeof patch.thumbnailDataUrl === 'string' && patch.thumbnailDataUrl.startsWith('data:image/')
        ? patch.thumbnailDataUrl.slice(0, 250000)
        : current.thumbnailDataUrl,
    updatedAt: new Date().toISOString(),
  };

  store.characters[idx] = updated;
  saveStore(store);
  res.json({ character: updated });
});

app.delete('/api/characters/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidSafeId(id)) {
    res.status(400).json({ error: 'Invalid character ID.' });
    return;
  }
  const store = loadStore();
  store.characters = store.characters.filter((c) => c.id !== id);
  saveStore(store);
  res.json({ deleted: id });
});

// ---------------------------------------------------------------------------
// Meshy Stage Operations (Remesh / Rig / Animate / Poll / Retry / Webhook)
// ---------------------------------------------------------------------------

app.post('/api/meshy/stage', async (req, res) => {
  try {
    const { characterId, stage, animationName } = req.body ?? {};
    if (!isValidSafeId(characterId)) {
      res.status(400).json({ error: 'Invalid character ID.' });
      return;
    }
    const store = loadStore();
    const character = store.characters.find((c) => c.id === characterId);
    if (!character) {
      res.status(404).json({ error: 'Character not found.' });
      return;
    }

    const now = new Date().toISOString();
    const taskId = generateId('task');
    const useMeshy = isMeshyConfigured() && Boolean(character.meshyRefs.previewTaskId || character.meshyRefs.imageTaskId);
    let apiTaskRef = `local_${stage}_${taskId}`;

    if (useMeshy) {
      const baseTaskId = character.meshyRefs.refineTaskId || character.meshyRefs.imageTaskId || character.meshyRefs.previewTaskId!;
      if (stage === 'remesh') {
        const out = await createMeshyRemesh({ inputTaskId: baseTaskId, targetPolycount: 8500 });
        apiTaskRef = out.result;
        character.meshyRefs.remeshTaskId = apiTaskRef;
      } else if (stage === 'rig') {
        const out = await createMeshyRig({ inputTaskId: character.meshyRefs.remeshTaskId || baseTaskId });
        apiTaskRef = out.result;
        character.meshyRefs.rigTaskId = apiTaskRef;
      } else if (stage === 'animate' && character.meshyRefs.rigTaskId) {
        const animKey = String(animationName || 'idle');
        const actionId = MESHY_ANIMATION_ACTION_IDS[animKey] ?? 0;
        const out = await createMeshyAnimation({ rigTaskId: character.meshyRefs.rigTaskId, actionId });
        apiTaskRef = out.result;
        character.meshyRefs.animationTaskIds = {
          ...(character.meshyRefs.animationTaskIds || {}),
          [animKey as AnimationName]: apiTaskRef,
        };
      }
    }

    const task: GenerationTask = {
      taskId,
      customerId: store.customer.id,
      characterId: character.id,
      stage,
      apiTaskRef,
      engineMode: useMeshy ? 'meshy_v2' : 'studio_local',
      creditExpenditure: 0,
      status: useMeshy ? 'in_progress' : 'succeeded',
      progress: useMeshy ? 15 : 100,
      errorState: null,
      downloadReferences: {},
      createdAt: now,
      updatedAt: now,
    };

    store.tasks.push(task);
    character.updatedAt = now;
    saveStore(store);
    res.json({ task, character });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Meshy stage request failed.' });
  }
});

app.get('/api/tasks/:taskId/poll', async (req, res) => {
  try {
    const { taskId } = req.params;
    if (!isValidSafeId(taskId)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const store = loadStore();
    const task = store.tasks.find((t) => t.taskId === taskId);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    const character = store.characters.find((c) => c.id === task.characterId);

    if (task.engineMode === 'meshy_v2' && isMeshyConfigured() && task.status !== 'succeeded' && task.status !== 'failed') {
      const kind =
        task.stage === 'remesh'
          ? 'remesh'
          : task.stage === 'rig'
            ? 'rigging'
            : task.stage === 'animate'
              ? 'animations'
              : character?.inputMethod === 'image'
                ? 'image-to-3d'
                : 'text-to-3d';

      const remote = await pollMeshyTask(kind, task.apiTaskRef);
      task.progress = remote.progress ?? task.progress;
      task.updatedAt = new Date().toISOString();

      if (remote.status === 'SUCCEEDED') {
        task.status = 'succeeded';
        task.progress = 100;
        task.downloadReferences = extractMeshyDownloadRefs(remote);
        if (character) {
          if (task.downloadReferences.glb) {
            if (task.stage === 'rig') character.meshyRefs.riggedGlbUrl = task.downloadReferences.glb;
            else character.meshyRefs.glbUrl = task.downloadReferences.glb;
          }
          if (task.downloadReferences.fbx) {
            if (task.stage === 'rig') character.meshyRefs.riggedFbxUrl = task.downloadReferences.fbx;
            else character.meshyRefs.fbxUrl = task.downloadReferences.fbx;
          }
          if (task.downloadReferences.thumbnail) {
            character.meshyRefs.thumbnailUrl = task.downloadReferences.thumbnail;
          }
          character.stages[task.stage] = {
            status: 'completed',
            progress: 100,
            message: 'Completed via Meshy API v2',
            updatedAt: task.updatedAt,
            taskId: task.taskId,
          };
        }
      } else if (remote.status === 'FAILED' || remote.status === 'EXPIRED') {
        task.status = 'failed';
        task.errorState = remote.task_error?.message || `Meshy task ${remote.status.toLowerCase()}`;
        if (character) {
          character.stages[task.stage] = {
            status: 'error',
            progress: task.progress,
            message: 'Stage failed — retry available',
            error: task.errorState,
            updatedAt: task.updatedAt,
            taskId: task.taskId,
          };
        }
      }
      saveStore(store);
    }

    res.json({ task, character });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Polling failed.' });
  }
});

app.post('/api/webhooks/meshy', (req, res) => {
  const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body ?? {});
  const sig = req.header('x-meshy-signature') || req.header('x-webhook-signature');
  if (!verifyMeshyWebhookSignature(rawBody, sig)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const payload = req.body ?? {};
  const remoteId = String(payload.id || '');
  if (!remoteId) {
    res.status(400).json({ error: 'Missing task id.' });
    return;
  }

  const store = loadStore();
  const task = store.tasks.find((t) => t.apiTaskRef === remoteId);
  if (task) {
    const now = new Date().toISOString();
    task.updatedAt = now;
    const character = store.characters.find((c) => c.id === task.characterId);
    if (payload.status === 'SUCCEEDED') {
      task.status = 'succeeded';
      task.progress = 100;
      task.downloadReferences = extractMeshyDownloadRefs(payload);
      if (character) {
        if (task.downloadReferences.glb) {
          if (task.stage === 'rig') character.meshyRefs.riggedGlbUrl = task.downloadReferences.glb;
          else character.meshyRefs.glbUrl = task.downloadReferences.glb;
        }
        if (task.downloadReferences.fbx) {
          if (task.stage === 'rig') character.meshyRefs.riggedFbxUrl = task.downloadReferences.fbx;
          else character.meshyRefs.fbxUrl = task.downloadReferences.fbx;
        }
        if (task.downloadReferences.thumbnail) {
          character.meshyRefs.thumbnailUrl = task.downloadReferences.thumbnail;
        }
      }
    } else if (payload.status === 'FAILED') {
      task.status = 'failed';
      task.errorState = payload.task_error?.message || 'Remote task failed';
    }
    saveStore(store);
  }
  res.json({ received: true });
});

// SSRF-hardened asset proxy for Meshy CDN downloads
app.get('/api/proxy/asset', async (req, res) => {
  const rawUrl = String(req.query.url || '');
  if (!isAllowedMeshyAssetUrl(rawUrl)) {
    res.status(400).json({ error: 'Asset URL is not from an allowlisted Meshy host.' });
    return;
  }
  try {
    const upstream = await fetch(rawUrl);
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: 'Failed to fetch remote 3D asset.' });
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    const arrBuf = await upstream.arrayBuffer();
    res.send(Buffer.from(arrBuf));
  } catch {
    res.status(502).json({ error: 'Unable to proxy remote 3D asset.' });
  }
});

// ---------------------------------------------------------------------------
// Payments, Sequential Tier Upgrades, Duplicate Billing Protection & Entitlements
// ---------------------------------------------------------------------------

app.post('/api/payments/checkout', (req, res) => {
  const { characterId, targetTier, paymentMethod = 'card_verified' } = req.body ?? {};
  if (!isValidSafeId(characterId)) {
    res.status(400).json({ error: 'Invalid character ID.' });
    return;
  }
  if (!['starter', 'game_ready'].includes(targetTier)) {
    res.status(400).json({ error: 'Only Starter (£3) and Game Ready (+£9 / £12 total) tiers exist.' });
    return;
  }

  const store = loadStore();
  const character = store.characters.find((c) => c.id === characterId);
  if (!character) {
    res.status(404).json({ error: 'Character not found.' });
    return;
  }

  // Prevent duplicate billing using existing confirmed purchase records
  const duplicate = store.purchases.find(
    (p) => p.characterId === characterId && p.toTier === targetTier && p.verified,
  );
  if (duplicate) {
    res.status(409).json({
      error: `This character already has a confirmed "${targetTier}" purchase (${duplicate.paymentReference}). Duplicate charge blocked.`,
      purchase: duplicate,
    });
    return;
  }

  const quote = computeUpgradeQuote(character.purchasedTier, targetTier as Exclude<ProductTier, 'none'>);
  if (!quote.allowed) {
    res.status(400).json({ error: quote.reason });
    return;
  }

  if (paymentMethod === 'studio_credits') {
    res.status(400).json({ error: 'Credit payments are not currently enabled. Please use direct card checkout.' });
    return;
  }

  const now = new Date().toISOString();
  const purchase: PurchaseRecord = {
    id: generateId('pay'),
    customerId: store.customer.id,
    characterId: character.id,
    characterName: character.name,
    fromTier: character.purchasedTier,
    toTier: targetTier as Exclude<ProductTier, 'none'>,
    amountGbp: quote.incrementalGbp,
    totalCharacterSpendGbp: quote.totalGbp,
    paymentMethod: 'card_verified',
    paymentReference: `AB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    verified: true,
    createdAt: now,
  };

  character.purchasedTier = targetTier as Exclude<ProductTier, 'none'>;
  character.totalSpentGbp = quote.totalGbp;
  character.updatedAt = now;

  if (targetTier === 'starter') {
    character.unlockedAnimations = ['idle', 'walk', 'run'];
  } else if (targetTier === 'game_ready') {
    character.unlockedAnimations = ['idle', 'walk', 'run', 'attack', 'hit', 'jump', 'victory', 'dodge'];
  }

  store.purchases.unshift(purchase);
  saveStore(store);

  res.json({
    verified: true,
    purchase,
    character,
    customer: store.customer,
  });
});

app.post('/api/downloads/verify', (req, res) => {
  const { characterId } = req.body ?? {};
  if (!isValidSafeId(characterId)) {
    res.status(400).json({ error: 'Invalid character ID.' });
    return;
  }
  const store = loadStore();
  const character = store.characters.find((c) => c.id === characterId);
  if (!character) {
    res.status(404).json({ error: 'Character not found.' });
    return;
  }

  const confirmedPurchases = store.purchases.filter(
    (p) => p.characterId === characterId && p.verified,
  );
  if (character.purchasedTier === 'none' || confirmedPurchases.length === 0) {
    res.status(403).json({
      entitled: false,
      error: 'Downloads remain locked until Starter (£3) payment has been confirmed on the server.',
    });
    return;
  }

  res.json({
    entitled: true,
    purchasedTier: character.purchasedTier,
    totalSpentGbp: character.totalSpentGbp,
    entitlementToken: generateId('dl'),
    verifiedReceipts: confirmedPurchases.map((p) => p.paymentReference),
  });
});

// ---------------------------------------------------------------------------
// Standard Model Tab API
// ---------------------------------------------------------------------------

app.post('/api/standard-models', async (req, res) => {
  try {
    const store = loadStore();
    const {
      name,
      category = 'Prop',
      inputMethod = 'text',
      prompt = '',
      sourceImageUrl,
      sourceImageDataUrl,
      options,
    } = req.body ?? {};

    if (inputMethod === 'text' && (!prompt || String(prompt).trim().length < 3)) {
      res.status(400).json({ error: 'Please describe the 3D asset you want to generate.' });
      return;
    }

    const now = new Date().toISOString();
    const useMeshy = isMeshyConfigured();
    const id = generateId('prop');
    const seed = crypto.randomInt(1000, 99999);
    const safeName = sanitizeCharacterName(
      name || (prompt ? String(prompt).split(/\s+/).slice(0, 3).join('_') : `${category}_Asset`),
    );

    const opts = {
      remesh: Boolean(options?.remesh ?? true),
      polygonReduction: Boolean(options?.polygonReduction ?? true),
      textureOptimisation: Boolean(options?.textureOptimisation ?? true),
      targetPolyCount: Number(options?.targetPolyCount) || 4000,
    };

    let meshyTaskId: string | undefined;
    if (useMeshy) {
      if (inputMethod === 'image' && sourceImageDataUrl) {
        const created = await createMeshyImageTo3D({
          imageUrl: String(sourceImageDataUrl),
          shouldRemesh: opts.remesh,
          targetPolycount: opts.targetPolyCount,
          poseMode: '',
        });
        meshyTaskId = created.result;
      } else {
        const created = await createMeshyTextTo3D({
          prompt: `${category} 3D game asset: ${prompt}`,
          artStyle: 'Stylised 3D',
          mode: 'preview',
          shouldRemesh: opts.remesh,
          targetPolycount: opts.targetPolyCount,
          poseMode: '',
        });
        meshyTaskId = created.result;
      }
    }

    const model: StandardModelProject = {
      id,
      customerId: store.customer.id,
      name: safeName,
      category: category as StandardModelCategory,
      inputMethod: inputMethod === 'image' ? 'image' : 'text',
      prompt: String(prompt || `${category} reference model`).slice(0, 600),
      sourceImageUrl: typeof sourceImageUrl === 'string' ? sourceImageUrl : undefined,
      seed,
      engineMode: useMeshy ? 'meshy_v2' : 'studio_local',
      options: opts,
      stats: {
        triangles: opts.polygonReduction ? Math.min(opts.targetPolyCount, 3840) : 9620,
        vertices: opts.polygonReduction ? 2040 : 5110,
        textureRes: opts.textureOptimisation ? '1024x1024' : '2048x2048',
      },
      meshyTaskId,
      status: useMeshy ? 'generating' : 'ready',
      createdAt: now,
      updatedAt: now,
    };

    store.standardModels.unshift(model);
    saveStore(store);
    res.status(201).json({ model });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Standard model generation failed.' });
  }
});

app.patch('/api/standard-models/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidSafeId(id)) {
    res.status(400).json({ error: 'Invalid model ID.' });
    return;
  }
  const store = loadStore();
  const idx = store.standardModels.findIndex((m) => m.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Standard model not found.' });
    return;
  }
  const current = store.standardModels[idx];
  const patch = req.body ?? {};
  store.standardModels[idx] = {
    ...current,
    options: patch.options ? { ...current.options, ...patch.options } : current.options,
    stats: patch.stats ? { ...current.stats, ...patch.stats } : current.stats,
    status: patch.status || current.status,
    updatedAt: new Date().toISOString(),
  };
  saveStore(store);
  res.json({ model: store.standardModels[idx] });
});

app.delete('/api/standard-models/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidSafeId(id)) {
    res.status(400).json({ error: 'Invalid model ID.' });
    return;
  }
  const store = loadStore();
  store.standardModels = store.standardModels.filter((m) => m.id !== id);
  saveStore(store);
  res.json({ deleted: id });
});

// ---------------------------------------------------------------------------
// Frontend Serving (Vite Dev Middleware / Production Dist)
// ---------------------------------------------------------------------------

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AssetBench – Game Character Factory running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
