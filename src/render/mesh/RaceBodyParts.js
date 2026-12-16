// ===== src/render/mesh/RaceBodyParts.js =====
// Small geometry helpers shared by the race body builders: RaceBodies.js (the
// elf/dwarf reshaping of the human body) and OrcBodyBuilder.js (orc and orc
// brute). Not a body builder itself, and it owns no look data.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { partMatrix } from './MeshMerge.js';

// Head centre of the stock human body. A body's face features are authored
// relative to it and sit at +HEAD_Y once merged (featureMesh), unless the body
// authors them in absolute body space (the orc brute does).
export const HEAD_Y = 1.02;

export function ellipsoid(rx, ry, rz, w = 8, h = 6) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  return g;
}

export function cone(r, h, seg = 5) {
  return new THREE.ConeGeometry(r, h, seg);
}

export function part(geometry, x, y, z, rx = 0, ry = 0, rz = 0) {
  return { geometry, matrix: partMatrix(x, y, z, rx, ry, rz) };
}

// A tapered limb from point a to point b.
export function limb(a, b, ra, rb, seg = 7) {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(rb, ra, dir.length(), seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = from.add(to).multiplyScalar(0.5);
  return { geometry, matrix: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)) };
}

// A pointed ear. side = +1 right, -1 left. Under a helmet or hood it sits
// below the rim and lies flatter, so it never cuts through the metal.
export function earEntry(side, len, radius, helmeted, y = 0.025) {
  const reach = 0.135 + len * 0.45;
  const tilt = 0.5;
  const base = helmeted ? -0.065 : y;
  return part(cone(radius, len),
    side * reach, base + len * 0.2, -0.015, -0.25, 0, -side * (Math.PI / 2 - tilt));
}

// A feature mesh built relative to the head centre (see HEAD_Y above).
export function featureMesh(geometry, material, offsetY = HEAD_Y) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = offsetY;
  mesh.userData.noShadow = true;
  mesh.userData.goreHead = true;   // only used where the head is separate
  return mesh;
}

export function legGeometry(radius, height) {
  return cachedGeometry(`race.leg.${radius}.${height}`, () =>
    new THREE.CylinderGeometry(radius, radius, height, 6));
}
