import * as THREE from 'three';
import type { GeneratedTextureSet, MaterialRecipe, PreviewMode } from '../types.ts';
import { generateTextureSetAsync } from './texture-engine.ts';

export interface CompiledMaterialEntry {
  material: THREE.MeshPhysicalMaterial;
  textures: THREE.Texture[];
  lastTextureKey: string;
  previewCanvases: GeneratedTextureSet | null;
}

function getTextureSignature(recipe: MaterialRecipe, resolution: number): string {
  const t = recipe.textures;
  const layerSig = recipe.layers
    .map((l) => `${l.id}:${l.enabled ? 1 : 0}:${l.type}:${l.opacity.toFixed(2)}:${l.color}:${l.blendMode}:${l.scale}:${l.intensity.toFixed(2)}`)
    .join('|');
  return [
    resolution,
    recipe.baseColor,
    recipe.secondaryColor,
    recipe.roughness.toFixed(2),
    recipe.metallic.toFixed(2),
    recipe.finish,
    recipe.anisotropy.toFixed(2),
    recipe.emissiveEnabled ? 1 : 0,
    recipe.emissiveColor,
    recipe.emissionPattern,
    t.pattern,
    t.scale.toFixed(2),
    t.bump.toFixed(2),
    t.normalStrength.toFixed(2),
    t.surfaceNoise.toFixed(2),
    t.detailFrequency.toFixed(2),
    t.seed,
    t.contrast.toFixed(2),
    layerSig,
  ].join('~');
}

export class MaterialEngine {
  private entries = new Map<string, CompiledMaterialEntry>();
  private abortControllers = new Map<string, AbortController>();
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  constructor(isSoftwareGl: boolean, maxAnisotropy: number) {
    this.isSoftwareGl = isSoftwareGl;
    this.maxAnisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  }

  getEntry(materialId: string): CompiledMaterialEntry | undefined {
    return this.entries.get(materialId);
  }

  private createTextureFromCanvas(
    canvas: HTMLCanvasElement,
    isColor: boolean
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Immediately updates cheap scalar shader parameters on an existing material so slider dragging is 60fps smooth,
   * while scheduling procedural canvas texture regeneration only when texture-affecting fields change.
   */
  applyScalarProperties(
    mat: THREE.MeshPhysicalMaterial,
    recipe: MaterialRecipe,
    wireframe: boolean,
    previewMode: PreviewMode
  ): void {
    const hasMaps = Boolean(mat.userData.__hasProceduralMaps);

    // When procedural albedo/roughness/metalness maps are bound, Three.js multiplies scalars by map pixels.
    mat.color.set(hasMaps ? '#FFFFFF' : recipe.baseColor);
    mat.metalness = hasMaps ? 1.0 : recipe.metallic;
    mat.roughness = hasMaps ? 1.0 : Math.max(0.03, recipe.roughness);

    mat.clearcoat = recipe.clearcoat;
    mat.clearcoatRoughness = recipe.clearcoatRoughness;
    mat.ior = recipe.ior;
    mat.iridescence = recipe.iridescence;
    mat.iridescenceIOR = 1.35;
    mat.anisotropy = recipe.anisotropy;
    mat.anisotropyRotation = recipe.finish === 'brushed' ? Math.PI * 0.5 : 0;

    // Software WebGL safeguard: transmission requires a second full scene render pass, so fallback to clean alpha transparency
    if (recipe.transmission > 0.02) {
      if (this.isSoftwareGl) {
        mat.transmission = 0;
        mat.transparent = true;
        mat.opacity = Math.min(recipe.opacity, Math.max(0.28, 1 - recipe.transmission * 0.62));
      } else {
        mat.transmission = recipe.transmission;
        mat.thickness = recipe.thickness;
        mat.transparent = true;
        mat.opacity = Math.max(0.35, recipe.opacity);
      }
    } else {
      mat.transmission = 0;
      mat.transparent = recipe.transparent || recipe.opacity < 0.99;
      mat.opacity = recipe.opacity;
    }

    mat.alphaTest = recipe.alphaTest;
    mat.side = recipe.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    mat.flatShading = recipe.flatShading;
    mat.wireframe = wireframe;

    const hasEmissionLayer = recipe.layers.some((l) => l.enabled && l.type === 'emission');
    const glowMultiplier = recipe.neonGlow ? 1.35 : 1.0;

    if (recipe.emissiveEnabled || hasEmissionLayer) {
      const hasEmissiveMap = Boolean(mat.emissiveMap);
      mat.emissive.set(hasEmissiveMap ? '#FFFFFF' : recipe.emissiveColor);
      mat.emissiveIntensity = Math.max(
        hasEmissionLayer ? 1.2 : 0,
        recipe.emissiveIntensity * glowMultiplier
      );
    } else {
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
    }

    mat.normalScale.set(recipe.textures.normalStrength, recipe.textures.normalStrength);
    mat.bumpScale = recipe.textures.bump * 0.08;
    mat.displacementScale = recipe.textures.displacement;
    mat.aoMapIntensity = 0.65;
    mat.envMapIntensity = recipe.metallic > 0.5 ? 1.35 : 1.05;

    // Preview diagnostic overrides (Albedo / Normal / Roughness / Metalness inspection)
    const entry = this.entries.get(recipe.id);
    if (entry && entry.previewCanvases) {
      this.applyPreviewMode(mat, entry, recipe, previewMode);
    }

    mat.needsUpdate = true;
  }

  private applyPreviewMode(
    mat: THREE.MeshPhysicalMaterial,
    entry: CompiledMaterialEntry,
    recipe: MaterialRecipe,
    mode: PreviewMode
  ): void {
    const texMap = mat.userData.__maps as
      | {
          albedo: THREE.Texture;
          roughness: THREE.Texture;
          metallic: THREE.Texture;
          normal: THREE.Texture;
          ao: THREE.Texture;
          height: THREE.Texture;
          emissive: THREE.Texture | null;
        }
      | undefined;

    if (!texMap) return;

    if (mode === 'pbr') {
      mat.map = texMap.albedo;
      mat.roughnessMap = texMap.roughness;
      mat.metalnessMap = texMap.metallic;
      mat.normalMap = texMap.normal;
      mat.aoMap = texMap.ao;
      mat.displacementMap = recipe.textures.displacement > 0.001 ? texMap.height : null;
      mat.emissiveMap = texMap.emissive;
      mat.userData.__hasProceduralMaps = true;
    } else if (mode === 'albedo') {
      mat.map = texMap.albedo;
      mat.roughnessMap = null;
      mat.metalnessMap = null;
      mat.normalMap = null;
      mat.aoMap = null;
      mat.displacementMap = null;
      mat.emissiveMap = null;
      mat.color.set('#FFFFFF');
      mat.roughness = 0.92;
      mat.metalness = 0;
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
    } else if (mode === 'normal') {
      mat.map = texMap.normal;
      mat.roughnessMap = null;
      mat.metalnessMap = null;
      mat.normalMap = null;
      mat.aoMap = null;
      mat.displacementMap = null;
      mat.emissiveMap = null;
      mat.color.set('#FFFFFF');
      mat.roughness = 0.85;
      mat.metalness = 0;
      mat.emissive.set('#000000');
    } else if (mode === 'roughness') {
      mat.map = texMap.roughness;
      mat.roughnessMap = null;
      mat.metalnessMap = null;
      mat.normalMap = null;
      mat.aoMap = null;
      mat.displacementMap = null;
      mat.emissiveMap = null;
      mat.color.set('#FFFFFF');
      mat.roughness = 0.9;
      mat.metalness = 0;
      mat.emissive.set('#000000');
    } else if (mode === 'metalness') {
      mat.map = texMap.metallic;
      mat.roughnessMap = null;
      mat.metalnessMap = null;
      mat.normalMap = null;
      mat.aoMap = null;
      mat.displacementMap = null;
      mat.emissiveMap = null;
      mat.color.set('#FFFFFF');
      mat.roughness = 0.9;
      mat.metalness = 0;
      mat.emissive.set('#000000');
    }
    void entry;
  }

  async compileMaterial(
    recipe: MaterialRecipe,
    resolution: number,
    wireframe: boolean,
    previewMode: PreviewMode
  ): Promise<THREE.MeshPhysicalMaterial> {
    let entry = this.entries.get(recipe.id);
    if (!entry) {
      const mat = new THREE.MeshPhysicalMaterial({
        name: recipe.name,
        color: recipe.baseColor,
        roughness: recipe.roughness,
        metalness: recipe.metallic,
      });
      entry = {
        material: mat,
        textures: [],
        lastTextureKey: '',
        previewCanvases: null,
      };
      this.entries.set(recipe.id, entry);
    }

    entry.material.name = recipe.name;
    const sig = getTextureSignature(recipe, resolution);

    if (sig !== entry.lastTextureKey) {
      const prevCtrl = this.abortControllers.get(recipe.id);
      if (prevCtrl) prevCtrl.abort();
      const ctrl = new AbortController();
      this.abortControllers.set(recipe.id, ctrl);

      const texSet = await generateTextureSetAsync(recipe, {
        resolution,
        signal: ctrl.signal,
      });

      if (ctrl.signal.aborted) {
        return entry.material;
      }

      // Dispose previous textures cleanly to prevent GPU memory leaks
      entry.textures.forEach((t) => t.dispose());
      entry.textures = [];

      const albedoTex = this.createTextureFromCanvas(texSet.albedo, true);
      const roughTex = this.createTextureFromCanvas(texSet.roughness, false);
      const metalTex = this.createTextureFromCanvas(texSet.metallic, false);
      const normalTex = this.createTextureFromCanvas(texSet.normal, false);
      const aoTex = this.createTextureFromCanvas(texSet.ao, false);
      const heightTex = this.createTextureFromCanvas(texSet.height, false);
      const emissiveTex = texSet.emissive ? this.createTextureFromCanvas(texSet.emissive, true) : null;

      entry.textures.push(albedoTex, roughTex, metalTex, normalTex, aoTex, heightTex);
      if (emissiveTex) entry.textures.push(emissiveTex);

      entry.material.userData.__maps = {
        albedo: albedoTex,
        roughness: roughTex,
        metallic: metalTex,
        normal: normalTex,
        ao: aoTex,
        height: heightTex,
        emissive: emissiveTex,
      };
      entry.material.userData.__hasProceduralMaps = true;
      entry.previewCanvases = texSet;
      entry.lastTextureKey = sig;
    }

    this.applyScalarProperties(entry.material, recipe, wireframe, previewMode);
    return entry.material;
  }

  disposeMaterial(materialId: string): void {
    const ctrl = this.abortControllers.get(materialId);
    if (ctrl) {
      ctrl.abort();
      this.abortControllers.delete(materialId);
    }
    const entry = this.entries.get(materialId);
    if (!entry) return;
    entry.textures.forEach((t) => t.dispose());
    entry.material.dispose();
    this.entries.delete(materialId);
  }

  disposeAll(): void {
    for (const id of Array.from(this.entries.keys())) {
      this.disposeMaterial(id);
    }
  }
}
