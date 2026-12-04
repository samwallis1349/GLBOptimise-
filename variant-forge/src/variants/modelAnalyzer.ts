import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import type { ColorSwatch, DetectedPart } from './types';

export type SplitMode =
  | 'auto'
  | 'geometry'
  | 'color-4'
  | 'color-6'
  | 'color-8'
  | 'uv-islands'
  | 'height-zones'
  | 'none';

const NAMED_COLORS: { name: string; hex: string; rgb: [number, number, number] }[] = [
  { name: 'Crimson Red', hex: '#C83E3B', rgb: [200, 62, 59] },
  { name: 'Scarlet Red', hex: '#DC2626', rgb: [220, 38, 38] },
  { name: 'Burgundy', hex: '#7F1D1D', rgb: [127, 29, 29] },
  { name: 'Forest Green', hex: '#2F855A', rgb: [47, 133, 90] },
  { name: 'Sage Green', hex: '#689F77', rgb: [104, 159, 119] },
  { name: 'Emerald', hex: '#10B981', rgb: [16, 185, 129] },
  { name: 'Terracotta', hex: '#D97742', rgb: [217, 119, 66] },
  { name: 'Warm Peach', hex: '#E6B39A', rgb: [230, 179, 154] },
  { name: 'Warm Ochre', hex: '#E5A93B', rgb: [229, 169, 59] },
  { name: 'Amber Gold', hex: '#F59E0B', rgb: [245, 158, 11] },
  { name: 'Slate Blue', hex: '#3B6EA5', rgb: [59, 110, 165] },
  { name: 'Midnight Navy', hex: '#1E3A5F', rgb: [30, 58, 95] },
  { name: 'Cobalt Blue', hex: '#2563EB', rgb: [37, 99, 235] },
  { name: 'Sky Blue', hex: '#38BDF8', rgb: [56, 189, 248] },
  { name: 'Teal', hex: '#0D9488', rgb: [13, 148, 136] },
  { name: 'Plum Purple', hex: '#7C3AED', rgb: [124, 58, 237] },
  { name: 'Rose Pink', hex: '#DB2777', rgb: [219, 39, 119] },
  { name: 'Warm Oak', hex: '#B5835A', rgb: [181, 131, 90] },
  { name: 'Walnut Brown', hex: '#6B4423', rgb: [107, 68, 35] },
  { name: 'Brass Gold', hex: '#D4A359', rgb: [212, 163, 89] },
  { name: 'Snow White', hex: '#F5F5F4', rgb: [245, 245, 244] },
  { name: 'Ivory Linen', hex: '#E8E3DA', rgb: [232, 227, 218] },
  { name: 'Warm Sand', hex: '#D6C7B2', rgb: [214, 199, 178] },
  { name: 'Cool Slate', hex: '#475569', rgb: [71, 85, 105] },
  { name: 'Charcoal', hex: '#27272A', rgb: [39, 39, 42] },
  { name: 'Jet Black', hex: '#141417', rgb: [20, 20, 23] },
  { name: 'Silver Steel', hex: '#94A3B8', rgb: [148, 163, 184] },
];

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function getNearestColorName(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  let best = NAMED_COLORS[0].name;
  let bestDist = Infinity;
  for (const entry of NAMED_COLORS) {
    const dr = r - entry.rgb[0];
    const dg = g - entry.rgb[1];
    const db = b - entry.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = entry.name;
    }
  }
  return best;
}

export function extractColorsFromImageSource(
  img: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  maxColors = 5
): string[] {
  try {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(img as CanvasImageSource, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    const buckets = new Map<
      string,
      { r: number; g: number; b: number; count: number }
    >();

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 140) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const qr = Math.round(r / 24) * 24;
      const qg = Math.round(g / 24) * 24;
      const qb = Math.round(b / 24) * 24;
      const key = `${qr},${qg},${qb}`;
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.r += r;
        bucket.g += g;
        bucket.b += b;
        bucket.count += 1;
      } else {
        buckets.set(key, { r, g, b, count: 1 });
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
    const picked: [number, number, number][] = [];

    for (const item of sorted) {
      const avg: [number, number, number] = [
        item.r / item.count,
        item.g / item.count,
        item.b / item.count,
      ];
      const tooClose = picked.some(([pr, pg, pb]) => {
        const d = Math.hypot(avg[0] - pr, avg[1] - pg, avg[2] - pb);
        return d < 46;
      });
      if (!tooClose) {
        picked.push(avg);
        if (picked.length >= maxColors) break;
      }
    }

    return picked.map(([r, g, b]) => rgbToHex(r, g, b));
  } catch {
    return [];
  }
}

function cleanPartName(raw: string, fallbackIndex: number): string {
  const cleaned = raw
    .replace(/\.00\d+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^mesh\s*\d*$/i.test(cleaned) || /^object\s*\d*$/i.test(cleaned)) {
    return `Part ${String(fallbackIndex + 1).padStart(2, '0')}`;
  }
  return cleaned
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/**
 * Helper to build child THREE.Mesh objects from grouped triangle indices of a source mesh.
 */
function buildSubMeshesFromTriangleGroups(
  mesh: THREE.Mesh,
  groups: { tris: number[]; name: string; dominantHex?: string }[]
): THREE.Mesh[] {
  const geom = mesh.geometry;
  const pos = geom.attributes.position;
  const indexAttr = geom.index;
  const normAttr = geom.attributes.normal;
  const uvAttr = geom.attributes.uv;
  const colorAttr = geom.attributes.color;
  const baseMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;

  const results: THREE.Mesh[] = [];

  for (const grp of groups) {
    if (grp.tris.length === 0) continue;
    const subGeom = new THREE.BufferGeometry();
    const positions = new Float32Array(grp.tris.length * 9);
    const normals = normAttr ? new Float32Array(grp.tris.length * 9) : null;
    const uvs = uvAttr ? new Float32Array(grp.tris.length * 6) : null;
    const colors = colorAttr ? new Float32Array(grp.tris.length * 9) : null;

    for (let k = 0; k < grp.tris.length; k += 1) {
      const t = grp.tris[k];
      for (let v = 0; v < 3; v += 1) {
        const srcIdx = indexAttr ? indexAttr.getX(t * 3 + v) : t * 3 + v;
        const pOut = (k * 3 + v) * 3;
        positions[pOut] = pos.getX(srcIdx);
        positions[pOut + 1] = pos.getY(srcIdx);
        positions[pOut + 2] = pos.getZ(srcIdx);

        if (normals && normAttr) {
          normals[pOut] = normAttr.getX(srcIdx);
          normals[pOut + 1] = normAttr.getY(srcIdx);
          normals[pOut + 2] = normAttr.getZ(srcIdx);
        }
        if (uvs && uvAttr) {
          const uOut = (k * 3 + v) * 2;
          uvs[uOut] = uvAttr.getX(srcIdx);
          uvs[uOut + 1] = uvAttr.getY(srcIdx);
        }
        if (colors && colorAttr) {
          colors[pOut] = colorAttr.getX(srcIdx);
          colors[pOut + 1] = colorAttr.getY(srcIdx);
          colors[pOut + 2] = colorAttr.getZ(srcIdx);
        }
      }
    }

    subGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (normals) {
      subGeom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    } else {
      subGeom.computeVertexNormals();
    }
    if (uvs) {
      subGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    if (colors) {
      subGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    subGeom.computeBoundingBox();
    subGeom.computeBoundingSphere();

    const clonedMat = baseMat.clone();
    if (grp.dominantHex) {
      clonedMat.userData = {
        ...(clonedMat.userData || {}),
        detectedZoneHex: grp.dominantHex,
      };
    }

    const subMesh = new THREE.Mesh(subGeom, clonedMat);
    subMesh.name = grp.name;
    subMesh.position.copy(mesh.position);
    subMesh.quaternion.copy(mesh.quaternion);
    subMesh.scale.copy(mesh.scale);
    subMesh.castShadow = true;
    subMesh.receiveShadow = true;
    results.push(subMesh);
  }

  return results;
}

/**
 * 1. GEOMETRY ISLAND SPLITTER
 * Separates disconnected 3D pieces merged inside one mesh.
 */
function splitDisconnectedMeshIslands(mesh: THREE.Mesh, maxIslands = 18): THREE.Mesh[] | null {
  const geom = mesh.geometry;
  if (!geom || !geom.attributes.position) return null;
  if (Array.isArray(mesh.material) && mesh.material.length > 1) return null;

  const pos = geom.attributes.position;
  const indexAttr = geom.index;
  const triCount = Math.floor(indexAttr ? indexAttr.count / 3 : pos.count / 3);
  if (triCount < 12 || triCount > 140000) return null;

  const vertexToCluster = new Int32Array(pos.count);
  const spatialMap = new Map<string, number>();
  let clusterCount = 0;

  for (let i = 0; i < pos.count; i += 1) {
    const kx = Math.round(pos.getX(i) * 1000);
    const ky = Math.round(pos.getY(i) * 1000);
    const kz = Math.round(pos.getZ(i) * 1000);
    const key = `${kx}_${ky}_${kz}`;
    let cid = spatialMap.get(key);
    if (cid === undefined) {
      cid = clusterCount++;
      spatialMap.set(key, cid);
    }
    vertexToCluster[i] = cid;
  }

  const parent = new Int32Array(clusterCount);
  for (let i = 0; i < clusterCount; i += 1) parent[i] = i;

  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    let cur = x;
    while (parent[cur] !== root) {
      const next = parent[cur];
      parent[cur] = root;
      cur = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    union(vertexToCluster[i0], vertexToCluster[i1]);
    union(vertexToCluster[i1], vertexToCluster[i2]);
  }

  const islandTris = new Map<number, number[]>();
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const root = find(vertexToCluster[i0]);
    let arr = islandTris.get(root);
    if (!arr) {
      arr = [];
      islandTris.set(root, arr);
    }
    arr.push(t);
  }

  if (islandTris.size <= 1) return null;

  const sortedIslands = Array.from(islandTris.values()).sort((a, b) => b.length - a.length);
  const groupedIslands: number[][] = [];
  for (let i = 0; i < sortedIslands.length; i += 1) {
    if (i < maxIslands) {
      groupedIslands.push(sortedIslands[i]);
    } else {
      groupedIslands[maxIslands - 1].push(...sortedIslands[i]);
    }
  }

  return buildSubMeshesFromTriangleGroups(
    mesh,
    groupedIslands.map((tris, idx) => ({
      tris,
      name: `${mesh.name || 'Object'}_Part_${String(idx + 1).padStart(2, '0')}`,
    }))
  );
}

/**
 * 2. TEXTURE COLOUR-ZONE SEGMENTATION (Solves single-mesh sculpted/AI characters like Santa!)
 * Samples every triangle's true surface colour from its baked albedo UV texture (or vertex colours)
 * and runs deterministic k-means++ clustering so e.g. Santa's Red Coat, White Beard, Black Boots,
 * Peach Face, and Gold Buckle separate cleanly into independently recolourable & lockable parts!
 */
function splitMeshByTextureColors(mesh: THREE.Mesh, targetZones = 6): THREE.Mesh[] | null {
  const geom = mesh.geometry;
  if (!geom || !geom.attributes.position) return null;

  const pos = geom.attributes.position;
  const uvAttr = geom.attributes.uv;
  const colorAttr = geom.attributes.color;
  const indexAttr = geom.index;
  const triCount = Math.floor(indexAttr ? indexAttr.count / 3 : pos.count / 3);
  if (triCount < 16 || triCount > 220000) return null;

  const baseMat = (
    Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  ) as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
  const map = baseMat?.map ?? null;

  // Rasterize texture map once for O(1) UV sampling
  let texPixels: Uint8ClampedArray | null = null;
  let texW = 0;
  let texH = 0;
  let flipY = true;

  if (map && map.image && uvAttr) {
    try {
      const img = map.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap;
      texW = 256;
      texH = 256;
      flipY = map.flipY;
      const canvas = document.createElement('canvas');
      canvas.width = texW;
      canvas.height = texH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img as CanvasImageSource, 0, 0, texW, texH);
        texPixels = ctx.getImageData(0, 0, texW, texH).data;
      }
    } catch {
      texPixels = null;
    }
  }

  if (!texPixels && !colorAttr) return null;

  // Sample average RGB for every triangle
  const triR = new Uint8Array(triCount);
  const triG = new Uint8Array(triCount);
  const triB = new Uint8Array(triCount);

  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    if (texPixels && uvAttr) {
      const u = (uvAttr.getX(i0) + uvAttr.getX(i1) + uvAttr.getX(i2)) / 3;
      const v = (uvAttr.getY(i0) + uvAttr.getY(i1) + uvAttr.getY(i2)) / 3;
      const uNorm = ((u % 1) + 1) % 1;
      const vNorm = ((v % 1) + 1) % 1;
      const px = Math.min(texW - 1, Math.max(0, Math.floor(uNorm * (texW - 1))));
      const py = Math.min(
        texH - 1,
        Math.max(0, Math.floor((flipY ? 1 - vNorm : vNorm) * (texH - 1)))
      );
      const offset = (py * texW + px) * 4;
      triR[t] = texPixels[offset];
      triG[t] = texPixels[offset + 1];
      triB[t] = texPixels[offset + 2];
    } else if (colorAttr) {
      const r = ((colorAttr.getX(i0) + colorAttr.getX(i1) + colorAttr.getX(i2)) / 3) * 255;
      const g = ((colorAttr.getY(i0) + colorAttr.getY(i1) + colorAttr.getY(i2)) / 3) * 255;
      const b = ((colorAttr.getZ(i0) + colorAttr.getZ(i1) + colorAttr.getZ(i2)) / 3) * 255;
      triR[t] = Math.min(255, Math.max(0, Math.round(r)));
      triG[t] = Math.min(255, Math.max(0, Math.round(g)));
      triB[t] = Math.min(255, Math.max(0, Math.round(b)));
    }
  }

  // Deterministic furthest-point seeding (k-means++) on subsampled triangles for speed & crisp separation
  const k = Math.max(2, Math.min(10, targetZones));
  const sampleStep = Math.max(1, Math.floor(triCount / 2400));
  const samples: [number, number, number][] = [];
  for (let t = 0; t < triCount; t += sampleStep) {
    samples.push([triR[t], triG[t], triB[t]]);
  }
  if (samples.length < k) return null;

  // Perceptual weighted squared RGB distance (Redmean approximation — great for distinguishing red/skin/white/black!)
  const colorDistSq = (
    r1: number,
    g1: number,
    b1: number,
    r2: number,
    g2: number,
    b2: number
  ) => {
    const rMean = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
  };

  // Seed 1: pick most saturated or highest-contrast sample first
  let firstIdx = 0;
  let bestSat = -1;
  for (let i = 0; i < samples.length; i += 1) {
    const [r, g, b] = samples[i];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (sat > bestSat) {
      bestSat = sat;
      firstIdx = i;
    }
  }

  const centroids: [number, number, number][] = [[...samples[firstIdx]]];

  while (centroids.length < k) {
    let farthestIdx = -1;
    let farthestDist = -1;
    for (let i = 0; i < samples.length; i += 1) {
      const [r, g, b] = samples[i];
      let minD = Infinity;
      for (const c of centroids) {
        const d = colorDistSq(r, g, b, c[0], c[1], c[2]);
        if (d < minD) minD = d;
      }
      if (minD > farthestDist) {
        farthestDist = minD;
        farthestIdx = i;
      }
    }
    // Stop adding clusters if model genuinely has fewer distinct colours
    if (farthestIdx === -1 || farthestDist < 2200) break;
    centroids.push([...samples[farthestIdx]]);
  }

  if (centroids.length <= 1) return null;

  // 8 iterations of k-means on samples to converge crisp colour centers
  const actualK = centroids.length;
  for (let iter = 0; iter < 8; iter += 1) {
    const sumR = new Float64Array(actualK);
    const sumG = new Float64Array(actualK);
    const sumB = new Float64Array(actualK);
    const counts = new Int32Array(actualK);

    for (let i = 0; i < samples.length; i += 1) {
      const [r, g, b] = samples[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < actualK; c += 1) {
        const d = colorDistSq(r, g, b, centroids[c][0], centroids[c][1], centroids[c][2]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      sumR[bestC] += r;
      sumG[bestC] += g;
      sumB[bestC] += b;
      counts[bestC] += 1;
    }

    for (let c = 0; c < actualK; c += 1) {
      if (counts[c] > 0) {
        centroids[c][0] = sumR[c] / counts[c];
        centroids[c][1] = sumG[c] / counts[c];
        centroids[c][2] = sumB[c] / counts[c];
      }
    }
  }

  // Assign every triangle to its nearest colour zone
  const buckets: number[][] = Array.from({ length: actualK }, () => []);
  for (let t = 0; t < triCount; t += 1) {
    const r = triR[t];
    const g = triG[t];
    const b = triB[t];
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < actualK; c += 1) {
      const d = colorDistSq(r, g, b, centroids[c][0], centroids[c][1], centroids[c][2]);
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    buckets[bestC].push(t);
  }

  // Sort zones largest-first and give each a crisp descriptive colour-region name
  const zoneEntries = buckets
    .map((tris, idx) => {
      const hex = rgbToHex(centroids[idx][0], centroids[idx][1], centroids[idx][2]);
      const baseColorName = getNearestColorName(hex);
      return { tris, hex, baseColorName };
    })
    .filter((z) => z.tris.length > 0)
    .sort((a, b) => b.tris.length - a.tris.length);

  if (zoneEntries.length <= 1) return null;

  const nameCounts = new Map<string, number>();
  const groups = zoneEntries.map((z) => {
    const seen = (nameCounts.get(z.baseColorName) ?? 0) + 1;
    nameCounts.set(z.baseColorName, seen);
    const label =
      seen === 1 ? `${z.baseColorName} Zone` : `${z.baseColorName} Zone ${seen}`;
    return {
      tris: z.tris,
      name: label,
      dominantHex: z.hex,
    };
  });

  return buildSubMeshesFromTriangleGroups(mesh, groups);
}

/**
 * 3. UV ISLAND SPLITTER
 * Separates cleanly unwrapped UV shells (e.g. Hat UV shell, Coat UV shell, Boots UV shell).
 */
function splitMeshByUvIslands(mesh: THREE.Mesh, maxIslands = 14): THREE.Mesh[] | null {
  const geom = mesh.geometry;
  const uvAttr = geom?.attributes.uv;
  if (!geom || !uvAttr) return null;

  const indexAttr = geom.index;
  const triCount = Math.floor(indexAttr ? indexAttr.count / 3 : uvAttr.count / 3);
  if (triCount < 12 || triCount > 120000) return null;

  const vertToCluster = new Int32Array(uvAttr.count);
  const uvMap = new Map<string, number>();
  let clusterCount = 0;

  for (let i = 0; i < uvAttr.count; i += 1) {
    const ku = Math.round(uvAttr.getX(i) * 500);
    const kv = Math.round(uvAttr.getY(i) * 500);
    const key = `${ku}_${kv}`;
    let cid = uvMap.get(key);
    if (cid === undefined) {
      cid = clusterCount++;
      uvMap.set(key, cid);
    }
    vertToCluster[i] = cid;
  }

  const parent = new Int32Array(clusterCount);
  for (let i = 0; i < clusterCount; i += 1) parent[i] = i;

  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    let cur = x;
    while (parent[cur] !== root) {
      const next = parent[cur];
      parent[cur] = root;
      cur = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    union(vertToCluster[i0], vertToCluster[i1]);
    union(vertToCluster[i1], vertToCluster[i2]);
  }

  const islandTris = new Map<number, number[]>();
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const root = find(vertToCluster[i0]);
    let arr = islandTris.get(root);
    if (!arr) {
      arr = [];
      islandTris.set(root, arr);
    }
    arr.push(t);
  }

  if (islandTris.size <= 1) return null;

  const sortedIslands = Array.from(islandTris.values()).sort((a, b) => b.length - a.length);
  const groupedIslands: number[][] = [];
  for (let i = 0; i < sortedIslands.length; i += 1) {
    if (i < maxIslands) {
      groupedIslands.push(sortedIslands[i]);
    } else {
      groupedIslands[maxIslands - 1].push(...sortedIslands[i]);
    }
  }

  return buildSubMeshesFromTriangleGroups(
    mesh,
    groupedIslands.map((tris, idx) => ({
      tris,
      name: `UV_Shell_${String(idx + 1).padStart(2, '0')}`,
    }))
  );
}

/**
 * 4. HEIGHT ZONE SPLITTER
 * Clean horizontal bands (Head/Top -> Upper -> Mid -> Lower -> Base) for solid untextured sculpts.
 */
function splitMeshByHeightZones(mesh: THREE.Mesh, bandCount = 5): THREE.Mesh[] | null {
  const geom = mesh.geometry;
  const pos = geom?.attributes.position;
  if (!geom || !pos) return null;

  const indexAttr = geom.index;
  const triCount = Math.floor(indexAttr ? indexAttr.count / 3 : pos.count / 3);
  if (triCount < 16) return null;

  geom.computeBoundingBox();
  const box = geom.boundingBox;
  if (!box) return null;
  const minY = box.min.y;
  const spanY = Math.max(box.max.y - box.min.y, 1e-5);

  const bands: number[][] = Array.from({ length: bandCount }, () => []);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const avgY = (pos.getY(i0) + pos.getY(i1) + pos.getY(i2)) / 3;
    const norm = Math.min(0.999, Math.max(0, (avgY - minY) / spanY));
    const idx = Math.floor(norm * bandCount);
    bands[idx].push(t);
  }

  const bandLabels = ['Base / Boots', 'Lower Body', 'Mid Torso', 'Upper / Chest', 'Top / Head'];
  const groups = bands
    .map((tris, idx) => ({
      tris,
      name: bandLabels[idx] || `Section_${idx + 1}`,
    }))
    .filter((g) => g.tris.length > 0)
    .reverse(); // Top-to-bottom order in UI

  if (groups.length <= 1) return null;
  return buildSubMeshesFromTriangleGroups(mesh, groups);
}

/**
 * Normalizes scale (fits within ~2.8 units), centers XZ at 0, and grounds Y bottom at 0.
 */
export function normalizeAndGroundModel(root: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = root.name || 'Imported_Model';
  wrapper.add(root);

  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 2.8 / maxDim;
  root.scale.multiplyScalar(scale);

  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(wrapper);
  const center = scaledBox.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= scaledBox.min.y;

  wrapper.updateMatrixWorld(true);
  return wrapper;
}

export interface AnalyzedModelResult {
  root: THREE.Group;
  parts: DetectedPart[];
  initialSwatches: ColorSwatch[];
  appliedSplitMethod: string;
  baselineMaterials: Map<
    string,
    { color: THREE.Color; map: THREE.Texture | null; roughness: number; metalness: number }
  >;
}

function ensureStandardMaterial(mat: THREE.Material): THREE.MeshStandardMaterial {
  if (mat instanceof THREE.MeshStandardMaterial) {
    const cloned = mat.clone();
    cloned.userData = { ...(mat.userData || {}) };
    return cloned;
  }
  const anyMat = mat as THREE.MeshPhongMaterial & {
    color?: THREE.Color;
    map?: THREE.Texture | null;
  };
  const std = new THREE.MeshStandardMaterial({
    name: mat.name || 'Standard_Mat',
    color: anyMat.color ? anyMat.color.clone() : new THREE.Color('#CCCCCC'),
    map: anyMat.map ?? null,
    roughness: 0.72,
    metalness: 0.08,
  });
  std.userData = { ...(mat.userData || {}) };
  return std;
}

function replaceMeshWithParts(mesh: THREE.Mesh, parts: THREE.Mesh[]): void {
  if (!mesh.parent) return;
  const parent = mesh.parent;
  parent.remove(mesh);
  parts.forEach((child) => parent.add(child));
  mesh.geometry.dispose();
}

export function analyzeModelAndDetectParts(
  rawObject: THREE.Object3D,
  splitMode: SplitMode | boolean = 'auto'
): AnalyzedModelResult {
  const mode: SplitMode =
    typeof splitMode === 'boolean' ? (splitMode ? 'auto' : 'none') : splitMode;

  const root = normalizeAndGroundModel(rawObject);

  const collectMeshes = (): THREE.Mesh[] => {
    const list: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) list.push(obj);
    });
    return list;
  };

  let meshes = collectMeshes();
  let appliedSplitMethod = 'Native Meshes';

  if (mode === 'geometry') {
    for (const mesh of meshes) {
      const split = splitDisconnectedMeshIslands(mesh, 18);
      if (split && split.length > 1) {
        replaceMeshWithParts(mesh, split);
        appliedSplitMethod = 'Geometry Islands';
      }
    }
  } else if (mode === 'color-4' || mode === 'color-6' || mode === 'color-8') {
    const k = mode === 'color-4' ? 4 : mode === 'color-8' ? 8 : 6;
    for (const mesh of meshes) {
      const split = splitMeshByTextureColors(mesh, k);
      if (split && split.length > 1) {
        replaceMeshWithParts(mesh, split);
        appliedSplitMethod = `Colour Zones (${split.length})`;
      }
    }
  } else if (mode === 'uv-islands') {
    for (const mesh of meshes) {
      const split = splitMeshByUvIslands(mesh, 14);
      if (split && split.length > 1) {
        replaceMeshWithParts(mesh, split);
        appliedSplitMethod = 'UV Islands';
      }
    }
  } else if (mode === 'height-zones') {
    for (const mesh of meshes) {
      const split = splitMeshByHeightZones(mesh, 5);
      if (split && split.length > 1) {
        replaceMeshWithParts(mesh, split);
        appliedSplitMethod = 'Height Sections';
      }
    }
  } else if (mode === 'auto') {
    // 1. If model already has <= 3 meshes, first split disconnected 3D geometry islands
    if (meshes.length <= 3) {
      for (const mesh of meshes) {
        const split = splitDisconnectedMeshIslands(mesh, 16);
        if (split && split.length > 1) {
          replaceMeshWithParts(mesh, split);
          appliedSplitMethod = 'Geometry Islands';
        }
      }
    }

    // 2. If STILL <= 2 meshes (e.g. a single watertight textured Santa sculpt!), split by baked texture colour zones!
    meshes = collectMeshes();
    if (meshes.length <= 2) {
      let colorSplitWorked = false;
      for (const mesh of meshes) {
        const split = splitMeshByTextureColors(mesh, 6);
        if (split && split.length > 1) {
          replaceMeshWithParts(mesh, split);
          colorSplitWorked = true;
          appliedSplitMethod = `Auto Colour Zones (${split.length})`;
        }
      }

      // 3. If untextured single welded mesh, try UV islands then Height Sections
      if (!colorSplitWorked) {
        meshes = collectMeshes();
        for (const mesh of meshes) {
          const uvSplit = splitMeshByUvIslands(mesh, 12);
          if (uvSplit && uvSplit.length > 1) {
            replaceMeshWithParts(mesh, uvSplit);
            appliedSplitMethod = 'Auto UV Islands';
          } else {
            const hSplit = splitMeshByHeightZones(mesh, 5);
            if (hSplit && hSplit.length > 1) {
              replaceMeshWithParts(mesh, hSplit);
              appliedSplitMethod = 'Auto Height Sections';
            }
          }
        }
      }
    }
  }

  const parts: DetectedPart[] = [];
  const baselineMaterials = new Map<
    string,
    { color: THREE.Color; map: THREE.Texture | null; roughness: number; metalness: number }
  >();
  const swatchMap = new Map<string, ColorSwatch>();

  const registerSwatch = (hex: string, sourceLabel: string) => {
    const upper = hex.toUpperCase();
    const [r, g, b] = hexToRgb(upper);
    for (const existing of swatchMap.values()) {
      const [er, eg, eb] = hexToRgb(existing.hex);
      if (Math.hypot(r - er, g - eg, b - eb) < 28) return;
    }
    swatchMap.set(upper, {
      id: `init-${swatchMap.size + 1}-${upper.slice(1)}`,
      hex: upper,
      name: getNearestColorName(upper),
      source: 'initial',
      sourceLabel,
      enabled: true,
    });
  };

  let partCounter = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const geom = obj.geometry;
    const totalTris = geom.index
      ? Math.floor(geom.index.count / 3)
      : Math.floor((geom.attributes.position?.count ?? 0) / 3);

    if (Array.isArray(obj.material)) {
      const clonedMats = obj.material.map((m) => ensureStandardMaterial(m));
      obj.material = clonedMats;

      clonedMats.forEach((mat, matIdx) => {
        const partId = `${obj.uuid}::${matIdx}`;
        const label = cleanPartName(
          mat.name && !/^material/i.test(mat.name)
            ? `${obj.name || 'Mesh'} ${mat.name}`
            : `${obj.name || 'Mesh'} Slot ${matIdx + 1}`,
          partCounter
        );

        const zoneHex = mat.userData?.detectedZoneHex as string | undefined;
        let hex = zoneHex || `#${mat.color.getHexString().toUpperCase()}`;
        if (!zoneHex && mat.map && mat.map.image) {
          const texHexes = extractColorsFromImageSource(
            mat.map.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap,
            3
          );
          if (texHexes.length > 0) {
            if (hex === '#FFFFFF') hex = texHexes[0];
            texHexes.forEach((th) => registerSwatch(th, label));
          }
        }
        registerSwatch(hex, label);

        baselineMaterials.set(partId, {
          color: mat.color.clone(),
          map: mat.map ?? null,
          roughness: mat.roughness,
          metalness: mat.metalness,
        });

        parts.push({
          id: partId,
          name: label,
          meshUuid: obj.uuid,
          materialIndex: matIdx,
          triangleCount: Math.max(1, Math.floor(totalTris / clonedMats.length)),
          initialHex: hex,
          initialColorName: getNearestColorName(hex),
          hasInitialMap: Boolean(mat.map),
          roughness: mat.roughness,
          metalness: mat.metalness,
          locked: false,
        });
        partCounter += 1;
      });
    } else {
      const mat = ensureStandardMaterial(obj.material);
      obj.material = mat;

      const partId = obj.uuid;
      const label = cleanPartName(obj.name || mat.name || '', partCounter);

      const zoneHex = mat.userData?.detectedZoneHex as string | undefined;
      let hex = zoneHex || `#${mat.color.getHexString().toUpperCase()}`;
      if (!zoneHex && mat.map && mat.map.image) {
        const texHexes = extractColorsFromImageSource(
          mat.map.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap,
          3
        );
        if (texHexes.length > 0) {
          if (hex === '#FFFFFF') hex = texHexes[0];
          texHexes.forEach((th) => registerSwatch(th, label));
        }
      }
      registerSwatch(hex, label);

      baselineMaterials.set(partId, {
        color: mat.color.clone(),
        map: mat.map ?? null,
        roughness: mat.roughness,
        metalness: mat.metalness,
      });

      parts.push({
        id: partId,
        name: label,
        meshUuid: obj.uuid,
        materialIndex: null,
        triangleCount: totalTris,
        initialHex: hex,
        initialColorName: getNearestColorName(hex),
        hasInitialMap: Boolean(mat.map),
        roughness: mat.roughness,
        metalness: mat.metalness,
        locked: false,
      });
      partCounter += 1;
    }
  });

  return {
    root,
    parts,
    initialSwatches: Array.from(swatchMap.values()),
    appliedSplitMethod,
    baselineMaterials,
  };
}

export async function loadModelFromFile(file: File): Promise<THREE.Object3D> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    return new Promise<THREE.Object3D>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err instanceof Error ? err : new Error('Failed to parse GLB/GLTF file'))
      );
    });
  }

  if (ext === 'fbx') {
    const loader = new FBXLoader();
    const obj = loader.parse(buffer, '');
    return obj;
  }

  if (ext === 'obj') {
    const loader = new OBJLoader();
    const text = new TextDecoder().decode(buffer);
    return loader.parse(text);
  }

  throw new Error(`Unsupported 3D format ".${ext}". Please upload .glb, .gltf, .fbx, or .obj.`);
}
