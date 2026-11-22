import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';
import type { ExportFormat, PushFitFitting, SplitPart } from '../types/splitter';

const stlExporter = new STLExporter();
const objExporter = new OBJExporter();

export function serializePart(part: SplitPart, format: ExportFormat): Uint8Array {
  const mat = new THREE.MeshStandardMaterial({ color: 0xcccccc });
  const mesh = new THREE.Mesh(part.geometry, mat);
  mesh.name = part.name;

  if (format === 'stl') {
    const view = stlExporter.parse(mesh, { binary: true });
    mat.dispose();
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }

  const objText = objExporter.parse(mesh);
  mat.dispose();
  return strToU8(objText);
}

export function downloadSinglePart(part: SplitPart, format: ExportFormat): string {
  const bytes = serializePart(part, format);
  const safeBase = part.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'split_part';
  const filename = `${safeBase}.${format}`;
  const copy = new Uint8Array(bytes).buffer;
  const mime = format === 'stl' ? 'model/stl' : 'text/plain';
  triggerBlobDownload(new Blob([copy], { type: mime }), filename);
  return filename;
}

export function buildPartsZipBytes(
  modelName: string,
  parts: SplitPart[],
  fittings: PushFitFitting[],
  format: ExportFormat,
): { zipFilename: string; bytes: Uint8Array } {
  const baseName =
    modelName
      .replace(/\.(stl|obj)$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_') || 'split_assembly';

  const files: Record<string, Uint8Array> = {};
  const manifestParts: Array<{
    file: string;
    name: string;
    triangles: number;
    dimensionsMm: [number, number, number];
  }> = [];

  parts.forEach((part, idx) => {
    const safePart = part.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || `part_${idx + 1}`;
    const filename = `${String(idx + 1).padStart(2, '0')}_${safePart}.${format}`;
    files[filename] = serializePart(part, format);
    manifestParts.push({
      file: filename,
      name: part.name,
      triangles: part.triangleCount,
      dimensionsMm: part.dimensionsMm,
    });
  });

  const manifest = {
    tool: 'Model Splitter',
    sourceModel: modelName,
    exportFormat: format,
    unit: 'millimeters',
    parts: manifestParts,
    fittings: fittings.map((f) => ({
      id: f.id,
      style: f.style,
      pegDiameterMm:
        f.toleranceMode === 'shrink-peg'
          ? Number(Math.max(0.5, f.diameterMm - f.shrinkageMm * 2).toFixed(3))
          : f.toleranceMode === 'split-both'
            ? Number(Math.max(0.5, f.diameterMm - f.shrinkageMm).toFixed(3))
            : f.diameterMm,
      socketDiameterMm:
        f.toleranceMode === 'expand-socket'
          ? Number((f.diameterMm + f.shrinkageMm * 2).toFixed(3))
          : f.toleranceMode === 'split-both'
            ? Number((f.diameterMm + f.shrinkageMm).toFixed(3))
            : f.diameterMm,
      radialShrinkageAllowanceMm: f.shrinkageMm,
      depthMm: f.depthMm,
      toleranceMode: f.toleranceMode,
      maleOnPosSide: f.maleOnPosSide,
    })),
  };

  files['assembly_manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));

  const zipped = zipSync(files);
  const zipFilename = `${baseName}_split_${format}.zip`;
  return { zipFilename, bytes: new Uint8Array(zipped) };
}

export function downloadPartsZip(
  modelName: string,
  parts: SplitPart[],
  fittings: PushFitFitting[],
  format: ExportFormat,
): string {
  const { zipFilename, bytes } = buildPartsZipBytes(modelName, parts, fittings, format);
  const copy = new Uint8Array(bytes).buffer;
  triggerBlobDownload(new Blob([copy], { type: 'application/zip' }), zipFilename);
  return zipFilename;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
