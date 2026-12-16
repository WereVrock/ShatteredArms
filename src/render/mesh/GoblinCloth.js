// ===== src/render/mesh/GoblinCloth.js =====
// Cloth that does not look moulded: shared helpers for goblin garments.
//
// Plain cylinders / lathes read as plastic shells. Real rag cloth has soft
// folds that deepen toward the hem, a ragged hem line, grime, and light and
// dark patches. These helpers give a garment all three with ONE vertex-coloured
// mesh and ONE material, so the draw-call count is unchanged:
//   - gridGeometry: a (u, v) sheet with smooth normals, built from a function
//   - shadeGeometry: bakes a per-vertex brightness (multiplies the material colour)
//   - clothMaterial: vertex-coloured, double-sided, HP-tintable material
// Brightness is 0..1 and only ever darkens, so a team-coloured cloth keeps its
// pure team hue at the brightest spot and stays readable.
import * as THREE from 'three';
import { cachedMaterial } from './MeshCache.js';

// Sheet of (nu+1) x (nv+1) vertices. point(u, v) -> [x, y, z]; shade(u, v) -> 0..1.
// u runs across, v runs top (0) to bottom (1). Normals are smoothed over the
// whole sheet, which is what removes the faceted look.
export function gridGeometry(nu, nv, point, shade) {
  const count = (nu + 1) * (nv + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  let n = 0;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = j / nv;
      const p = point(u, v);
      pos[n * 3] = p[0]; pos[n * 3 + 1] = p[1]; pos[n * 3 + 2] = p[2];
      const s = shade ? shade(u, v) : 1;
      col[n * 3] = s; col[n * 3 + 1] = s; col[n * 3 + 2] = s;
      n++;
    }
  }
  const idx = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + nu + 1;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Constant brightness on every vertex (for boxes / spheres that must merge
// with shaded sheets: a merge keeps colour only if every part has it).
export function flatShade(geo, s = 1) {
  geo.deleteAttribute('uv');
  const count = geo.attributes.position.count;
  const col = new Float32Array(count * 3).fill(s);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// Brightness from position: fn(x, y, z) -> 0..1. Mutates and returns geo.
export function shadeGeometry(geo, fn) {
  geo.deleteAttribute('uv');
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const s = fn(p.getX(i), p.getY(i), p.getZ(i));
    col[i * 3] = s; col[i * 3 + 1] = s; col[i * 3 + 2] = s;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// Soft irregular fold pattern in [-1, 1]; `a` is an angle or a distance.
export function folds(a, seed = 0) {
  return 0.55 * Math.sin(a * 7 + 1.3 + seed)
    + 0.30 * Math.sin(a * 13 + 0.4 + seed * 2)
    + 0.15 * Math.sin(a * 23 + 2.1 - seed);
}

// Ragged hem: 0 at a tooth tip, 1 at the deepest notch. Uneven on purpose.
export function tatter(a, seed = 0) {
  const t = Math.abs(Math.sin(a * 4.5 + seed));
  const u = Math.abs(Math.sin(a * 11.3 + 1.7 + seed));
  return Math.min(1, 0.65 * (1 - t) + 0.35 * (1 - u));
}

// Vertex-coloured cloth. `tintGroup` lets the HP tint darken it like the other
// goblin cloth; shared per (hex, side) so every goblin of a colour reuses it.
export function clothMaterial(hex) {
  return cachedMaterial(`goblin.cloth.vc.${hex}`, () => {
    const m = new THREE.MeshLambertMaterial({
      color: hex, vertexColors: true, side: THREE.DoubleSide
    });
    m.userData.tintGroup = true;
    return m;
  });
}
