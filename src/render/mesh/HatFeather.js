// ===== HatFeather.js =====
// The only mark of a Free Folk lieutenant (UnitTypes `plainOfficer`): a long
// feather stuck in the hat band, leaning out and back. Added to the body at
// head height (BLOB_HEAD_Y 1.02 + herder brim), so it rides the hat on foot
// and mounted. Geometry and materials are shared.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';

const BAND_Y = 1.02 + 0.035 + 0.07;

export function createHatFeather() {
  const quill = cachedGeometry('hatFeather.quill', () => {
    const g = new THREE.CylinderGeometry(0.004, 0.006, 0.3, 4);
    g.translate(0, 0.15, 0);
    return g;
  });
  const vane = cachedGeometry('hatFeather.vane', () => {
    const g = new THREE.SphereGeometry(0.05, 8, 5);
    g.scale(0.55, 2.9, 0.14);
    g.translate(0, 0.16, 0);
    return g;
  });
  const quillMat = cachedMaterial('hatFeather.quillMat', () => new THREE.MeshLambertMaterial({ color: 0xe8e0cc }));
  const vaneMat = cachedMaterial('hatFeather.vaneMat', () =>
    new THREE.MeshLambertMaterial({ color: 0xc23a2e, side: THREE.DoubleSide }));
  const group = new THREE.Group();
  group.name = 'hatFeather';
  group.add(new THREE.Mesh(quill, quillMat), new THREE.Mesh(vane, vaneMat));
  group.position.set(0.16, BAND_Y - 0.02, 0.05);
  group.rotation.set(-0.15, 0, -0.5);
  return group;
}
