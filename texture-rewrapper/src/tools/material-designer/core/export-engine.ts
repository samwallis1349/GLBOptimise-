import * as THREE from 'three';
import JSZip from 'jszip';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import type {
  GeneratedTextureSet,
  MaterialRecipe,
  ModelInfo,
  ModelZone,
  VariationItem,
} from '../types.ts';
import { generateTextureSetAsync } from './texture-engine.ts';

export function sanitizeFilename(name: string): string {
  return (name || 'assetbench-material')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56) || 'assetbench-material';
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpeg' = 'png',
  quality = 0.94
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to encode texture canvas.'));
      else resolve(blob);
    }, mime, quality);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function exportMaterialRecipeJSON(recipe: MaterialRecipe): void {
  const payload = {
    schema: 'assetbench.material.v1',
    exportedAt: new Date().toISOString(),
    ...recipe,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `${sanitizeFilename(recipe.name)}-recipe.json`);
}

export async function exportSingleTextureMap(
  canvas: HTMLCanvasElement,
  materialName: string,
  mapName: string,
  format: 'png' | 'jpeg'
): Promise<void> {
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const blob = await canvasToBlob(canvas, format);
  triggerDownload(blob, `${sanitizeFilename(materialName)}_${mapName}.${ext}`);
}

export async function exportTextureMapsZip(
  recipe: MaterialRecipe,
  texSet: GeneratedTextureSet,
  format: 'png' | 'jpeg' = 'png'
): Promise<void> {
  const zip = new JSZip();
  const base = sanitizeFilename(recipe.name);
  const ext = format === 'jpeg' ? 'jpg' : 'png';

  const maps: [string, HTMLCanvasElement][] = [
    ['albedo', texSet.albedo],
    ['roughness', texSet.roughness],
    ['metallic', texSet.metallic],
    ['normal', texSet.normal],
    ['ao', texSet.ao],
    ['height', texSet.height],
  ];
  if (texSet.emissive) maps.push(['emissive', texSet.emissive]);

  for (const [label, canvas] of maps) {
    const blob = await canvasToBlob(canvas, label === 'normal' ? 'png' : format);
    zip.file(`${base}_${label}.${label === 'normal' ? 'png' : ext}`, blob);
  }

  zip.file(`${base}_recipe.json`, JSON.stringify(recipe, null, 2));
  const out = await zip.generateAsync({ type: 'blob' });
  triggerDownload(out, `${base}_textures_${texSet.resolution}px.zip`);
}

export async function exportMaterialPackageZip(
  recipe: MaterialRecipe,
  previewDataUrl: string,
  resolution: number,
  format: 'png' | 'jpeg' = 'png',
  onProgress?: (pct: number) => void
): Promise<void> {
  const texSet = await generateTextureSetAsync(recipe, { resolution, onProgress });
  const zip = new JSZip();
  const base = sanitizeFilename(recipe.name);
  const ext = format === 'jpeg' ? 'jpg' : 'png';

  zip.file('material-recipe.json', JSON.stringify({ schema: 'assetbench.material.v1', ...recipe }, null, 2));
  zip.file('preview.png', dataUrlToBlob(previewDataUrl));

  const texFolder = zip.folder('textures')!;
  const maps: [string, HTMLCanvasElement][] = [
    ['albedo', texSet.albedo],
    ['roughness', texSet.roughness],
    ['metallic', texSet.metallic],
    ['normal', texSet.normal],
    ['ao', texSet.ao],
    ['height', texSet.height],
  ];
  if (texSet.emissive) maps.push(['emissive', texSet.emissive]);

  for (const [label, canvas] of maps) {
    const useFmt = label === 'normal' ? 'png' : format;
    const useExt = useFmt === 'jpeg' ? 'jpg' : 'png';
    texFolder.file(`${base}_${label}.${useExt}`, await canvasToBlob(canvas, useFmt));
  }

  zip.file(
    'README.txt',
    `AssetBench – AI Material Designer Package
Material: ${recipe.name}
Description: ${recipe.description}
Resolution: ${resolution}x${resolution}
Normal Map Convention: OpenGL Tangent-Space (+Y up)
Generated: ${new Date().toISOString()}
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${base}_material_package.zip`);
}

/**
 * Clones the scene model non-destructively and exports as binary GLB or JSON GLTF.
 */
export async function exportModelGLTF(
  modelGroup: THREE.Object3D,
  binary: boolean
): Promise<Blob> {
  const exporter = new GLTFExporter();
  // Ensure materials are exported cleanly without mutating viewport state
  const result = await new Promise<ArrayBuffer | Record<string, unknown>>((resolve, reject) => {
    exporter.parse(
      modelGroup,
      (res) => resolve(res),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      {
        binary,
        onlyVisible: true,
        includeCustomExtensions: false,
      }
    );
  });

  if (binary) {
    return new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
  }
  return new Blob([JSON.stringify(result, null, 2)], { type: 'model/gltf+json' });
}

export function exportModelOBJAndMTL(
  modelGroup: THREE.Object3D,
  recipe: MaterialRecipe
): { objBlob: Blob; mtlBlob: Blob } {
  const exporter = new OBJExporter();
  const objText = exporter.parse(modelGroup);
  const base = sanitizeFilename(recipe.name);

  const c = new THREE.Color(recipe.baseColor);
  const e = recipe.emissiveEnabled ? new THREE.Color(recipe.emissiveColor) : new THREE.Color(0x000000);
  const mtlText = `# AssetBench – AI Material Designer MTL
newmtl ${base}
Kd ${c.r.toFixed(4)} ${c.g.toFixed(4)} ${c.b.toFixed(4)}
Ks ${(0.2 + recipe.metallic * 0.8).toFixed(4)} ${(0.2 + recipe.metallic * 0.8).toFixed(4)} ${(0.2 + recipe.metallic * 0.8).toFixed(4)}
Ke ${e.r.toFixed(4)} ${e.g.toFixed(4)} ${e.b.toFixed(4)}
Ns ${Math.round((1 - recipe.roughness) * 900 + 10)}
d ${recipe.opacity.toFixed(4)}
Ni ${recipe.ior.toFixed(3)}
Pm ${recipe.metallic.toFixed(4)}
Pr ${recipe.roughness.toFixed(4)}
illum 2
`;

  return {
    objBlob: new Blob([`mtllib ${base}.mtl\nusemtl ${base}\n${objText}`], { type: 'text/plain' }),
    mtlBlob: new Blob([mtlText], { type: 'text/plain' }),
  };
}

export async function exportFullProjectZip(params: {
  projectName: string;
  modelGroup: THREE.Object3D;
  modelInfo: ModelInfo;
  activeRecipe: MaterialRecipe;
  allMaterials: MaterialRecipe[];
  meshAssignments: Record<string, string>;
  previewDataUrl: string;
  textureResolution: number;
  onProgress?: (pct: number) => void;
}): Promise<void> {
  const zip = new JSZip();
  const base = sanitizeFilename(params.projectName || params.activeRecipe.name);

  params.onProgress?.(10);
  const glbBlob = await exportModelGLTF(params.modelGroup, true);
  zip.file(`${base}.glb`, glbBlob);

  params.onProgress?.(35);
  const texSet = await generateTextureSetAsync(params.activeRecipe, {
    resolution: params.textureResolution,
    onProgress: (p) => params.onProgress?.(35 + Math.round(p * 0.5)),
  });

  const texFolder = zip.folder('textures')!;
  texFolder.file('albedo.png', await canvasToBlob(texSet.albedo, 'png'));
  texFolder.file('roughness.png', await canvasToBlob(texSet.roughness, 'png'));
  texFolder.file('metallic.png', await canvasToBlob(texSet.metallic, 'png'));
  texFolder.file('normal.png', await canvasToBlob(texSet.normal, 'png'));
  texFolder.file('ao.png', await canvasToBlob(texSet.ao, 'png'));
  texFolder.file('height.png', await canvasToBlob(texSet.height, 'png'));
  if (texSet.emissive) {
    texFolder.file('emissive.png', await canvasToBlob(texSet.emissive, 'png'));
  }

  zip.file(
    'material-recipe.json',
    JSON.stringify({ schema: 'assetbench.material.v1', ...params.activeRecipe }, null, 2)
  );
  zip.file(
    'project.json',
    JSON.stringify(
      {
        schema: 'assetbench.project.v1',
        name: params.projectName,
        exportedAt: new Date().toISOString(),
        modelInfo: params.modelInfo,
        materials: params.allMaterials,
        meshAssignments: params.meshAssignments,
      },
      null,
      2
    )
  );
  zip.file('preview.png', dataUrlToBlob(params.previewDataUrl));
  zip.file(
    'project-info.txt',
    `AssetBench – AI Material Designer Project Bundle
Project: ${params.projectName}
Model: ${params.modelInfo.filename}
Meshes: ${params.modelInfo.meshCount}
Triangles: ${params.modelInfo.triangleCount.toLocaleString()}
Bounding Dimensions: ${params.modelInfo.dimensions.x} x ${params.modelInfo.dimensions.y} x ${params.modelInfo.dimensions.z}
Active Material: ${params.activeRecipe.name}
Texture Resolution: ${params.textureResolution}x${params.textureResolution}
Exported: ${new Date().toISOString()}
`
  );

  params.onProgress?.(92);
  const out = await zip.generateAsync({ type: 'blob' });
  params.onProgress?.(100);
  triggerDownload(out, `${base}_assetbench_project.zip`);
}

interface ExportedTempMaterial {
  material: THREE.MeshPhysicalMaterial;
  textures: THREE.Texture[];
}

function createCanvasTex(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a clean, GLTFExporter-ready PBR material for a single recipe.
 * Uses pure scalar PBR when smooth (instant export, tiny GLB), or bakes crisp embedded
 * procedural maps when a texture pattern, weathering layer, or patterned emission is active.
 */
async function buildStandaloneGlbMaterial(
  recipe: MaterialRecipe,
  textureResolution = 256
): Promise<ExportedTempMaterial> {
  const hasEnabledLayers = recipe.layers.some((l) => l.enabled);
  const needsProceduralMaps =
    recipe.textures.pattern !== 'none' ||
    recipe.textures.surfaceNoise > 0.14 ||
    hasEnabledLayers ||
    (recipe.emissiveEnabled && recipe.emissionPattern !== 'uniform');

  const textures: THREE.Texture[] = [];
  const mat = new THREE.MeshPhysicalMaterial({
    name: recipe.name,
    color: new THREE.Color(recipe.baseColor),
    metalness: recipe.metallic,
    roughness: Math.max(0.03, recipe.roughness),
    clearcoat: recipe.clearcoat,
    clearcoatRoughness: recipe.clearcoatRoughness,
    ior: recipe.ior,
    iridescence: recipe.iridescence,
    opacity: recipe.opacity,
    transparent: recipe.transparent || recipe.opacity < 0.99 || recipe.transmission > 0.02,
    transmission: recipe.transmission,
    thickness: recipe.thickness,
    alphaTest: recipe.alphaTest,
    side: recipe.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: recipe.flatShading,
  });

  if (recipe.emissiveEnabled) {
    mat.emissive.set(recipe.emissiveColor);
    mat.emissiveIntensity = recipe.emissiveIntensity * (recipe.neonGlow ? 1.35 : 1.0);
  }

  if (needsProceduralMaps) {
    const texSet = await generateTextureSetAsync(recipe, { resolution: textureResolution });
    const albedoTex = createCanvasTex(texSet.albedo, true);
    const roughTex = createCanvasTex(texSet.roughness, false);
    const metalTex = createCanvasTex(texSet.metallic, false);
    const normalTex = createCanvasTex(texSet.normal, false);
    textures.push(albedoTex, roughTex, metalTex, normalTex);

    mat.color.set('#FFFFFF');
    mat.metalness = 1.0;
    mat.roughness = 1.0;
    mat.map = albedoTex;
    mat.roughnessMap = roughTex;
    mat.metalnessMap = metalTex;
    mat.normalMap = normalTex;
    mat.normalScale.set(recipe.textures.normalStrength, recipe.textures.normalStrength);

    if (texSet.emissive) {
      const emTex = createCanvasTex(texSet.emissive, true);
      textures.push(emTex);
      mat.emissive.set('#FFFFFF');
      mat.emissiveMap = emTex;
    }
  }

  return { material: mat, textures };
}

function cloneModelWithSourceUuids(source: THREE.Object3D): {
  clone: THREE.Object3D;
  uuidMap: Map<THREE.Mesh, string>;
} {
  const srcMeshes: THREE.Mesh[] = [];
  source.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) srcMeshes.push(obj as THREE.Mesh);
  });

  const clone = source.clone(true);
  // Reset live turntable spin so every exported GLB has clean upright orientation
  clone.rotation.set(0, 0, 0);
  clone.updateMatrixWorld(true);

  const dstMeshes: THREE.Mesh[] = [];
  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) dstMeshes.push(obj as THREE.Mesh);
  });

  const uuidMap = new Map<THREE.Mesh, string>();
  const len = Math.min(srcMeshes.length, dstMeshes.length);
  for (let i = 0; i < len; i++) {
    uuidMap.set(dstMeshes[i], srcMeshes[i].uuid);
  }

  return { clone, uuidMap };
}

function resolveZoneRecipeForVariation(
  zone: ModelZone,
  variation: VariationItem,
  baseMatById: Map<string, MaterialRecipe>,
  fallbackRecipe: MaterialRecipe
): MaterialRecipe {
  const currentBase = baseMatById.get(zone.materialId) || fallbackRecipe;
  if (zone.locked) return currentBase;

  if (variation.scope === 'unlocked-zones' && variation.zoneRecipes?.[zone.id]) {
    return variation.zoneRecipes[zone.id];
  }
  if (variation.scope === 'selected-zone') {
    return variation.targetZoneId === zone.id ? variation.recipe : currentBase;
  }
  return variation.recipe;
}

async function serializeVariationToGlbBlob(params: {
  modelGroup: THREE.Object3D;
  zones: ModelZone[];
  baseMaterials: MaterialRecipe[];
  variation: VariationItem;
  textureResolution?: number;
}): Promise<{
  blob: Blob;
  zoneSummary: { area: string; color: string; finish: string; metallic: number; roughness: number }[];
}> {
  const { clone, uuidMap } = cloneModelWithSourceUuids(params.modelGroup);
  const baseMatById = new Map(params.baseMaterials.map((m) => [m.id, m]));
  const fallbackRecipe = params.baseMaterials[0] || params.variation.recipe;
  const texRes = params.textureResolution ?? 256;

  // Build unique temporary PBR materials per zone for this variation
  const builtEntries: ExportedTempMaterial[] = [];
  const matByZoneId = new Map<string, THREE.MeshPhysicalMaterial>();
  const zoneSummary: {
    area: string;
    color: string;
    finish: string;
    metallic: number;
    roughness: number;
  }[] = [];

  try {
    for (const zone of params.zones) {
      const recipe = resolveZoneRecipeForVariation(zone, params.variation, baseMatById, fallbackRecipe);
      const built = await buildStandaloneGlbMaterial(recipe, texRes);
      builtEntries.push(built);
      matByZoneId.set(zone.id, built.material);
      zoneSummary.push({
        area: zone.name,
        color: recipe.baseColor,
        finish: recipe.finish,
        metallic: recipe.metallic,
        roughness: recipe.roughness,
      });
    }

    let fallbackBuilt: ExportedTempMaterial | null = null;
    const getFallbackMat = async (): Promise<THREE.MeshPhysicalMaterial> => {
      if (!fallbackBuilt) {
        fallbackBuilt = await buildStandaloneGlbMaterial(params.variation.recipe, texRes);
        builtEntries.push(fallbackBuilt);
      }
      return fallbackBuilt.material;
    };

    const fallbackMat =
      (params.zones[0] && matByZoneId.get(params.zones[0].id)) || (await getFallbackMat());

    clone.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const origUuid = uuidMap.get(mesh) || mesh.uuid;
      const groups = mesh.geometry.groups;
      const bandGroups = mesh.userData.__bandGroups as
        | { bandIdx: number; groupIndex: number }[]
        | undefined;
      const semanticGroups = mesh.userData.__semanticGroups as
        | { partIdx: number; groupIndex: number }[]
        | undefined;

      if (groups.length > 0) {
        const matArray: THREE.Material[] = [];
        for (let gi = 0; gi < groups.length; gi++) {
          const matIdx = groups[gi].materialIndex ?? gi;
          let zone: ModelZone | undefined;
          if (bandGroups && bandGroups.length > 0) {
            const entry = bandGroups.find((b) => b.groupIndex === matIdx);
            if (entry) {
              zone = params.zones.find(
                (z) => z.meshUuid === 'GLOBAL_BAND' && z.groupIndex === entry.bandIdx
              );
            }
          } else if (semanticGroups && semanticGroups.length > 0) {
            const entry = semanticGroups.find((s) => s.groupIndex === matIdx);
            if (entry) {
              zone = params.zones.find(
                (z) => z.meshUuid === 'GLOBAL_SEMANTIC' && z.groupIndex === entry.partIdx
              );
            }
          } else {
            zone = params.zones.find(
              (z) => z.meshUuid === origUuid && z.groupIndex === matIdx
            );
          }
          matArray[matIdx] = (zone && matByZoneId.get(zone.id)) || fallbackMat;
        }
        mesh.material = matArray;
      } else {
        const zone = params.zones.find((z) => z.meshUuid === origUuid);
        mesh.material = (zone && matByZoneId.get(zone.id)) || fallbackMat;
      }
    });

    const blob = await exportModelGLTF(clone, true);
    return { blob, zoneSummary };
  } finally {
    // Dispose temporary materials & textures immediately to keep browser memory flat across large batches
    for (const entry of builtEntries) {
      entry.textures.forEach((t) => t.dispose());
      entry.material.dispose();
    }
  }
}

export async function exportSingleVariationGLB(params: {
  projectName: string;
  modelGroup: THREE.Object3D;
  zones: ModelZone[];
  baseMaterials: MaterialRecipe[];
  variation: VariationItem;
  index?: number;
}): Promise<string> {
  const base = sanitizeFilename(params.projectName || 'model');
  const suffix =
    typeof params.index === 'number'
      ? `v${String(params.index + 1).padStart(2, '0')}`
      : sanitizeFilename(params.variation.recipe.name);
  const filename = `${base}_${suffix}.glb`;
  const { blob } = await serializeVariationToGlbBlob({
    modelGroup: params.modelGroup,
    zones: params.zones,
    baseMaterials: params.baseMaterials,
    variation: params.variation,
  });
  triggerDownload(blob, filename);
  return filename;
}

export async function exportVariationBatchGLBs(params: {
  projectName: string;
  modelGroup: THREE.Object3D;
  zones: ModelZone[];
  baseMaterials: MaterialRecipe[];
  variations: VariationItem[];
  delivery: 'zip' | 'individual';
  textureResolution?: number;
  onProgress?: (done: number, total: number, filename: string) => void;
  signal?: AbortSignal;
}): Promise<{ exportedCount: number; delivery: 'zip' | 'individual'; filename: string }> {
  const total = params.variations.length;
  if (total === 0) {
    throw new Error('No variations available to export.');
  }

  const base = sanitizeFilename(params.projectName || 'assetbench-model');
  const padWidth = total >= 100 ? 3 : 2;
  const zip = params.delivery === 'zip' ? new JSZip() : null;
  const manifestEntries: {
    file: string;
    name: string;
    seed: number;
    areas: { area: string; color: string; finish: string; metallic: number; roughness: number }[];
  }[] = [];

  for (let i = 0; i < total; i++) {
    if (params.signal?.aborted) {
      throw new DOMException('Batch GLB export cancelled.', 'AbortError');
    }

    const variation = params.variations[i];
    const num = String(i + 1).padStart(padWidth, '0');
    const glbName = `${base}_var_${num}.glb`;

    const { blob, zoneSummary } = await serializeVariationToGlbBlob({
      modelGroup: params.modelGroup,
      zones: params.zones,
      baseMaterials: params.baseMaterials,
      variation,
      textureResolution: params.textureResolution ?? 256,
    });

    manifestEntries.push({
      file: glbName,
      name: variation.recipe.name,
      seed: variation.seed,
      areas: zoneSummary,
    });

    if (zip) {
      zip.file(glbName, blob);
    } else {
      triggerDownload(blob, glbName);
      // Slight stagger prevents browsers from throttling sequential individual file downloads
      await new Promise((r) => setTimeout(r, 220));
    }

    params.onProgress?.(i + 1, total, glbName);
    await new Promise((r) => setTimeout(r, 0));
  }

  if (zip) {
    zip.file(
      'variations-manifest.json',
      JSON.stringify(
        {
          schema: 'assetbench.glb-variations.v1',
          project: params.projectName,
          count: total,
          exportedAt: new Date().toISOString(),
          variations: manifestEntries,
        },
        null,
        2
      )
    );
    const zipName = `${base}_${total}_glbs.zip`;
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    triggerDownload(zipBlob, zipName);
    return { exportedCount: total, delivery: 'zip', filename: zipName };
  }

  return {
    exportedCount: total,
    delivery: 'individual',
    filename: `${total} .glb files`,
  };
}

