/**
 * Static physics diagnostics for GLB / glTF assets.
 *
 * Pure read-only analysis over the output of `analyseAsset()` (no simulation).
 * Detects existing colliders (naming conventions & glTF physics extensions),
 * non-uniform or negative scales, missing colliders, overly dense meshes for
 * collision, and bounds / pivot / unit-scale issues.
 */

export const PHYSICS_EXTENSIONS = [
  'KHR_physics_rigid_bodies',
  'KHR_implicit_shapes',
  'OMI_collider',
  'OMI_physics_shape',
  'OMI_physics_body',
  'MSFT_physics',
];

const COLLIDER_PATTERNS = [
  { regex: /^UCX[_-]/i, convention: 'Unreal (Convex)', shape: 'convex' },
  { regex: /^UBX[_-]/i, convention: 'Unreal (Box)', shape: 'box' },
  { regex: /^USP[_-]/i, convention: 'Unreal (Sphere)', shape: 'sphere' },
  { regex: /^UCP[_-]/i, convention: 'Unreal (Capsule)', shape: 'capsule' },
  { regex: /^COL[_-]/i, convention: 'Generic (COL_)', shape: 'mesh' },
  { regex: /(?:^|[_-])COLLIDER(?:[_-]|$|\d)/i, convention: 'Named Collider', shape: 'mesh' },
  { regex: /(?:^|[_-])COLLISION(?:[_-]|$|\d)/i, convention: 'Named Collision', shape: 'mesh' },
  { regex: /-convcolonly$/i, convention: 'Godot (Convex only)', shape: 'convex' },
  { regex: /-convcol$/i, convention: 'Godot (Convex)', shape: 'convex' },
  { regex: /-colonly$/i, convention: 'Godot (Collider only)', shape: 'mesh' },
  { regex: /-col$/i, convention: 'Godot (Collider)', shape: 'mesh' },
];

const DENSE_WARN_TRIS = 5000;
const DENSE_HIGH_TRIS = 20000;
const NON_UNIFORM_RATIO = 1.02;

/**
 * Checks whether a node or mesh name follows a known game-engine collider convention.
 * @param {string} name
 * @returns {{ convention: string, shape: string, baseName: string } | null}
 */
export function matchColliderName(name) {
  if (!name || typeof name !== 'string') return null;
  const trimmed = name.trim();
  for (const pat of COLLIDER_PATTERNS) {
    if (pat.regex.test(trimmed)) {
      const baseName = trimmed
        .replace(/^(?:UCX|UBX|USP|UCP|COL)[_-]/i, '')
        .replace(/-(?:convcolonly|convcol|colonly|col)$/i, '')
        .replace(/[_-]?\d+$/, '')
        .trim();
      return { convention: pat.convention, shape: pat.shape, baseName };
    }
  }
  return null;
}

/**
 * Convenience boolean check used by Optimiser & Arranger to avoid duplicating colliders.
 * @param {string} name
 */
export function isColliderName(name) {
  return Boolean(matchColliderName(name));
}

/**
 * Runs static physics diagnostics on an `analyseAsset()` result.
 * @param {object} analysis
 */
export function analysePhysics(analysis) {
  if (!analysis) return null;

  const rawJson = analysis.rawJson || {};
  const rawNodes = rawJson.nodes || [];
  const meshes = analysis.meshes || [];
  const scenes = analysis.scenes || [];

  // 1. Detect glTF physics extensions (file-level + node-level).
  const usedExts = new Set([
    ...(analysis.extensions?.raw || []),
    ...(analysis.extensions?.used || []),
    ...(rawJson.extensionsUsed || []),
    ...Object.keys(rawJson.extensions || {}),
  ]);
  const physicsExtensions = PHYSICS_EXTENSIONS.filter((ext) => usedExts.has(ext));

  const nodePhysicsExtMap = new Map();
  rawNodes.forEach((rn, idx) => {
    const extObj = rn?.extensions;
    if (!extObj) return;
    const found = PHYSICS_EXTENSIONS.filter((ext) => extObj[ext] != null);
    if (found.length) nodePhysicsExtMap.set(idx, found);
  });

  // 2. Walk every scene node to detect colliders, scale problems, and visual mesh coverage.
  const colliders = [];
  const visualNodes = [];
  const scaleIssues = [];
  const seenNodes = new Set();

  const walk = (node, parentScale = [1, 1, 1], path = '') => {
    if (!node || seenNodes.has(node.index)) return;
    seenNodes.add(node.index);

    const nodePath = path ? `${path} / ${node.name}` : node.name;
    const localScale = Array.isArray(node.scale) && node.scale.length === 3 ? node.scale : [1, 1, 1];
    const worldScale = [
      parentScale[0] * localScale[0],
      parentScale[1] * localScale[1],
      parentScale[2] * localScale[2],
    ];

    const mesh = node.mesh != null ? meshes[node.mesh] : null;
    const nodeMatch = matchColliderName(node.name);
    const meshMatch = mesh ? matchColliderName(mesh.name) : null;
    const nodeExts = nodePhysicsExtMap.get(node.index) || [];

    const isCollider = Boolean(nodeMatch || meshMatch || nodeExts.length > 0);
    if (isCollider) {
      const match = nodeMatch || meshMatch;
      colliders.push({
        nodeIndex: node.index,
        nodeName: node.name,
        meshIndex: node.mesh,
        meshName: mesh?.name || null,
        triangles: mesh?.triangleCount || 0,
        vertices: mesh?.vertexCount || 0,
        source: nodeExts.length ? `glTF (${nodeExts.join(', ')})` : match.convention,
        shape: nodeExts.length ? 'extension' : match.shape,
        baseName: (match?.baseName || node.name).toLowerCase(),
      });
    } else if (mesh) {
      visualNodes.push({
        nodeIndex: node.index,
        nodeName: node.name,
        meshIndex: node.mesh,
        meshName: mesh.name,
        triangles: mesh.triangleCount,
        vertices: mesh.vertexCount,
        skinned: node.skin != null,
      });
    }

    // Check local & accumulated scale issues on non-joint nodes (or any node with a mesh/collider).
    const checkScale = (scaleVec, scope) => {
      const [sx, sy, sz] = scaleVec;
      const abs = [Math.abs(sx), Math.abs(sy), Math.abs(sz)];
      const minAbs = Math.min(...abs);
      const maxAbs = Math.max(...abs);
      const hasZero = minAbs < 1e-5;
      const hasNeg = sx < 0 || sy < 0 || sz < 0;
      const negDet = sx * sy * sz < 0;
      const ratio = minAbs > 1e-5 ? maxAbs / minAbs : Infinity;
      const nonUniform = !hasZero && ratio > NON_UNIFORM_RATIO;

      if (hasZero || hasNeg || nonUniform) {
        const kinds = [];
        if (hasZero) kinds.push('zero-scale');
        if (hasNeg) kinds.push(negDet ? 'negative-scale (mirrored)' : 'negative-axes');
        if (nonUniform) kinds.push(`non-uniform (${ratio.toFixed(2)}×)`);
        return {
          nodeIndex: node.index,
          nodeName: node.name,
          nodePath,
          meshIndex: node.mesh,
          scope,
          scale: scaleVec.map((v) => Number(v.toFixed(4))),
          severity: hasZero || hasNeg ? 'error' : 'warning',
          hasZero,
          hasNegative: hasNeg,
          nonUniform,
          ratio: Number.isFinite(ratio) ? Number(ratio.toFixed(2)) : null,
          kinds,
        };
      }
      return null;
    };

    // Report local scale issues directly; avoid spamming inherited issues unless a mesh inherits bad parent scale.
    const localProblem = checkScale(localScale, 'local');
    if (localProblem && (!node.joint || node.mesh != null || isCollider)) {
      scaleIssues.push(localProblem);
    } else if (node.mesh != null) {
      const inheritedProblem = checkScale(worldScale, 'inherited');
      if (inheritedProblem) scaleIssues.push(inheritedProblem);
    }

    for (const child of node.children || []) walk(child, worldScale, nodePath);
  };

  for (const sc of scenes) {
    for (const rootNode of sc.nodes || []) walk(rootNode, [1, 1, 1], '');
  }

  // 3. Determine which visual meshes lack a dedicated collider.
  const colliderBaseNames = new Set(colliders.map((c) => c.baseName).filter(Boolean));
  const hasGlobalExtensionCollider = physicsExtensions.length > 0 && colliders.length > 0;
  const missingColliders = [];

  for (const vn of visualNodes) {
    if (hasGlobalExtensionCollider) continue;
    const nodeKey = vn.nodeName.toLowerCase();
    const meshKey = vn.meshName.toLowerCase();
    const matched =
      colliderBaseNames.has(nodeKey) ||
      colliderBaseNames.has(meshKey) ||
      (colliders.length > 0 && visualNodes.length === 1);
    if (!matched) {
      missingColliders.push(vn);
    }
  }

  // 4. Dense visual meshes (risky if used directly as triangle-mesh colliders).
  const denseMeshes = meshes
    .filter((m) => !isColliderName(m.name) && m.triangleCount >= DENSE_WARN_TRIS)
    .map((m) => ({
      meshIndex: m.index,
      name: m.name,
      triangles: m.triangleCount,
      vertices: m.vertexCount,
      severity: m.triangleCount >= DENSE_HIGH_TRIS ? 'error' : 'warning',
      recommended: m.triangleCount >= DENSE_HIGH_TRIS ? 'Box / Capsule / Convex Hull' : 'Convex Hull or primitive',
    }))
    .sort((a, b) => b.triangles - a.triangles);

  // 5. Bounds, centre-of-mass / pivot offset, and unit-scale sanity.
  let boundsInfo = null;
  if (analysis.bounds) {
    const { min, max, size } = analysis.bounds;
    const [w, h, d] = size;
    const center = [
      (min[0] + max[0]) / 2,
      (min[1] + max[1]) / 2,
      (min[2] + max[2]) / 2,
    ];
    const diagonal = Math.hypot(w, h, d);
    const volume = Math.max(0, w * h * d);
    const pivotOffsetXZ = Math.hypot(center[0], center[2]);
    const pivotOffset3D = Math.hypot(center[0], center[1], center[2]);
    const floorGap = min[1]; // 0 means resting cleanly on Y=0

    // Heuristic recommended primitive shape for the overall bounds.
    const dims = [w, h, d].filter((v) => v > 1e-5).sort((a, b) => b - a);
    let recommendedShape = 'convex';
    if (dims.length === 3) {
      const longest = dims[0];
      const mid = dims[1];
      const shortest = dims[2];
      if (longest / shortest < 1.25) recommendedShape = 'box / sphere';
      else if (longest / mid > 1.75 && mid / shortest < 1.45) recommendedShape = 'capsule';
      else recommendedShape = 'convex hull';
    }

    let unitWarning = null;
    if (diagonal > 0 && diagonal < 0.02) {
      unitWarning = `Very small bounds (${(diagonal * 1000).toFixed(1)} mm diagonal) — may be exported in millimetres/centimetres; physics engines often lose precision below 2 cm.`;
    } else if (diagonal > 250) {
      unitWarning = `Very large bounds (${diagonal.toFixed(0)} m diagonal) — check whether the model was exported in centimetres instead of metres.`;
    }

    let pivotWarning = null;
    if (diagonal > 0.05 && pivotOffsetXZ > Math.max(0.5, diagonal * 0.6)) {
      pivotWarning = `Bounds centre is ${pivotOffsetXZ.toFixed(2)} m horizontally from origin (0, 0, 0) — rotating or spawning rigid bodies may swing off-pivot.`;
    }

    let floorWarning = null;
    if (diagonal > 0.05 && (floorGap < -0.05 || floorGap > 0.2)) {
      floorWarning =
        floorGap < 0
          ? `Mesh extends ${Math.abs(floorGap).toFixed(2)} m below Y = 0 (may clip into floor on spawn).`
          : `Lowest point sits ${floorGap.toFixed(2)} m above Y = 0 (may hover or drop on spawn).`;
    }

    boundsInfo = {
      min,
      max,
      size,
      center,
      diagonal,
      volume,
      floorGap,
      pivotOffsetXZ,
      pivotOffset3D,
      recommendedShape,
      unitWarning,
      pivotWarning,
      floorWarning,
    };
  }

  // 6. Build structured physics issues list & readiness score.
  const issues = [];

  if (colliders.length === 0 && visualNodes.length > 0) {
    issues.push({
      code: 'physics-no-colliders',
      severity: 'warning',
      title: 'No dedicated colliders found',
      detail: `None of the ${visualNodes.length} mesh node${visualNodes.length === 1 ? '' : 's'} have UCX_/COL_/-col collider proxies or glTF physics extensions. Game engines will fall back to expensive trimesh or auto-box colliders.`,
      action: { tool: 'optimise-glb', label: 'Generate colliders in GLB Compressor' },
    });
  } else if (missingColliders.length > 0) {
    issues.push({
      code: 'physics-partial-colliders',
      severity: 'info',
      title: `${missingColliders.length} visual mesh${missingColliders.length === 1 ? '' : 'es'} without matching collider`,
      detail: `Found ${colliders.length} collider${colliders.length === 1 ? '' : 's'}, but ${missingColliders.slice(0, 3).map((m) => m.nodeName).join(', ')}${missingColliders.length > 3 ? ` (+${missingColliders.length - 3} more)` : ''} have no matching proxy name.`,
      action: { tool: 'optimise-glb', label: 'Generate colliders' },
    });
  }

  const negScales = scaleIssues.filter((s) => s.hasNegative || s.hasZero);
  const nonUniScales = scaleIssues.filter((s) => !s.hasNegative && !s.hasZero && s.nonUniform);

  if (negScales.length > 0) {
    issues.push({
      code: 'physics-negative-scale',
      severity: 'error',
      title: `Negative or zero scale on ${negScales.length} node${negScales.length === 1 ? '' : 's'}`,
      detail: `Mirrored/zero scales (${negScales.slice(0, 3).map((n) => n.nodeName).join(', ')}) invert triangle winding and break convex/primitive colliders in Unity, Unreal, Godot and Rapier. Freeze transforms before export.`,
    });
  }

  if (nonUniScales.length > 0) {
    issues.push({
      code: 'physics-nonuniform-scale',
      severity: 'warning',
      title: `Non-uniform scale on ${nonUniScales.length} node${nonUniScales.length === 1 ? '' : 's'}`,
      detail: `Nodes like ${nonUniScales.slice(0, 3).map((n) => `${n.nodeName} (${n.ratio}×)`).join(', ')} are stretched unevenly. Sphere and capsule colliders cannot represent non-uniform scale cleanly.`,
    });
  }

  const highDense = denseMeshes.filter((m) => m.severity === 'error');
  const warnDense = denseMeshes.filter((m) => m.severity === 'warning');
  if (highDense.length > 0) {
    issues.push({
      code: 'physics-very-dense',
      severity: 'error',
      title: `${highDense.length} very dense mesh${highDense.length === 1 ? '' : 'es'} (≥ ${DENSE_HIGH_TRIS.toLocaleString()} tris)`,
      detail: `${highDense[0].name} has ${highDense[0].triangles.toLocaleString()} triangles. Using it as a mesh collider will hurt frame rate — generate a simplified Box, Capsule or Convex Hull proxy instead.`,
      action: { tool: 'optimise-glb', label: 'Simplify & add colliders' },
    });
  } else if (warnDense.length > 0) {
    issues.push({
      code: 'physics-dense',
      severity: 'warning',
      title: `${warnDense.length} dense mesh${warnDense.length === 1 ? '' : 'es'} (≥ ${DENSE_WARN_TRIS.toLocaleString()} tris)`,
      detail: `${warnDense[0].name} has ${warnDense[0].triangles.toLocaleString()} triangles — prefer a simplified convex hull or primitive collider for rigid-body simulation.`,
      action: { tool: 'optimise-glb', label: 'Add collider proxy' },
    });
  }

  if (boundsInfo?.unitWarning) {
    issues.push({
      code: 'physics-unit-scale',
      severity: 'warning',
      title: 'Unusual physical scale',
      detail: boundsInfo.unitWarning,
    });
  }
  if (boundsInfo?.pivotWarning) {
    issues.push({
      code: 'physics-pivot-offset',
      severity: 'warning',
      title: 'Off-centre pivot / centre of mass',
      detail: boundsInfo.pivotWarning,
    });
  }
  if (boundsInfo?.floorWarning) {
    issues.push({
      code: 'physics-floor-offset',
      severity: 'info',
      title: 'Origin not resting on floor (Y = 0)',
      detail: boundsInfo.floorWarning,
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const status = errorCount > 0 ? 'fail' : warningCount > 0 ? 'warn' : 'ready';

  return {
    status,
    counts: {
      colliders: colliders.length,
      visualMeshes: visualNodes.length,
      missingColliders: missingColliders.length,
      scaleIssues: scaleIssues.length,
      denseMeshes: denseMeshes.length,
      errors: errorCount,
      warnings: warningCount,
      issues: issues.length,
    },
    physicsExtensions,
    colliders,
    visualNodes,
    missingColliders,
    scaleIssues,
    denseMeshes,
    bounds: boundsInfo,
    issues,
  };
}
