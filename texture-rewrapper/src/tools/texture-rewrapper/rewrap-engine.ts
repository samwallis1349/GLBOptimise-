import * as THREE from 'three';
import JSZip from 'jszip';
import type { ModelZone } from '../material-designer/types.ts';
import {
  canvasToBlob,
  dataUrlToBlob,
  exportModelGLTF,
  sanitizeFilename,
  triggerDownload,
} from '../material-designer/core/export-engine.ts';
import {
  buildNormalCanvasFromAlbedo,
  createThreeTextureFromCanvas,
  type RewrapTextureItem,
} from './texture-library.ts';

export type UVWrapProjection = 'original' | 'box' | 'cylindrical';

export interface ZoneWrapConfig {
  textureId: string;
  scale: number; // 0.35..4.0
  rotationDeg: number; // 0..360
  mirrored: boolean;
  tintHex: string;
  roughness: number; // 0.05..0.98
  metallic: number; // 0..1
  bumpDepth: number; // 0..1.5
}

const originalUvBackups = new WeakMap<THREE.BufferGeometry, Float32Array>();

/**
 * Non-destructively re-projects UVs across every mesh on the model so imported GLBs
 * with broken, stretched, or missing UVs wrap seamlessly in Box (Triplanar) or Cylindrical mode.
 */
export function applyUVProjectionToModel(
  root: THREE.Object3D,
  projection: UVWrapProjection
): void {
  root.updateMatrixWorld(true);
  const worldBox = new THREE.Box3().setFromObject(root);
  const size = worldBox.getSize(new THREE.Vector3());
  const center = worldBox.getCenter(new THREE.Vector3());
  const maxSpan = Math.max(0.001, size.x, size.y, size.z);
  const wp = new THREE.Vector3();
  const wn = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    if (!pos) return;

    // Backup original UVs once per geometry
    if (!originalUvBackups.has(geo) && geo.attributes.uv) {
      originalUvBackups.set(geo, new Float32Array(geo.attributes.uv.array));
    }

    if (projection === 'original') {
      const backup = originalUvBackups.get(geo);
      if (backup) {
        const uvAttr = new THREE.BufferAttribute(backup.slice(), 2);
        geo.setAttribute('uv', uvAttr);
        geo.setAttribute('uv2', uvAttr);
        geo.attributes.uv.needsUpdate = true;
      }
      return;
    }

    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const norm = geo.attributes.normal;
    normalMat.getNormalMatrix(mesh.matrixWorld);

    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      wp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld);
      if (projection === 'box') {
        wn.set(norm.getX(i), norm.getY(i), norm.getZ(i)).applyMatrix3(normalMat).normalize();
        const ax = Math.abs(wn.x);
        const ay = Math.abs(wn.y);
        const az = Math.abs(wn.z);
        const nx = (wp.x - worldBox.min.x) / maxSpan;
        const ny = (wp.y - worldBox.min.y) / maxSpan;
        const nz = (wp.z - worldBox.min.z) / maxSpan;
        if (ax >= ay && ax >= az) {
          uvs[i * 2] = nz;
          uvs[i * 2 + 1] = ny;
        } else if (ay >= ax && ay >= az) {
          uvs[i * 2] = nx;
          uvs[i * 2 + 1] = nz;
        } else {
          uvs[i * 2] = nx;
          uvs[i * 2 + 1] = ny;
        }
      } else {
        // Cylindrical wrap around Y axis (ideal for handles, helmets, bottles, props)
        const dx = wp.x - center.x;
        const dz = wp.z - center.z;
        const u = Math.atan2(dx, dz) / (Math.PI * 2) + 0.5;
        const v = (wp.y - worldBox.min.y) / Math.max(0.001, size.y);
        uvs[i * 2] = u;
        uvs[i * 2 + 1] = v;
      }
    }

    const uvAttr = new THREE.BufferAttribute(uvs, 2);
    geo.setAttribute('uv', uvAttr);
    geo.setAttribute('uv2', uvAttr);
    geo.attributes.uv.needsUpdate = true;
  });
}

/**
 * Manages compiled Three.js PBR materials per zone with full PBR map support (albedo, normal,
 * roughness, metallic, AO, emissive) plus automatic normal-map synthesis and clean GPU disposal.
 */
export class RewrapMaterialManager {
  private normalCanvasCache = new Map<string, HTMLCanvasElement>();
  private liveMaterials: THREE.MeshPhysicalMaterial[] = [];
  private liveTextures: THREE.Texture[] = [];
  private anisotropy: number;

  constructor(anisotropy: number) {
    this.anisotropy = Math.max(1, anisotropy);
  }

  getNormalCanvas(item: RewrapTextureItem): HTMLCanvasElement {
    if (item.pbrMaps?.normal) return item.pbrMaps.normal;
    let cached = this.normalCanvasCache.get(item.id);
    if (!cached) {
      // Prefer uploaded height/displacement map over albedo when synthesizing a tangent-space normal
      const source = item.pbrMaps?.height || item.canvas;
      cached = buildNormalCanvasFromAlbedo(source, item.pbrMaps?.height ? 2.4 : 1.5);
      this.normalCanvasCache.set(item.id, cached);
    }
    return cached;
  }

  disposeLive(): void {
    for (const m of this.liveMaterials) m.dispose();
    for (const t of this.liveTextures) t.dispose();
    this.liveMaterials = [];
    this.liveTextures = [];
  }

  applyToModel(
    root: THREE.Object3D,
    zones: ModelZone[],
    zoneConfigs: Record<string, ZoneWrapConfig>,
    fallbackConfig: ZoneWrapConfig,
    textureMap: Map<string, RewrapTextureItem>,
    showPartGuide: boolean,
    activeZoneId: string | 'all'
  ): void {
    this.disposeLive();

    const matByZoneId = new Map<string, THREE.MeshPhysicalMaterial>();

    const buildMatForConfig = (cfg: ZoneWrapConfig, guideHex?: string, highlight?: boolean) => {
      if (showPartGuide && guideHex) {
        const gm = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(guideHex),
          roughness: highlight ? 0.32 : 0.62,
          metalness: 0.08,
          emissive: highlight ? new THREE.Color(guideHex) : new THREE.Color('#000000'),
          emissiveIntensity: highlight ? 0.25 : 0,
        });
        this.liveMaterials.push(gm);
        return gm;
      }

      const item = textureMap.get(cfg.textureId) || textureMap.values().next().value;
      let map: THREE.CanvasTexture | null = null;
      let normalMap: THREE.CanvasTexture | null = null;
      let roughnessMap: THREE.CanvasTexture | null = null;
      let metalnessMap: THREE.CanvasTexture | null = null;
      let aoMap: THREE.CanvasTexture | null = null;
      let emissiveMap: THREE.CanvasTexture | null = null;

      const makeSyncedTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
        const t = createThreeTextureFromCanvas(
          canvas,
          isColor,
          this.anisotropy,
          cfg.scale,
          cfg.rotationDeg,
          cfg.mirrored
        );
        this.liveTextures.push(t);
        return t;
      };

      if (item) {
        map = makeSyncedTex(item.canvas, true);

        if (cfg.bumpDepth > 0.02) {
          const nCanvas = this.getNormalCanvas(item);
          normalMap = makeSyncedTex(nCanvas, false);
        }

        if (item.pbrMaps?.roughness) {
          roughnessMap = makeSyncedTex(item.pbrMaps.roughness, false);
        }
        if (item.pbrMaps?.metallic) {
          metalnessMap = makeSyncedTex(item.pbrMaps.metallic, false);
        }
        if (item.pbrMaps?.ao) {
          aoMap = makeSyncedTex(item.pbrMaps.ao, false);
        }
        if (item.pbrMaps?.emissive) {
          emissiveMap = makeSyncedTex(item.pbrMaps.emissive, true);
        }
      }

      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(cfg.tintHex || '#FFFFFF'),
        map,
        normalMap,
        normalScale: new THREE.Vector2(cfg.bumpDepth, cfg.bumpDepth),
        roughnessMap,
        roughness: cfg.roughness,
        metalnessMap,
        metalness: cfg.metallic,
        aoMap,
        aoMapIntensity: aoMap ? 0.9 : 0,
        emissive: emissiveMap ? new THREE.Color('#FFFFFF') : new THREE.Color('#000000'),
        emissiveMap,
        emissiveIntensity: emissiveMap ? 1.25 : 0,
        clearcoat: !roughnessMap && cfg.roughness < 0.26 ? 0.45 : 0.06,
        clearcoatRoughness: Math.min(0.5, cfg.roughness + 0.1),
        envMapIntensity: 1.15,
      });
      this.liveMaterials.push(mat);
      return mat;
    };

    for (const z of zones) {
      const cfg = zoneConfigs[z.id] || fallbackConfig;
      const isHighlighted = activeZoneId === 'all' || activeZoneId === z.id;
      matByZoneId.set(z.id, buildMatForConfig(cfg, z.guideColor, isHighlighted));
    }

    const fallbackMat = buildMatForConfig(fallbackConfig, '#F2B632', true);

    root.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const groups = mesh.geometry.groups;
      const bandGroups = mesh.userData.__bandGroups as
        | { bandIdx: number; groupIndex: number }[]
        | undefined;
      const semanticGroups = mesh.userData.__semanticGroups as
        | { partIdx: number; groupIndex: number }[]
        | undefined;

      const resolveZone = (matIdx: number): ModelZone | null => {
        if (bandGroups && bandGroups.length > 0) {
          const entry = bandGroups.find((b) => b.groupIndex === matIdx);
          if (entry) {
            return (
              zones.find((z) => z.meshUuid === 'GLOBAL_BAND' && z.groupIndex === entry.bandIdx) ||
              null
            );
          }
        }
        if (semanticGroups && semanticGroups.length > 0) {
          const entry = semanticGroups.find((s) => s.groupIndex === matIdx);
          if (entry) {
            return (
              zones.find(
                (z) => z.meshUuid === 'GLOBAL_SEMANTIC' && z.groupIndex === entry.partIdx
              ) || null
            );
          }
        }
        return (
          zones.find((z) => z.meshUuid === mesh.uuid && z.groupIndex === matIdx) ||
          zones.find((z) => z.meshUuid === mesh.uuid) ||
          null
        );
      };

      if (groups.length > 0) {
        const matArr: THREE.Material[] = [];
        for (let gi = 0; gi < groups.length; gi++) {
          const matIdx = groups[gi].materialIndex ?? gi;
          const z = resolveZone(matIdx);
          matArr[matIdx] = (z && matByZoneId.get(z.id)) || fallbackMat;
        }
        mesh.material = matArr;
      } else {
        const z = resolveZone(0);
        mesh.material = (z && matByZoneId.get(z.id)) || fallbackMat;
      }
    });
  }
}

export async function downloadWrappedGlb(
  modelGroup: THREE.Object3D,
  modelName: string
): Promise<string> {
  const blob = await exportModelGLTF(modelGroup, true);
  const filename = `${sanitizeFilename(modelName)}-rewrapped.glb`;
  triggerDownload(blob, filename);
  return filename;
}

export async function downloadTextureBundleZip(params: {
  modelGroup: THREE.Object3D;
  modelName: string;
  activeTexture: RewrapTextureItem;
  normalCanvas: HTMLCanvasElement;
  previewDataUrl: string;
}): Promise<string> {
  const zip = new JSZip();
  const base = sanitizeFilename(params.modelName);

  const glbBlob = await exportModelGLTF(params.modelGroup, true);
  zip.file(`${base}-rewrapped.glb`, glbBlob);
  zip.file(`${base}-preview.png`, dataUrlToBlob(params.previewDataUrl));

  const texFolder = zip.folder('textures')!;
  const texBase = sanitizeFilename(params.activeTexture.name);
  texFolder.file(`${texBase}_albedo.png`, await canvasToBlob(params.activeTexture.canvas, 'png'));
  texFolder.file(`${texBase}_normal.png`, await canvasToBlob(params.normalCanvas, 'png'));
  if (params.activeTexture.pbrMaps?.roughness) {
    texFolder.file(`${texBase}_roughness.png`, await canvasToBlob(params.activeTexture.pbrMaps.roughness, 'png'));
  }
  if (params.activeTexture.pbrMaps?.metallic) {
    texFolder.file(`${texBase}_metallic.png`, await canvasToBlob(params.activeTexture.pbrMaps.metallic, 'png'));
  }
  if (params.activeTexture.pbrMaps?.ao) {
    texFolder.file(`${texBase}_ao.png`, await canvasToBlob(params.activeTexture.pbrMaps.ao, 'png'));
  }
  if (params.activeTexture.pbrMaps?.height) {
    texFolder.file(`${texBase}_height.png`, await canvasToBlob(params.activeTexture.pbrMaps.height, 'png'));
  }
  if (params.activeTexture.pbrMaps?.emissive) {
    texFolder.file(`${texBase}_emissive.png`, await canvasToBlob(params.activeTexture.pbrMaps.emissive, 'png'));
  }

  const out = await zip.generateAsync({ type: 'blob' });
  const filename = `${base}-rewrap-pack.zip`;
  triggerDownload(out, filename);
  return filename;
}
