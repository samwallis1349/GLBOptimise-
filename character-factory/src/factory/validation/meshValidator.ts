import * as THREE from 'three';
import type { ValidationReport } from '../types';

export function validateCharacterMesh(root: THREE.Object3D): ValidationReport {
  let meshCount = 0;
  let vertexCount = 0;
  let triangleCount = 0;
  let normalsValid = true;
  let uvsPresent = true;
  const issues: string[] = [];

  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && !obj.userData.isSkeletonMarker) {
      const mesh = obj as THREE.Mesh;
      meshCount += 1;
      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      if (pos) {
        vertexCount += pos.count;
        if (geo.index) {
          triangleCount += Math.floor(geo.index.count / 3);
        } else {
          triangleCount += Math.floor(pos.count / 3);
        }
      }
      const norm = geo.getAttribute('normal');
      if (!norm || norm.count === 0) {
        geo.computeVertexNormals();
        normalsValid = Boolean(geo.getAttribute('normal'));
      }
      const uv = geo.getAttribute('uv');
      if (!uv || uv.count === 0) {
        uvsPresent = false;
      }
    }
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());

  const dimensions = {
    width: Number(size.x.toFixed(2)),
    height: Number(size.y.toFixed(2)),
    depth: Number(size.z.toFixed(2)),
  };

  const orientationValid = dimensions.height > dimensions.depth && dimensions.height > 0.5;
  if (!orientationValid) {
    issues.push('Character height axis does not match upright Y-up orientation.');
  }
  if (meshCount === 0 || triangleCount < 100) {
    issues.push('Insufficient geometry detected for humanoid rigging.');
  }
  if (!uvsPresent) {
    issues.push('One or more sub-meshes lacked UV coordinates.');
  }

  const rigSuitable = meshCount > 0 && orientationValid && normalsValid && dimensions.height >= 0.8;

  return {
    passed: rigSuitable && issues.length === 0,
    meshCount,
    vertexCount,
    triangleCount,
    dimensions,
    normalsValid,
    orientationValid,
    uvsPresent,
    rigSuitable,
    issues,
    checkedAt: new Date().toISOString(),
  };
}
