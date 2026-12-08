// ===== src/render/mesh/BattleAxeBuilder.js =====
// Orc Brute's giant double-bitted battle axe. Visual only: the sim treats the
// wielder as a swordsman (weaponType 'sword'), so it swings like a sword.
//
// Same frame as the swords: grip at the origin, length along +Z, blade flat in
// the YZ plane (edges toward +Y / -Y). One merged vertex-coloured mesh.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, partMatrix, paint } from './MeshMerge.js';

const HAFT_COLOR = 0x4a3018;
const WRAP_COLOR = 0x2a1a0e;
const IRON_COLOR = 0x55555a;
const BLADE_COLOR = 0x8c8c90;
const EDGE_COLOR = 0xc4c4c8;

const HEAD_Z = 0.66;
const BLADE_THICKNESS = 0.03;
// Keeps the wide head clear of the wielder's skull (same idea as the club).
const LATERAL_OFFSET = 0.05;

export function createBattleAxe() {
  const geo = cachedGeometry('battleAxe.mergedGeo', buildBattleAxe);
  const mat = cachedMaterial('battleAxe.mergedMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0.22, 0.65, 0);
  return mesh;
}

// Flat outline given as [z, y] points, extruded thin along X.
function plate(points, thickness) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function rod(radiusTip, radiusButt, length, sides) {
  const g = new THREE.CylinderGeometry(radiusTip, radiusButt, length, sides);
  g.rotateX(Math.PI / 2);
  return g;
}

function buildBattleAxe() {
  const entries = [
    { geometry: paint(rod(0.032, 0.034, 0.92, 6), HAFT_COLOR), matrix: partMatrix(0, 0, 0.34) },
    // Grip wrap, butt cap, the iron socket under the head and the top spike.
    { geometry: paint(rod(0.039, 0.039, 0.17, 6), WRAP_COLOR), matrix: partMatrix(0, 0, 0.03) },
    { geometry: paint(rod(0.048, 0.048, 0.05, 6), IRON_COLOR), matrix: partMatrix(0, 0, -0.13) },
    { geometry: paint(rod(0.047, 0.047, 0.22, 6), IRON_COLOR), matrix: partMatrix(0, 0, HEAD_Z) },
    { geometry: paint(rod(0.001, 0.034, 0.12, 4), EDGE_COLOR), matrix: partMatrix(0, 0, 0.85) }
  ];
  // Two mirrored crescent blades: narrow at the haft, flaring to a curved edge.
  for (const side of [1, -1]) {
    const at = (z, y) => [HEAD_Z + z, y * side];
    entries.push({
      geometry: paint(plate([
        at(-0.07, 0.03), at(-0.09, 0.12), at(-0.19, 0.25), at(-0.09, 0.29),
        at(0, 0.30), at(0.09, 0.29), at(0.19, 0.25), at(0.09, 0.12), at(0.07, 0.03)
      ], BLADE_THICKNESS), BLADE_COLOR)
    });
    // Honed edge: a thinner bright rim outside the curve.
    entries.push({
      geometry: paint(plate([
        at(-0.19, 0.25), at(-0.09, 0.29), at(0, 0.30), at(0.09, 0.29), at(0.19, 0.25),
        at(0.10, 0.325), at(0, 0.34), at(-0.10, 0.325)
      ], BLADE_THICKNESS * 0.5), EDGE_COLOR)
    });
  }
  const merged = mergeColoredGeometries(entries);
  merged.translate(LATERAL_OFFSET, 0, 0);
  return merged;
}
