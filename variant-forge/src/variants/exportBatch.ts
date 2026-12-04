import * as THREE from 'three';
import JSZip from 'jszip';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { hexToRgb } from './modelAnalyzer';
import { applyVariationToModel, type BaselineMaterialInfo } from './variationEngine';
import type {
  DetectedPart,
  ExportFormats,
  ExportProgress,
  ImportedTexture,
  ModelVariation,
} from './types';

function slugifyFile(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'model'
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportGltfBuffer(root: THREE.Object3D, binary: boolean): Promise<ArrayBuffer | string> {
  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          resolve(JSON.stringify(result, null, 2));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error('GLTF export failed')),
      { binary }
    );
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function textureToPngBytes(tex: THREE.Texture): Uint8Array | null {
  const img = tex.image as
    | HTMLCanvasElement
    | HTMLImageElement
    | ImageBitmap
    | undefined;
  if (!img) return null;

  if (img instanceof HTMLCanvasElement) {
    return dataUrlToUint8Array(img.toDataURL('image/png'));
  }

  const w = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
  if (!w || !h) return null;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
  return dataUrlToUint8Array(canvas.toDataURL('image/png'));
}

function pad4(n: number): number {
  return (n + 3) & ~3;
}

interface GltfJsonDocument {
  asset?: Record<string, unknown>;
  extensionsUsed?: string[];
  extensions?: Record<string, unknown>;
  buffers?: Array<{ byteLength: number; uri?: string }>;
  bufferViews?: Array<{
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
    target?: number;
  }>;
  images?: Array<{
    bufferView?: number;
    mimeType?: string;
    name?: string;
    uri?: string;
  }>;
  samplers?: Array<{
    magFilter?: number;
    minFilter?: number;
    wrapS?: number;
    wrapT?: number;
  }>;
  textures?: Array<{
    sampler?: number;
    source?: number;
    name?: string;
  }>;
  materials?: Array<Record<string, unknown>>;
  nodes?: Array<{
    mesh?: number;
    name?: string;
    extras?: Record<string, unknown>;
    [key: string]: unknown;
  }>;
  meshes?: Array<{
    name?: string;
    extras?: Record<string, unknown>;
    primitives: Array<{
      material?: number;
      extensions?: Record<string, unknown>;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

function unpackGlb(glb: ArrayBuffer): { json: GltfJsonDocument; bin: Uint8Array } {
  const view = new DataView(glb);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error('Invalid GLB header during multi-variant packaging.');
  }

  const jsonLen = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonType !== 0x4e4f534a) {
    throw new Error('Missing JSON chunk in GLB container.');
  }

  const jsonBytes = new Uint8Array(glb, 20, jsonLen);
  const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
  const json = JSON.parse(jsonText) as GltfJsonDocument;

  const binOffset = 20 + jsonLen;
  let bin = new Uint8Array(0);
  if (binOffset + 8 <= glb.byteLength) {
    const binLen = view.getUint32(binOffset, true);
    const binType = view.getUint32(binOffset + 4, true);
    if (binType === 0x004e4942) {
      bin = new Uint8Array(glb, binOffset + 8, binLen);
    }
  }

  return { json, bin };
}

function packGlb(json: GltfJsonDocument, binChunks: Uint8Array[]): ArrayBuffer {
  const totalBinRaw = binChunks.reduce((sum, c) => sum + c.byteLength, 0);
  const totalBinPadded = pad4(totalBinRaw);

  if (!json.buffers || json.buffers.length === 0) {
    json.buffers = [{ byteLength: totalBinPadded }];
  } else {
    json.buffers[0].byteLength = totalBinPadded;
  }

  const jsonRaw = new TextEncoder().encode(JSON.stringify(json));
  const jsonPaddedLen = pad4(jsonRaw.byteLength);

  const hasBin = totalBinPadded > 0;
  const totalLength = 12 + 8 + jsonPaddedLen + (hasBin ? 8 + totalBinPadded : 0);
  const out = new ArrayBuffer(totalLength);
  const outView = new DataView(out);
  const outBytes = new Uint8Array(out);

  // 12-byte GLB header
  outView.setUint32(0, 0x46546c67, true); // 'glTF'
  outView.setUint32(4, 2, true); // glTF 2.0
  outView.setUint32(8, totalLength, true);

  // JSON chunk (0x4E4F534A), padded with spaces (0x20)
  outView.setUint32(12, jsonPaddedLen, true);
  outView.setUint32(16, 0x4e4f534a, true);
  outBytes.set(jsonRaw, 20);
  for (let i = jsonRaw.byteLength; i < jsonPaddedLen; i += 1) {
    outBytes[20 + i] = 0x20;
  }

  // BIN chunk (0x004E4942), padded with zeroes (0x00)
  if (hasBin) {
    const binHeaderPos = 20 + jsonPaddedLen;
    outView.setUint32(binHeaderPos, totalBinPadded, true);
    outView.setUint32(binHeaderPos + 4, 0x004e4942, true);
    let cursor = binHeaderPos + 8;
    for (const chunk of binChunks) {
      outBytes.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
  }

  return out;
}

/**
 * Builds ONE single glTF 2.0 Binary (.glb) model containing ALL N colour/texture variants
 * across every element using the official Khronos `KHR_materials_variants` extension.
 *
 * Compatible with Blender, Three.js, <model-viewer>, Babylon.js, Unity, Unreal, and Shopify 3D.
 */
export async function buildMultiVariantGlbBuffer(
  root: THREE.Object3D,
  parts: DetectedPart[],
  variations: ModelVariation[],
  baselineMaterials: Map<string, BaselineMaterialInfo>,
  importedTextures: ImportedTexture[],
  onProgress?: (progress: ExportProgress) => void
): Promise<ArrayBuffer> {
  if (variations.length === 0) {
    throw new Error('No variations available to export.');
  }

  // 1. Tag every Three.js Mesh with its UUID so we can map glTF meshes back 1:1
  const meshByUuid = new Map<string, THREE.Mesh>();
  const taggedMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.__abMeshUuid = obj.uuid;
      meshByUuid.set(obj.uuid, obj);
      taggedMeshes.push(obj);
    }
  });

  try {
    // 2. Apply Variant #01 cleanly and export base geometry + hierarchy ONCE
    onProgress?.({
      current: 1,
      total: variations.length + 1,
      label: 'Building base 3D geometry…',
    });

    applyVariationToModel(root, parts, variations[0], baselineMaterials, importedTextures, {
      selectedPartIds: [],
    });

    const baseGlb = (await exportGltfBuffer(root, true)) as ArrayBuffer;
    const { json, bin } = unpackGlb(baseGlb);

    // 3. Map glTF mesh indices back to live Three.js mesh UUIDs
    const gltfMeshToUuid = new Map<number, string>();
    (json.nodes ?? []).forEach((node) => {
      if (typeof node.mesh === 'number' && typeof node.extras?.__abMeshUuid === 'string') {
        gltfMeshToUuid.set(node.mesh, node.extras.__abMeshUuid);
      }
    });
    (json.meshes ?? []).forEach((m, idx) => {
      if (!gltfMeshToUuid.has(idx) && typeof m.extras?.__abMeshUuid === 'string') {
        gltfMeshToUuid.set(idx, m.extras.__abMeshUuid);
      }
    });

    // Cleanly strip temporary __abMeshUuid keys from exported JSON
    (json.nodes ?? []).forEach((node) => {
      if (node.extras && '__abMeshUuid' in node.extras) {
        delete node.extras.__abMeshUuid;
        if (Object.keys(node.extras).length === 0) delete node.extras;
      }
    });
    (json.meshes ?? []).forEach((m) => {
      if (m.extras && '__abMeshUuid' in m.extras) {
        delete m.extras.__abMeshUuid;
        if (Object.keys(m.extras).length === 0) delete m.extras;
      }
    });

    // Initialize glTF arrays for appending deduplicated variant materials & textures
    const binChunks: Uint8Array[] = [];
    let binCursor = 0;
    if (bin.byteLength > 0) {
      const paddedLen = pad4(bin.byteLength);
      if (paddedLen === bin.byteLength) {
        binChunks.push(bin);
      } else {
        const padded = new Uint8Array(paddedLen);
        padded.set(bin);
        binChunks.push(padded);
      }
      binCursor = paddedLen;
    }

    json.bufferViews = json.bufferViews ?? [];
    json.images = json.images ?? [];
    json.samplers = json.samplers ?? [];
    json.textures = json.textures ?? [];
    json.materials = json.materials ?? [];
    json.extensionsUsed = json.extensionsUsed ?? [];
    json.extensions = json.extensions ?? {};

    if (!json.extensionsUsed.includes('KHR_materials_variants')) {
      json.extensionsUsed.push('KHR_materials_variants');
    }

    json.extensions.KHR_materials_variants = {
      variants: variations.map((v) => ({
        name: `${v.label} · ${v.summary}`,
      })),
    };

    const appendBytes = (bytes: Uint8Array): { byteOffset: number; byteLength: number } => {
      const byteOffset = binCursor;
      const byteLength = bytes.byteLength;
      const paddedLen = pad4(byteLength);
      if (paddedLen === byteLength) {
        binChunks.push(bytes);
      } else {
        const padded = new Uint8Array(paddedLen);
        padded.set(bytes);
        binChunks.push(padded);
      }
      binCursor += paddedLen;
      return { byteOffset, byteLength };
    };

    // Track which meshes have non-destructive masked regions (their CanvasTexture redraws per variant)
    const regionMeshUuids = new Set(
      parts.filter((p) => p.isSurfaceRegion).map((p) => p.meshUuid)
    );

    const samplerCache = new Map<string, number>();
    const textureCache = new Map<string, number>();
    const materialCache = new Map<string, number>();

    const getOrCreateSampler = (wrapS: number, wrapT: number): number => {
      const key = `${wrapS}:${wrapT}`;
      const existing = samplerCache.get(key);
      if (existing !== undefined) return existing;
      const idx = json.samplers!.length;
      json.samplers!.push({
        magFilter: 9729,
        minFilter: 9987,
        wrapS,
        wrapT,
      });
      samplerCache.set(key, idx);
      return idx;
    };

    const getOrCreateTextureIndex = (
      tex: THREE.Texture,
      meshUuid: string,
      vIdx: number
    ): number | null => {
      const isDynamicRegionCanvas =
        regionMeshUuids.has(meshUuid) && tex instanceof THREE.CanvasTexture;
      const cacheKey = isDynamicRegionCanvas ? `${tex.uuid}:v${vIdx}` : tex.uuid;
      const cached = textureCache.get(cacheKey);
      if (cached !== undefined) return cached;

      const pngBytes = textureToPngBytes(tex);
      if (!pngBytes || pngBytes.byteLength === 0) return null;

      const { byteOffset, byteLength } = appendBytes(pngBytes);
      const bufferViewIdx = json.bufferViews!.length;
      json.bufferViews!.push({
        buffer: 0,
        byteOffset,
        byteLength,
      });

      const imageIdx = json.images!.length;
      json.images!.push({
        bufferView: bufferViewIdx,
        mimeType: 'image/png',
        name: tex.name || `variant_tex_${imageIdx}`,
      });

      const wrapS = tex.wrapS === THREE.ClampToEdgeWrapping ? 33071 : 10497;
      const wrapT = tex.wrapT === THREE.ClampToEdgeWrapping ? 33071 : 10497;
      const samplerIdx = getOrCreateSampler(wrapS, wrapT);

      const texIdx = json.textures!.length;
      json.textures!.push({
        sampler: samplerIdx,
        source: imageIdx,
      });

      textureCache.set(cacheKey, texIdx);
      return texIdx;
    };

    // primitiveKey (`${gltfMeshIdx}:${primIdx}`) -> Map<materialIndex, variantIndices[]>
    const primVariantMap = new Map<string, Map<number, number[]>>();
    const primDefaultMat = new Map<string, number>();

    // 4. Loop through EVERY variation and record exact per-element materials
    for (let vIdx = 0; vIdx < variations.length; vIdx += 1) {
      const variation = variations[vIdx];
      onProgress?.({
        current: vIdx + 1,
        total: variations.length + 1,
        label: `Packing ${variation.label} into multi-variant GLB…`,
      });

      applyVariationToModel(root, parts, variation, baselineMaterials, importedTextures, {
        selectedPartIds: [],
      });

      // Yield briefly on large batches so progress UI stays responsive
      if (vIdx % 5 === 0) {
        await new Promise<void>((r) => window.requestAnimationFrame(() => r()));
      }

      gltfMeshToUuid.forEach((meshUuid, gltfMeshIdx) => {
        const mesh = meshByUuid.get(meshUuid);
        const gltfMesh = json.meshes?.[gltfMeshIdx];
        if (!mesh || !gltfMesh) return;

        const matArray = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

        gltfMesh.primitives.forEach((_prim, primIdx) => {
          const liveMat = (matArray[primIdx] ?? matArray[0]) as
            | THREE.MeshStandardMaterial
            | undefined;
          if (!liveMat || !(liveMat instanceof THREE.MeshStandardMaterial)) return;

          const r = Number(liveMat.color.r.toFixed(4));
          const g = Number(liveMat.color.g.toFixed(4));
          const b = Number(liveMat.color.b.toFixed(4));
          const roughness = Number(liveMat.roughness.toFixed(3));
          const metalness = Number(liveMat.metalness.toFixed(3));
          const doubleSided = liveMat.side === THREE.DoubleSide;

          let texIdx: number | null = null;
          let repX = 1;
          let repY = 1;
          if (liveMat.map) {
            texIdx = getOrCreateTextureIndex(liveMat.map, meshUuid, vIdx);
            repX = Number((liveMat.map.repeat?.x ?? 1).toFixed(3));
            repY = Number((liveMat.map.repeat?.y ?? 1).toFixed(3));
          }

          const matKey = [
            r,
            g,
            b,
            roughness,
            metalness,
            doubleSided ? 1 : 0,
            texIdx ?? -1,
            repX,
            repY,
          ].join('|');

          let matIdx = materialCache.get(matKey);
          if (matIdx === undefined) {
            const pbr: Record<string, unknown> = {
              baseColorFactor: [r, g, b, 1],
              metallicFactor: metalness,
              roughnessFactor: roughness,
            };

            if (texIdx !== null) {
              const texInfo: Record<string, unknown> = { index: texIdx };
              if (Math.abs(repX - 1) > 0.01 || Math.abs(repY - 1) > 0.01) {
                if (!json.extensionsUsed!.includes('KHR_texture_transform')) {
                  json.extensionsUsed!.push('KHR_texture_transform');
                }
                texInfo.extensions = {
                  KHR_texture_transform: {
                    scale: [repX, repY],
                  },
                };
              }
              pbr.baseColorTexture = texInfo;
            }

            const matDef: Record<string, unknown> = {
              name: `${mesh.name || 'Element'}_${variation.label.replace(/\s+/g, '_')}`,
              pbrMetallicRoughness: pbr,
            };
            if (doubleSided) {
              matDef.doubleSided = true;
            }

            matIdx = json.materials!.length;
            json.materials!.push(matDef);
            materialCache.set(matKey, matIdx);
          }

          const primKey = `${gltfMeshIdx}:${primIdx}`;
          if (vIdx === 0) {
            primDefaultMat.set(primKey, matIdx);
          }
          let byMat = primVariantMap.get(primKey);
          if (!byMat) {
            byMat = new Map<number, number[]>();
            primVariantMap.set(primKey, byMat);
          }
          const list = byMat.get(matIdx) ?? [];
          list.push(vIdx);
          byMat.set(matIdx, list);
        });
      });
    }

    // 5. Attach KHR_materials_variants mappings onto every mesh primitive
    primVariantMap.forEach((byMat, primKey) => {
      const [meshStr, primStr] = primKey.split(':');
      const gltfMesh = json.meshes?.[Number(meshStr)];
      const prim = gltfMesh?.primitives[Number(primStr)];
      if (!prim) return;

      const defaultMat = primDefaultMat.get(primKey);
      if (defaultMat !== undefined) {
        prim.material = defaultMat;
      }

      const mappings: Array<{ material: number; variants: number[] }> = [];
      byMat.forEach((variantIndices, materialIdx) => {
        mappings.push({
          material: materialIdx,
          variants: variantIndices,
        });
      });

      prim.extensions = prim.extensions ?? {};
      prim.extensions.KHR_materials_variants = { mappings };
    });

    onProgress?.({
      current: variations.length + 1,
      total: variations.length + 1,
      label: 'Finalizing single multi-variant .glb…',
    });

    return packGlb(json, binChunks);
  } finally {
    taggedMeshes.forEach((m) => {
      delete m.userData.__abMeshUuid;
    });
  }
}

export async function exportMultiVariantGlb(options: {
  modelName: string;
  root: THREE.Object3D;
  parts: DetectedPart[];
  variations: ModelVariation[];
  activeVariation: ModelVariation | null;
  selectedPartIds: string[];
  baselineMaterials: Map<string, BaselineMaterialInfo>;
  importedTextures: ImportedTexture[];
  onProgress?: (progress: ExportProgress) => void;
}): Promise<void> {
  const {
    modelName,
    root,
    parts,
    variations,
    activeVariation,
    selectedPartIds,
    baselineMaterials,
    importedTextures,
    onProgress,
  } = options;

  try {
    const glb = await buildMultiVariantGlbBuffer(
      root,
      parts,
      variations,
      baselineMaterials,
      importedTextures,
      onProgress
    );
    const modelSlug = slugifyFile(modelName);
    const blob = new Blob([glb], { type: 'model/gltf-binary' });
    triggerBlobDownload(blob, `${modelSlug}_${variations.length}-colour-variants.glb`);
  } finally {
    applyVariationToModel(root, parts, activeVariation, baselineMaterials, importedTextures, {
      selectedPartIds,
    });
  }
}

function buildObjAndMtl(
  root: THREE.Object3D,
  parts: DetectedPart[],
  variation: ModelVariation
): { objText: string; mtlText: string } {
  const objExporter = new OBJExporter();
  const rawObj = objExporter.parse(root);

  const mtlLines: string[] = [
    `# ASSET BENCH Variant Forge — ${variation.label}`,
    `# ${variation.summary}`,
    '',
  ];

  const meshNameToMatKey = new Map<string, string>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const matchedPart = parts.find((p) => p.meshUuid === obj.uuid);
    if (!matchedPart) return;
    const assignment = variation.assignments[matchedPart.id];
    const hex = assignment?.hex || matchedPart.initialHex;
    const [r, g, b] = hexToRgb(hex);
    const matKey = `mat_${slugifyFile(matchedPart.name).replace(/-/g, '_')}`;
    meshNameToMatKey.set(obj.name, matKey);

    const roughness = matchedPart.customRoughness ?? matchedPart.roughness;
    mtlLines.push(`newmtl ${matKey}`);
    mtlLines.push(`Ka 0.1500 0.1500 0.1500`);
    mtlLines.push(
      `Kd ${(r / 255).toFixed(4)} ${(g / 255).toFixed(4)} ${(b / 255).toFixed(4)}`
    );
    const spec = Math.max(0.05, 1 - roughness) * 0.45;
    mtlLines.push(`Ks ${spec.toFixed(4)} ${spec.toFixed(4)} ${spec.toFixed(4)}`);
    mtlLines.push(`Ns ${Math.round((1 - roughness) * 90 + 10)}`);
    mtlLines.push(`d 1.0000`);
    mtlLines.push(`illum 2`);
    mtlLines.push('');
  });

  const objLines = rawObj.split('\n');
  const enhancedObj: string[] = [
    `# ASSET BENCH Variant Forge — ${variation.label}`,
    `mtllib ${variation.slug}.mtl`,
  ];

  for (const line of objLines) {
    enhancedObj.push(line);
    if (line.startsWith('o ')) {
      const objName = line.slice(2).trim();
      const matKey = meshNameToMatKey.get(objName);
      if (matKey) {
        enhancedObj.push(`usemtl ${matKey}`);
      }
    }
  }

  return {
    objText: enhancedObj.join('\n'),
    mtlText: mtlLines.join('\n'),
  };
}

export interface ExportBatchOptions {
  modelName: string;
  root: THREE.Object3D;
  parts: DetectedPart[];
  variations: ModelVariation[];
  activeVariation: ModelVariation | null;
  selectedPartIds: string[];
  baselineMaterials: Map<string, BaselineMaterialInfo>;
  importedTextures: ImportedTexture[];
  formats: ExportFormats;
  capturePreview?: () => string | null;
  onProgress?: (progress: ExportProgress) => void;
}

export async function exportVariationsZip({
  modelName,
  root,
  parts,
  variations,
  activeVariation,
  selectedPartIds,
  baselineMaterials,
  importedTextures,
  formats,
  capturePreview,
  onProgress,
}: ExportBatchOptions): Promise<void> {
  if (variations.length === 0) return;

  const zip = new JSZip();
  const modelSlug = slugifyFile(modelName);
  const total = variations.length + (formats.multiVariantGlb ? 1 : 0);

  const glbFolder = formats.glb ? zip.folder('glb') : null;
  const gltfFolder = formats.gltf ? zip.folder('gltf') : null;
  const objFolder = formats.objMtl ? zip.folder('obj') : null;
  const previewFolder = formats.pngPreviews ? zip.folder('previews') : null;

  const manifestEntries: Array<{
    index: number;
    label: string;
    slug: string;
    summary: string;
    files: string[];
    parts: Record<string, { name: string; hex: string; colorName: string; texture: string | null }>;
  }> = [];

  try {
    let multiVariantFilename: string | null = null;
    if (formats.multiVariantGlb) {
      onProgress?.({
        current: 1,
        total,
        label: `Building single multi-variant GLB (${variations.length} variants)…`,
      });
      const multiGlb = await buildMultiVariantGlbBuffer(
        root,
        parts,
        variations,
        baselineMaterials,
        importedTextures
      );
      multiVariantFilename = `${modelSlug}_${variations.length}-colour-variants.glb`;
      zip.file(multiVariantFilename, multiGlb);
    }

    for (let i = 0; i < variations.length; i += 1) {
      const variation = variations[i];
      onProgress?.({
        current: i + 1 + (formats.multiVariantGlb ? 1 : 0),
        total,
        label: `Exporting ${variation.label} (${i + 1}/${variations.length})`,
      });

      applyVariationToModel(root, parts, variation, baselineMaterials, importedTextures, {
        selectedPartIds: [],
      });

      await new Promise<void>((r) => window.requestAnimationFrame(() => r()));

      const exportedFiles: string[] = [];

      if (glbFolder) {
        const glb = await exportGltfBuffer(root, true);
        glbFolder.file(`${variation.slug}.glb`, glb);
        exportedFiles.push(`glb/${variation.slug}.glb`);
      }

      if (gltfFolder) {
        const gltf = await exportGltfBuffer(root, false);
        gltfFolder.file(`${variation.slug}.gltf`, gltf);
        exportedFiles.push(`gltf/${variation.slug}.gltf`);
      }

      if (objFolder) {
        const { objText, mtlText } = buildObjAndMtl(root, parts, variation);
        objFolder.file(`${variation.slug}.obj`, objText);
        objFolder.file(`${variation.slug}.mtl`, mtlText);
        exportedFiles.push(`obj/${variation.slug}.obj`, `obj/${variation.slug}.mtl`);
      }

      if (previewFolder && capturePreview) {
        const dataUrl = capturePreview();
        if (dataUrl) {
          previewFolder.file(`${variation.slug}.png`, dataUrlToUint8Array(dataUrl));
          exportedFiles.push(`previews/${variation.slug}.png`);
        }
      }

      const partSummary: Record<
        string,
        { name: string; hex: string; colorName: string; texture: string | null }
      > = {};
      for (const p of parts) {
        const a = variation.assignments[p.id];
        if (a) {
          partSummary[p.name] = {
            name: p.name,
            hex: a.hex,
            colorName: a.colorName,
            texture: a.textureName,
          };
        }
      }

      manifestEntries.push({
        index: variation.index,
        label: variation.label,
        slug: variation.slug,
        summary: variation.summary,
        files: exportedFiles,
        parts: partSummary,
      });
    }

    if (importedTextures.length > 0) {
      const texFolder = zip.folder('textures');
      importedTextures.forEach((tex, idx) => {
        if (texFolder) {
          texFolder.file(
            `${String(idx + 1).padStart(2, '0')}_${slugifyFile(tex.name)}.png`,
            dataUrlToUint8Array(tex.dataUrl)
          );
        }
      });
    }

    const manifest = {
      generator: 'ASSET BENCH · Variant Forge (assetbench.co.uk)',
      exportedAt: new Date().toISOString(),
      sourceModel: modelName,
      detectedObjects: parts.length,
      variationCount: variations.length,
      multiVariantGlb: multiVariantFilename,
      gltfExtension: formats.multiVariantGlb ? 'KHR_materials_variants' : null,
      formats,
      variations: manifestEntries,
    };

    zip.file('manifest.json', JSON.stringify(manifest, null, 2));
    zip.file(
      'README.txt',
      [
        'ASSET BENCH · VARIANT FORGE — MULTI-VARIANT EXPORT',
        'assetbench.co.uk',
        '==================================================',
        `Source Model:      ${modelName}`,
        `Detected Objects:  ${parts.length}`,
        `Total Variations:  ${variations.length}`,
        multiVariantFilename
          ? `Multi-Variant GLB: ${multiVariantFilename} (1 model with all ${variations.length} KHR_materials_variants)`
          : '',
        `Included Formats:  ${[
          formats.multiVariantGlb && 'Multi-Variant GLB (KHR_materials_variants)',
          formats.glb && 'Separate GLBs',
          formats.gltf && 'GLTF (JSON)',
          formats.objMtl && 'OBJ + MTL',
          formats.pngPreviews && 'PNG Previews',
        ]
          .filter(Boolean)
          .join(', ')}`,
        '',
        'VARIATION INDEX:',
        ...manifestEntries.map((m) => `  - ${m.slug}: ${m.summary}`),
        '',
        'Generated locally with ASSET BENCH · Variant Forge.',
      ]
        .filter(Boolean)
        .join('\n')
    );

    onProgress?.({
      current: total,
      total,
      label: 'Compressing .zip archive…',
    });

    const blob = await zip.generateAsync({ type: 'blob' });
    triggerBlobDownload(
      blob,
      `assetbench-variant-forge-${modelSlug}-${variations.length}-variants.zip`
    );
  } finally {
    applyVariationToModel(root, parts, activeVariation, baselineMaterials, importedTextures, {
      selectedPartIds,
    });
  }
}

export async function exportSingleVariationGlb(
  root: THREE.Object3D,
  parts: DetectedPart[],
  targetVariation: ModelVariation,
  activeVariation: ModelVariation | null,
  selectedPartIds: string[],
  baselineMaterials: Map<string, BaselineMaterialInfo>,
  importedTextures: ImportedTexture[]
): Promise<void> {
  try {
    applyVariationToModel(root, parts, targetVariation, baselineMaterials, importedTextures, {
      selectedPartIds: [],
    });
    const glb = await exportGltfBuffer(root, true);
    const blob = new Blob([glb], { type: 'model/gltf-binary' });
    triggerBlobDownload(blob, `${targetVariation.slug}.glb`);
  } finally {
    applyVariationToModel(root, parts, activeVariation, baselineMaterials, importedTextures, {
      selectedPartIds,
    });
  }
}
