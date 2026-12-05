// ===== src/render/mesh/GoblinEliteParts.js =====
// Small shared geometry helper for the elite kit (helm and gear).
import * as THREE from 'three';
import { poseMatrix } from './MeshMerge.js';

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

// A cone whose base centre is `base`, pointing along `dir`. Returns a
// mergeGeometries entry. flatX < 1 squashes it into a blade (x is the
// cone's local width axis).
export function spikeEntry(base, dir, len, radius, sides, flatX = 1) {
  const d = dir.clone().normalize();
  const center = base.clone().addScaledVector(d, len / 2);
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, d);
  const scale = flatX === 1 ? ONE : new THREE.Vector3(flatX, 1, 1);
  return {
    geometry: new THREE.ConeGeometry(radius, len, sides),
    matrix: poseMatrix(center, quat, scale)
  };
}