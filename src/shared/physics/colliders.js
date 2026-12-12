/**
 * Shared collider simplification & generation module.
 *
 * Used by:
 *   1. GLB Optimiser — generates Box, Sphere, Capsule, or Convex Hull collider
 *      meshes and appends them as named collider nodes (UCX_/UBX_/USP_/UCP_,
 *      COL_, or Godot -colonly) into the gltf-transform Document.
 *   2. Asset Arranger — computes exact primitive/convex descriptors from any
 *      Three.js Object3D so Rapier rigid bodies and wireframe overlays share
 *      the exact same collider math.
 */

import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { isColliderName } from './diagnostics.js';

export const COLLIDER_SHAPES = [
  { id: 'convex', label: 'Convex Hull', description: 'Tight convex wrap (best for irregular props)' },
  { id: 'box', label: 'Box', description: 'Axis-aligned bounding box (fastest)' },
  { id: 'sphere', label: 'Sphere', description: 'Bounding sphere (balls, rocks, heads)' },
  { id: 'capsule', label: 'Capsule', description: 'Rounded cylinder along longest axis (characters, pillars)' },
  { id: 'auto', label: 'Auto', description: 'Picks the tightest simple primitive automatically' },
];

export const COLLIDER_NAMING = [
  { id: 'unreal', label: 'Unreal (UCX_ / UBX_ / USP_ / UCP_)' },
  { id: 'generic', label: 'Generic (COL_)' },
  { id: 'godot', label: 'Godot (-colonly)' },
];

const UNREAL_PREFIX = {
  convex: 'UCX_',
  box: 'UBX_',
  sphere: 'USP_',
  capsule: 'UCP_',
};

/**
 * Formats a collider node/mesh name according to engine convention.
 * @param {string} baseName
 * @param {'convex'|'box'|'sphere'|'capsule'} shape
 * @param {'unreal'|'generic'|'godot'} naming
 * @param {number} [index]
 */
export function formatColliderName(baseName, shape, naming = 'unreal', index = 0) {
  const clean = String(baseName || `Mesh_${index}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || `Mesh_${index}`;
  if (naming === 'godot') return `${clean}-colonly`;
  if (naming === 'generic') return `COL_${clean}`;
  const prefix = UNREAL_PREFIX[shape] || 'UCX_';
  return `${prefix}${clean}`;
}

// ---------------------------------------------------------------------------
// Core geometry math (works on raw Float32Array xyz points)
// ---------------------------------------------------------------------------

/**
 * Computes a simplified collider descriptor + triangle mesh from a flat xyz point array.
 *
 * @param {Float32Array | number[]} flatPoints  [x0, y0, z0, x1, y1, z1, ...]
 * @param {'convex'|'box'|'sphere'|'capsule'|'auto'} [requestedShape='convex']
 * @returns {{
 *   shape: 'convex'|'box'|'sphere'|'capsule',
 *   center: [number, number, number],
 *   halfExtents: [number, number, number],
 *   radius?: number,
 *   halfHeight?: number,
 *   axis?: 'x'|'y'|'z',
 *   positions: Float32Array,
 *   indices: Uint16Array | Uint32Array,
 *   hullPoints?: Float32Array,
 *   vertexCount: number,
 *   triangleCount: number,
 * } | null}
 */
export function computeColliderFromPoints(flatPoints, requestedShape = 'convex') {
  const n = Math.floor((flatPoints?.length || 0) / 3);
  if (n < 1) return null;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const x = flatPoints[i * 3];
    const y = flatPoints[i * 3 + 1];
    const z = flatPoints[i * 3 + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) return null;

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const hx = Math.max((maxX - minX) * 0.5, 0.005);
  const hy = Math.max((maxY - minY) * 0.5, 0.005);
  const hz = Math.max((maxZ - minZ) * 0.5, 0.005);

  let shape = requestedShape;
  if (shape === 'auto') {
    shape = chooseAutoShape(flatPoints, n, [cx, cy, cz], [hx, hy, hz]);
  }

  if (shape === 'box') return buildBoxDescriptor([cx, cy, cz], [hx, hy, hz]);
  if (shape === 'sphere') return buildSphereDescriptor(flatPoints, n, [cx, cy, cz], [hx, hy, hz]);
  if (shape === 'capsule') return buildCapsuleDescriptor(flatPoints, n, [cx, cy, cz], [hx, hy, hz]);
  return buildConvexDescriptor(flatPoints, n, [cx, cy, cz], [hx, hy, hz]);
}

function chooseAutoShape(flatPoints, n, center, halfExtents) {
  const [hx, hy, hz] = halfExtents;
  const sorted = [hx, hy, hz].sort((a, b) => b - a);
  const longest = sorted[0];
  const mid = sorted[1];
  const shortest = sorted[2];

  // Check if points closely fill a sphere.
  const [cx, cy, cz] = center;
  let maxR2 = 0;
  const step = Math.max(1, Math.floor(n / 400));
  for (let i = 0; i < n; i += step) {
    const dx = flatPoints[i * 3] - cx;
    const dy = flatPoints[i * 3 + 1] - cy;
    const dz = flatPoints[i * 3 + 2] - cz;
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > maxR2) maxR2 = r2;
  }
  const r = Math.sqrt(maxR2);
  const boxDiag = Math.hypot(hx, hy, hz);
  // If bounding radius is close to half-extent (not corner-heavy like a cube), prefer sphere.
  if (longest / shortest < 1.25 && r < boxDiag * 0.78) return 'sphere';
  // Elongated along one primary axis with nearly round cross-section -> capsule.
  if (longest / mid > 1.75 && mid / shortest < 1.45) return 'capsule';
  // If vertices reach near box corners, a simple box is tight and super cheap.
  if (r > boxDiag * 0.92 && n < 2500) return 'box';
  return 'convex';
}

function buildBoxDescriptor(center, halfExtents) {
  const [cx, cy, cz] = center;
  const [hx, hy, hz] = halfExtents;
  const positions = new Float32Array([
    cx - hx, cy - hy, cz - hz,
    cx + hx, cy - hy, cz - hz,
    cx + hx, cy + hy, cz - hz,
    cx - hx, cy + hy, cz - hz,
    cx - hx, cy - hy, cz + hz,
    cx + hx, cy - hy, cz + hz,
    cx + hx, cy + hy, cz + hz,
    cx - hx, cy + hy, cz + hz,
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, // -Z
    4, 5, 6, 4, 6, 7, // +Z
    0, 1, 5, 0, 5, 4, // -Y
    2, 3, 7, 2, 7, 6, // +Y
    0, 4, 7, 0, 7, 3, // -X
    1, 2, 6, 1, 6, 5, // +X
  ]);
  return {
    shape: 'box',
    center,
    halfExtents,
    positions,
    indices,
    vertexCount: 8,
    triangleCount: 12,
  };
}

function buildSphereDescriptor(flatPoints, n, center, halfExtents) {
  const [cx, cy, cz] = center;
  let maxR2 = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = flatPoints[i * 3] - cx;
    const dy = flatPoints[i * 3 + 1] - cy;
    const dz = flatPoints[i * 3 + 2] - cz;
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > maxR2) maxR2 = r2;
  }
  const radius = Math.max(Math.sqrt(maxR2), 0.005);
  const geo = new THREE.SphereGeometry(radius, 14, 10);
  geo.translate(cx, cy, cz);
  const { positions, indices } = extractBufferGeo(geo);
  geo.dispose();
  return {
    shape: 'sphere',
    center,
    halfExtents,
    radius,
    positions,
    indices,
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
  };
}

function buildCapsuleDescriptor(flatPoints, n, center, halfExtents) {
  const [cx, cy, cz] = center;
  const [hx, hy, hz] = halfExtents;

  // Align capsule along longest bounding axis.
  let axis = 'y';
  let majorHalf = hy;
  if (hx >= hy && hx >= hz) {
    axis = 'x';
    majorHalf = hx;
  } else if (hz >= hy && hz >= hx) {
    axis = 'z';
    majorHalf = hz;
  }

  // Measure radial distance perpendicular to the chosen major axis.
  let maxRad2 = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = flatPoints[i * 3] - cx;
    const dy = flatPoints[i * 3 + 1] - cy;
    const dz = flatPoints[i * 3 + 2] - cz;
    let r2 = 0;
    if (axis === 'y') r2 = dx * dx + dz * dz;
    else if (axis === 'x') r2 = dy * dy + dz * dz;
    else r2 = dx * dx + dy * dy;
    if (r2 > maxRad2) maxRad2 = r2;
  }
  const radius = Math.max(Math.sqrt(maxRad2), 0.005);
  // Total capsule length = 2 * halfHeight + 2 * radius.
  const halfHeight = Math.max(majorHalf - radius, 0.005);

  const geo = new THREE.CapsuleGeometry(radius, halfHeight * 2, 5, 12);
  if (axis === 'x') geo.rotateZ(-Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);
  geo.translate(cx, cy, cz);
  const { positions, indices } = extractBufferGeo(geo);
  geo.dispose();

  return {
    shape: 'capsule',
    center,
    halfExtents,
    axis,
    radius,
    halfHeight,
    positions,
    indices,
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
  };
}

function buildConvexDescriptor(flatPoints, n, center, halfExtents) {
  const sampleVectors = samplePointsForHull(flatPoints, n, 480);
  if (sampleVectors.length < 4) return buildBoxDescriptor(center, halfExtents);

  try {
    const hull = new ConvexHull().setFromPoints(sampleVectors);
    const faces = hull.faces;
    if (!faces || faces.length < 4) return buildBoxDescriptor(center, halfExtents);

    // Deduplicate hull vertices by reference / quantized key to produce compact indexed mesh.
    const vertIndex = new Map();
    const outPositions = [];
    const outIndices = [];

    const addVertex = (v) => {
      const key = `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
      let idx = vertIndex.get(key);
      if (idx === undefined) {
        idx = outPositions.length / 3;
        outPositions.push(v.x, v.y, v.z);
        vertIndex.set(key, idx);
      }
      return idx;
    };

    for (let i = 0; i < faces.length; i += 1) {
      const face = faces[i];
      let edge = face.edge;
      const ring = [];
      do {
        ring.push(addVertex(edge.head().point));
        edge = edge.next;
      } while (edge !== face.edge);
      // Fan-triangulate polygon face (typically already a triangle).
      for (let k = 1; k + 1 < ring.length; k += 1) {
        const a = ring[0], b = ring[k], c = ring[k + 1];
        if (a !== b && b !== c && c !== a) outIndices.push(a, b, c);
      }
    }

    if (outIndices.length < 12) return buildBoxDescriptor(center, halfExtents);

    const positions = new Float32Array(outPositions);
    const indices =
      outPositions.length / 3 > 65535
        ? new Uint32Array(outIndices)
        : new Uint16Array(outIndices);

    return {
      shape: 'convex',
      center,
      halfExtents,
      positions,
      indices,
      hullPoints: positions,
      vertexCount: positions.length / 3,
      triangleCount: indices.length / 3,
    };
  } catch {
    // Coplanar / degenerate mesh falls back cleanly to bounding box.
    return buildBoxDescriptor(center, halfExtents);
  }
}

/**
 * Keeps QuickHull fast and tight even on 200k-vertex meshes:
 * always preserves the 26 extremal points (corners, edges, face extremes)
 * plus a uniformly strided sample up to `maxPoints`.
 */
function samplePointsForHull(flatPoints, n, maxPoints = 480) {
  if (n <= maxPoints) {
    const out = new Array(n);
    for (let i = 0; i < n; i += 1) {
      out[i] = new THREE.Vector3(flatPoints[i * 3], flatPoints[i * 3 + 1], flatPoints[i * 3 + 2]);
    }
    return out;
  }

  const dirs = [];
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        dirs.push([dx, dy, dz]);
      }
    }
  }
  const bestDot = new Float64Array(dirs.length).fill(-Infinity);
  const bestIdx = new Int32Array(dirs.length).fill(-1);

  for (let i = 0; i < n; i += 1) {
    const x = flatPoints[i * 3];
    const y = flatPoints[i * 3 + 1];
    const z = flatPoints[i * 3 + 2];
    for (let d = 0; d < dirs.length; d += 1) {
      const dot = x * dirs[d][0] + y * dirs[d][1] + z * dirs[d][2];
      if (dot > bestDot[d]) {
        bestDot[d] = dot;
        bestIdx[d] = i;
      }
    }
  }

  const chosen = new Set();
  for (let d = 0; d < bestIdx.length; d += 1) {
    if (bestIdx[d] >= 0) chosen.add(bestIdx[d]);
  }
  const remaining = Math.max(16, maxPoints - chosen.size);
  const step = n / remaining;
  for (let k = 0; k < remaining; k += 1) {
    chosen.add(Math.min(n - 1, Math.floor(k * step)));
  }

  const out = [];
  for (const idx of chosen) {
    out.push(new THREE.Vector3(flatPoints[idx * 3], flatPoints[idx * 3 + 1], flatPoints[idx * 3 + 2]));
  }
  return out;
}

function extractBufferGeo(geo) {
  const posAttr = geo.getAttribute('position');
  const positions = new Float32Array(posAttr.array.length);
  positions.set(posAttr.array);
  let indices;
  if (geo.index) {
    const src = geo.index.array;
    indices = src.length > 65535 ? new Uint32Array(src) : new Uint16Array(src);
  } else {
    const count = posAttr.count;
    indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i += 1) indices[i] = i;
  }
  return { positions, indices };
}

// ---------------------------------------------------------------------------
// Consumer 1: gltf-transform Document collider injection (GLB Optimiser)
// ---------------------------------------------------------------------------

/**
 * Generates simplified collider meshes and attaches them as named collider nodes
 * to a glTF-Transform Document.
 *
 * @param {import('@gltf-transform/core').Document} document
 * @param {{
 *   shape?: 'convex'|'box'|'sphere'|'capsule'|'auto',
 *   scope?: 'per-mesh'|'merged',
 *   naming?: 'unreal'|'generic'|'godot',
 * }} [options]
 * @returns {{ created: number, totalTriangles: number, colliders: Array<{ name: string, shape: string, triangles: number, vertices: number }> }}
 */
export function addCollidersToDocument(document, options = {}) {
  const shape = options.shape || 'convex';
  const scope = options.scope || 'per-mesh';
  const naming = options.naming || 'unreal';

  const root = document.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  if (!scene) return { created: 0, totalTriangles: 0, colliders: [] };

  const buffer = root.listBuffers()[0] || document.createBuffer();

  // Remove any previously generated AssetBench colliders if re-running? No — skip existing collider nodes instead.
  const existingNames = new Set(root.listNodes().map((n) => n.getName()).filter(Boolean));

  const uniqueName = (desired) => {
    if (!existingNames.has(desired)) {
      existingNames.add(desired);
      return desired;
    }
    let idx = 1;
    while (existingNames.has(`${desired}_${String(idx).padStart(2, '0')}`)) idx += 1;
    const finalName = `${desired}_${String(idx).padStart(2, '0')}`;
    existingNames.add(finalName);
    return finalName;
  };

  // Transparent collider material so standard viewers don't obscure the visual model,
  // while our Optimise GLB wireframe toggle highlights every collider node crisply.
  const colliderMat = document
    .createMaterial('AssetBench_Collider_Mat')
    .setBaseColorFactor([0.18, 0.9, 0.58, 0.0])
    .setAlphaMode('BLEND')
    .setRoughnessFactor(1)
    .setMetallicFactor(0)
    .setDoubleSided(false);

  const createdList = [];
  let totalTriangles = 0;

  const createColliderNode = (name, descriptor) => {
    const posAccessor = document
      .createAccessor(`${name}_POS`)
      .setType('VEC3')
      .setArray(descriptor.positions)
      .setBuffer(buffer);
    const idxAccessor = document
      .createAccessor(`${name}_IDX`)
      .setType('SCALAR')
      .setArray(descriptor.indices)
      .setBuffer(buffer);

    const prim = document
      .createPrimitive()
      .setAttribute('POSITION', posAccessor)
      .setIndices(idxAccessor)
      .setMaterial(colliderMat);

    const mesh = document.createMesh(name).addPrimitive(prim);
    mesh.setExtras({ assetbenchCollider: true, colliderShape: descriptor.shape });

    const node = document.createNode(name).setMesh(mesh);
    node.setExtras({ assetbenchCollider: true, colliderShape: descriptor.shape });

    createdList.push({
      name,
      shape: descriptor.shape,
      triangles: descriptor.triangleCount,
      vertices: descriptor.vertexCount,
    });
    totalTriangles += descriptor.triangleCount;
    return node;
  };

  if (scope === 'merged') {
    // Gather all visual mesh vertices in scene world space.
    const allCoords = [];
    const tmpVec = new THREE.Vector3();
    const mat4 = new THREE.Matrix4();

    const visit = (node, parentMat) => {
      const localMat = nodeToMatrix4(node);
      const worldMat = parentMat ? parentMat.clone().multiply(localMat) : localMat;
      const mesh = node.getMesh();
      if (mesh && !isColliderName(node.getName()) && !isColliderName(mesh.getName())) {
        for (const prim of mesh.listPrimitives()) {
          const pos = prim.getAttribute('POSITION');
          if (!pos) continue;
          const arr = pos.getArray();
          if (!arr) continue;
          const count = pos.getCount();
          for (let i = 0; i < count; i += 1) {
            tmpVec.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]).applyMatrix4(worldMat);
            allCoords.push(tmpVec.x, tmpVec.y, tmpVec.z);
          }
        }
      }
      for (const child of node.listChildren()) visit(child, worldMat);
    };

    for (const rootNode of scene.listChildren()) visit(rootNode, mat4.identity());
    if (allCoords.length >= 9) {
      const descriptor = computeColliderFromPoints(new Float32Array(allCoords), shape);
      if (descriptor) {
        const base = scene.getName() || 'Model';
        const colName = uniqueName(formatColliderName(base, descriptor.shape, naming, 0));
        const colNode = createColliderNode(colName, descriptor);
        scene.addChild(colNode);
      }
    }
  } else {
    // Per-mesh: generate one collider node per visual mesh node, attached as sibling
    // with the exact same local transform so it tracks the visual mesh cleanly.
    const visualMeshNodes = [];
    const collect = (node, parent) => {
      const mesh = node.getMesh();
      if (mesh && !isColliderName(node.getName()) && !isColliderName(mesh.getName())) {
        visualMeshNodes.push({ node, parent, mesh });
      }
      for (const child of node.listChildren()) collect(child, node);
    };
    for (const rootNode of scene.listChildren()) collect(rootNode, null);

    // Cache descriptors per gltf-transform Mesh if instanced across multiple nodes.
    const meshDescCache = new Map();

    visualMeshNodes.forEach(({ node, parent, mesh }, idx) => {
      let descriptor = meshDescCache.get(mesh);
      if (descriptor === undefined) {
        const coords = [];
        for (const prim of mesh.listPrimitives()) {
          const pos = prim.getAttribute('POSITION');
          const arr = pos?.getArray();
          if (!arr) continue;
          for (let i = 0; i < arr.length; i += 1) coords.push(arr[i]);
        }
        descriptor = coords.length >= 9 ? computeColliderFromPoints(new Float32Array(coords), shape) : null;
        meshDescCache.set(mesh, descriptor);
      }
      if (!descriptor) return;

      const base = node.getName() || mesh.getName() || `Mesh_${idx}`;
      const colName = uniqueName(formatColliderName(base, descriptor.shape, naming, idx));
      const colNode = createColliderNode(colName, descriptor);
      colNode.setTranslation(node.getTranslation());
      colNode.setRotation(node.getRotation());
      colNode.setScale(node.getScale());

      if (parent) parent.addChild(colNode);
      else scene.addChild(colNode);
    });
  }

  if (createdList.length === 0) {
    colliderMat.dispose();
  }

  return {
    created: createdList.length,
    totalTriangles,
    colliders: createdList,
  };
}

function nodeToMatrix4(node) {
  const m = new THREE.Matrix4();
  const t = node.getTranslation();
  const r = node.getRotation();
  const s = node.getScale();
  m.compose(
    new THREE.Vector3(t[0], t[1], t[2]),
    new THREE.Quaternion(r[0], r[1], r[2], r[3]),
    new THREE.Vector3(s[0], s[1], s[2])
  );
  return m;
}

// ---------------------------------------------------------------------------
// Consumer 2: Three.js Object3D collider extraction & wireframe preview
// ---------------------------------------------------------------------------

/**
 * Extracts a collider descriptor in the local frame of `rootObject` (with
 * `rootObject.scale` baked in so Rapier colliders match the visible scaled size,
 * while translation & rotation remain controlled by the rigid body).
 *
 * @param {THREE.Object3D} rootObject
 * @param {'convex'|'box'|'sphere'|'capsule'|'auto'} [shape='convex']
 */
export function computeColliderFromObject3D(rootObject, shape = 'convex') {
  rootObject.updateMatrixWorld(true);
  // Inverse of rigid-body TRS *without* scale, so points are in scaled-local metres!
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const worldScale = new THREE.Vector3();
  rootObject.matrixWorld.decompose(worldPos, worldQuat, worldScale);

  const rigidWorld = new THREE.Matrix4().compose(worldPos, worldQuat, new THREE.Vector3(1, 1, 1));
  const invRigidWorld = rigidWorld.clone().invert();
  const toBodySpace = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const coords = [];

  rootObject.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    if (isColliderName(node.name) || node.userData?.assetbenchCollider) return;
    const pos = node.geometry.getAttribute('position');
    if (!pos || pos.count === 0) return;

    toBodySpace.multiplyMatrices(invRigidWorld, node.matrixWorld);
    // Stride huge meshes slightly during extraction to stay instant even for 100k+ tris.
    const stride = pos.count > 12000 ? Math.ceil(pos.count / 12000) : 1;
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toBodySpace);
      coords.push(v.x, v.y, v.z);
    }
  });

  if (coords.length < 9) return null;
  return computeColliderFromPoints(new Float32Array(coords), shape);
}

/**
 * Builds a crisp wireframe LineSegments preview mesh for a collider descriptor.
 * @param {ReturnType<typeof computeColliderFromPoints>} descriptor
 * @param {number} [color=0x3ddc84]
 */
export function buildColliderWireframe(descriptor, color = 0x3ddc84) {
  if (!descriptor) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(descriptor.positions, 3));
  geo.setIndex(new THREE.BufferAttribute(descriptor.indices, 1));
  const edges = new THREE.EdgesGeometry(geo, 12);
  geo.dispose();
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
    depthTest: true,
  });
  const line = new THREE.LineSegments(edges, mat);
  line.renderOrder = 8;
  line.userData.assetbenchColliderPreview = true;
  return line;
}

/**
 * Finds collider meshes inside a loaded Three.js GLB scene (by UCX_/COL_/-col
 * naming or extras) and returns a wireframe Group overlay for inspection.
 * @param {THREE.Object3D} sceneRoot
 * @param {number} [color=0x3ddc84]
 */
export function buildSceneColliderOverlay(sceneRoot, color = 0x3ddc84) {
  const group = new THREE.Group();
  group.name = 'AssetBench_Collider_Overlay';
  sceneRoot.updateMatrixWorld(true);

  sceneRoot.traverse((node) => {
    if (!node.isMesh || !node.geometry) return;
    if (!isColliderName(node.name) && !node.userData?.assetbenchCollider) return;
    const edges = new THREE.EdgesGeometry(node.geometry, 12);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
    });
    const wire = new THREE.LineSegments(edges, mat);
    wire.applyMatrix4(node.matrixWorld);
    wire.renderOrder = 9;
    group.add(wire);
  });

  return group;
}
