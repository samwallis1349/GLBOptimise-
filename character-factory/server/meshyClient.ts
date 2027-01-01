import crypto from 'crypto';

const MESHY_BASE_URL = 'https://api.meshy.ai';

const ALLOWED_ASSET_HOSTS = new Set([
  'assets.meshy.ai',
  'api.meshy.ai',
  'cdn.meshy.ai',
]);

export function isMeshyConfigured(): boolean {
  return Boolean(process.env.MESHY_API_KEY && process.env.MESHY_API_KEY.trim().length > 8);
}

function getMeshyHeaders(): Record<string, string> {
  const key = process.env.MESHY_API_KEY?.trim();
  if (!key) {
    throw new Error('MESHY_API_KEY is not configured on the server.');
  }
  return {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };
}

export interface MeshyTextTo3DParams {
  prompt: string;
  artStyle?: string;
  mode?: 'preview' | 'refine';
  previewTaskId?: string;
  poseMode?: 't-pose' | 'a-pose' | '';
  shouldRemesh?: boolean;
  targetPolycount?: number;
}

export interface MeshyImageTo3DParams {
  imageUrl: string; // data URI or HTTPS URL
  shouldTexture?: boolean;
  shouldRemesh?: boolean;
  targetPolycount?: number;
  poseMode?: 't-pose' | 'a-pose' | '';
}

export interface MeshyRemeshParams {
  inputTaskId: string;
  targetFormats?: ('glb' | 'fbx')[];
  topology?: 'quad' | 'triangle';
  targetPolycount?: number;
}

export interface MeshyRigParams {
  inputTaskId: string;
  heightMeters?: number;
}

export interface MeshyAnimationParams {
  rigTaskId: string;
  actionId: number;
}

// Standard Meshy v1/v2 animation action IDs for humanoid locomotion & combat
export const MESHY_ANIMATION_ACTION_IDS: Record<string, number> = {
  idle: 0,
  walk: 1,
  run: 14,
  attack: 91,
  hit: 96,
  jump: 35,
  victory: 55,
  dodge: 42,
};

async function meshyRequest<T>(endpoint: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  const res = await fetch(`${MESHY_BASE_URL}${endpoint}`, {
    method,
    headers: getMeshyHeaders(),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Meshy API ${res.status}: ${text.slice(0, 300)}`);
  }
  return JSON.parse(text) as T;
}

interface RawMeshyCreateResponse {
  id?: string;
  result?: string;
}

function extractMeshyTaskId(data: RawMeshyCreateResponse, label: string): { result: string } {
  const id = typeof data?.id === 'string' && data.id.trim()
    ? data.id.trim()
    : typeof data?.result === 'string' && data.result.trim()
      ? data.result.trim()
      : '';
  if (!id) {
    throw new Error(`Meshy ${label} response did not include a task ID.`);
  }
  return { result: id };
}

export async function createMeshyTextTo3D(params: MeshyTextTo3DParams): Promise<{ result: string }> {
  const styleMap: Record<string, string> = {
    'Stylised 3D': 'sculpture',
    Realistic: 'realistic',
    Cartoon: 'sculpture',
    'Low-poly': 'sculpture',
    Fantasy: 'sculpture',
    'Sci-fi': 'realistic',
  };

  const payload: Record<string, unknown> =
    params.mode === 'refine' && params.previewTaskId
      ? {
          mode: 'refine',
          preview_task_id: params.previewTaskId,
          texture_model: 'meshy-6-lite',
          enable_pbr: true,
        }
      : {
          mode: 'preview',
          prompt: `${params.prompt}. Neutral T-pose or A-pose, symmetrical limbs, full body standing character ready for 3D skeletal rigging, fitted clothing, no weapons, no bags or backpacks, no large gowns or long capes.`,
          art_style: styleMap[params.artStyle || 'Stylised 3D'] || 'sculpture',
          ai_model: 'meshy-6-lite',
          topology: 'quad',
          target_polycount: params.targetPolycount ?? 18000,
          should_remesh: params.shouldRemesh ?? true,
          pose_mode: params.poseMode ?? 't-pose',
        };

  const data = await meshyRequest<RawMeshyCreateResponse>('/openapi/v2/text-to-3d', 'POST', payload);
  return extractMeshyTaskId(data, 'text-to-3d');
}

export async function createMeshyImageTo3D(params: MeshyImageTo3DParams): Promise<{ result: string }> {
  const shouldTexture = params.shouldTexture ?? true;
  const data = await meshyRequest<RawMeshyCreateResponse>('/openapi/v2/image-to-3d', 'POST', {
    image_url: params.imageUrl,
    ai_model: 'meshy-6-lite',
    topology: 'quad',
    target_polycount: params.targetPolycount ?? 18000,
    should_remesh: params.shouldRemesh ?? true,
    should_texture: shouldTexture,
    ...(shouldTexture ? { texture_model: 'meshy-6-lite', enable_pbr: true } : {}),
    pose_mode: params.poseMode ?? 't-pose',
  });
  return extractMeshyTaskId(data, 'image-to-3d');
}

export async function createMeshyRemesh(params: MeshyRemeshParams): Promise<{ result: string }> {
  const data = await meshyRequest<RawMeshyCreateResponse>('/openapi/v1/remesh', 'POST', {
    input_task_id: params.inputTaskId,
    target_formats: params.targetFormats ?? ['glb', 'fbx'],
    topology: params.topology ?? 'quad',
    target_polycount: params.targetPolycount ?? 8500,
  });
  return extractMeshyTaskId(data, 'remesh');
}

export async function createMeshyRig(params: MeshyRigParams): Promise<{ result: string }> {
  const data = await meshyRequest<RawMeshyCreateResponse>('/openapi/v1/rigging', 'POST', {
    input_task_id: params.inputTaskId,
    height_meters: params.heightMeters ?? 1.75,
  });
  return extractMeshyTaskId(data, 'rigging');
}

export async function createMeshyAnimation(params: MeshyAnimationParams): Promise<{ result: string }> {
  const data = await meshyRequest<RawMeshyCreateResponse>('/openapi/v1/animations', 'POST', {
    rig_task_id: params.rigTaskId,
    action_id: params.actionId,
  });
  return extractMeshyTaskId(data, 'animations');
}

export interface MeshyTaskResponse {
  id: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED';
  progress?: number;
  model_urls?: {
    glb?: string;
    fbx?: string;
    obj?: string;
    usdz?: string;
  };
  thumbnail_url?: string;
  texture_urls?: Array<Record<string, string>>;
  output?: {
    model_urls?: {
      glb?: string;
      fbx?: string;
      obj?: string;
      usdz?: string;
    };
    thumbnail_url?: string;
    texture_urls?: Array<Record<string, string>>;
  };
  result?: {
    rigged_character_glb_url?: string;
    rigged_character_fbx_url?: string;
    animation_glb_url?: string;
    animation_fbx_url?: string;
  };
  task_error?: { message?: string } | null;
}

export function extractMeshyDownloadRefs(remote: MeshyTaskResponse): {
  glb?: string;
  fbx?: string;
  thumbnail?: string;
} {
  return {
    glb:
      remote.output?.model_urls?.glb ||
      remote.model_urls?.glb ||
      remote.result?.rigged_character_glb_url ||
      remote.result?.animation_glb_url,
    fbx:
      remote.output?.model_urls?.fbx ||
      remote.model_urls?.fbx ||
      remote.result?.rigged_character_fbx_url ||
      remote.result?.animation_fbx_url,
    thumbnail: remote.output?.thumbnail_url || remote.thumbnail_url,
  };
}

export async function pollMeshyTask(
  kind: 'text-to-3d' | 'image-to-3d' | 'remesh' | 'rigging' | 'animations',
  taskId: string,
): Promise<MeshyTaskResponse> {
  const encodedId = encodeURIComponent(taskId);
  const pathMap: Record<typeof kind, string> = {
    'text-to-3d': `/openapi/v2/text-to-3d/${encodedId}`,
    // Meshy API v2 image-to-3d tasks are polled via the central /openapi/v2/tasks/{id} route
    'image-to-3d': `/openapi/v2/tasks/${encodedId}`,
    remesh: `/openapi/v1/remesh/${encodedId}`,
    rigging: `/openapi/v1/rigging/${encodedId}`,
    animations: `/openapi/v1/animations/${encodedId}`,
  };

  try {
    return await meshyRequest<MeshyTaskResponse>(pathMap[kind], 'GET');
  } catch (err) {
    // Fallback to central v2 tasks endpoint if a v2 task returns 404 on a kind-specific route
    if (kind !== 'image-to-3d' && err instanceof Error && err.message.includes('Meshy API 404')) {
      return meshyRequest<MeshyTaskResponse>(`/openapi/v2/tasks/${encodedId}`, 'GET');
    }
    throw err;
  }
}

export function verifyMeshyWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = process.env.MESHY_WEBHOOK_SECRET?.trim();
  if (!secret) return true; // If no webhook secret configured, accept in dev mode
  if (!signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signatureHeader, 'utf-8');
  const expBuf = Buffer.from(expected, 'utf-8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function isAllowedMeshyAssetUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_ASSET_HOSTS.has(host)) return true;
    if (host.endsWith('.meshy.ai')) return true;
    return false;
  } catch {
    return false;
  }
}
