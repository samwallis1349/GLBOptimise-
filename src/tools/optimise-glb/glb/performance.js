import { Primitive } from '@gltf-transform/core';
import { getGLPrimitiveCount } from '@gltf-transform/functions';

const TRIANGLE_MODES = new Set([
  Primitive.Mode.TRIANGLES,
  Primitive.Mode.TRIANGLE_STRIP,
  Primitive.Mode.TRIANGLE_FAN,
]);

/**
 * Budget ceilings for real-time Three.js environments on desktop and mobile.
 * Values reflect practical 60 fps WebGL budgets.
 */
export const PERF_BUDGETS = {
  desktop: {
    triangles: 150_000,
    drawCalls: 80,
    memoryMB: 64,
    fileMB: 15,
  },
  mobile: {
    triangles: 50_000,
    drawCalls: 35,
    memoryMB: 24,
    fileMB: 5,
  },
};

/**
 * Computes real performance metrics directly from a glTF-Transform Document
 * (triangles, true scene draw calls, estimated GPU VRAM for textures + geometry,
 * and file size) and evaluates Three.js / desktop / mobile readiness.
 *
 * @param {import('@gltf-transform/core').Document} document
 * @param {number} fileBytes
 */
export function evaluatePerformance(document, fileBytes = 0) {
  const root = document.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];

  let drawCalls = 0;
  let renderedTriangles = 0;

  if (scene) {
    scene.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      for (const prim of mesh.listPrimitives()) {
        drawCalls += 1;
        if (TRIANGLE_MODES.has(prim.getMode())) {
          renderedTriangles += getGLPrimitiveCount(prim);
        }
      }
    });
  } else {
    for (const mesh of root.listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        drawCalls += 1;
        if (TRIANGLE_MODES.has(prim.getMode())) {
          renderedTriangles += getGLPrimitiveCount(prim);
        }
      }
    }
  }

  // Geometry GPU buffers (vertex attributes + index buffers)
  const seenAccessors = new Set();
  let geometryBytes = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      if (idx && !seenAccessors.has(idx)) {
        seenAccessors.add(idx);
        geometryBytes += idx.getByteLength();
      }
      for (const attr of prim.listAttributes()) {
        if (!seenAccessors.has(attr)) {
          seenAccessors.add(attr);
          geometryBytes += attr.getByteLength();
        }
      }
    }
  }

  // Texture GPU VRAM estimate (with 1.33x mipmap chain):
  // - Standard PNG/JPG/WebP decompresses to 4 bytes/px (RGBA8) on GPU.
  // - KTX2 (Basis Universal) stays GPU block-compressed (~0.75-1.0 bytes/px avg across ETC1S/UASTC).
  let textureVramBytes = 0;
  let ktx2Count = 0;
  for (const tex of root.listTextures()) {
    const size = tex.getSize();
    const w = size ? size[0] : 0;
    const h = size ? size[1] : 0;
    const isKtx2 = tex.getMimeType() === 'image/ktx2';
    if (isKtx2) ktx2Count += 1;
    if (w > 0 && h > 0) {
      const bpp = isKtx2 ? 0.85 : 4;
      textureVramBytes += w * h * bpp * 1.333;
    } else {
      const img = tex.getImage();
      if (img) textureVramBytes += img.byteLength * (isKtx2 ? 1.5 : 4);
    }
  }

  const totalMemoryBytes = Math.round(geometryBytes + textureVramBytes);
  const memoryMB = Number((totalMemoryBytes / (1024 * 1024)).toFixed(2));
  const fileMB = Number((fileBytes / (1024 * 1024)).toFixed(2));
  const triangles = Math.round(renderedTriangles);

  const gradeAgainst = (budget) => {
    const checks = [
      triangles <= budget.triangles,
      drawCalls <= budget.drawCalls,
      memoryMB <= budget.memoryMB,
      fileMB <= budget.fileMB,
    ];
    const passed = checks.filter(Boolean).length;
    if (passed === checks.length) return 'PASS';
    if (passed >= 2 && triangles <= budget.triangles * 2 && drawCalls <= budget.drawCalls * 2) return 'WARN';
    return 'OVER';
  };

  const desktop = gradeAgainst(PERF_BUDGETS.desktop);
  const mobile = gradeAgainst(PERF_BUDGETS.mobile);
  const threejs = desktop !== 'OVER' ? 'PASS' : 'WARN';

  return {
    triangles,
    drawCalls,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
    ktx2Count,
    geometryBytes,
    textureVramBytes: Math.round(textureVramBytes),
    memoryBytes: totalMemoryBytes,
    memoryMB,
    fileBytes,
    fileMB,
    readiness: {
      threejs,
      desktop,
      mobile,
    },
  };
}
