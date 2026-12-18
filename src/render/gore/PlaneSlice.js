// Cuts a mesh's geometry along a horizontal plane (gore torso cut).
//
// sliceAtY(geometry, matrix, y) takes the triangles of `geometry`, moves them by
// `matrix` (mesh space -> the space where `y` is measured) and returns
//   { below, above, ring }
// with two new geometries in that same target space (null when a side is empty)
// and `ring`, the x/z extent of the cut line ({ minX, maxX, minZ, maxZ, count }).
// Every vertex attribute (colour, uv, ...) is interpolated across the cut. The
// cut itself is left open: the caller caps it (GoreParts.makeCap).
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();

// Per-vertex values of every attribute of one triangle corner, in target space.
function readVertex(attrs, i, matrix, normalMatrix) {
  const out = [];
  for (const { name, attr } of attrs) {
    const size = attr.itemSize;
    const v = new Array(size);
    for (let k = 0; k < size; k++) v[k] = attr.getComponent(i, k);
    if (name === 'position') {
      _v.set(v[0], v[1], v[2]).applyMatrix4(matrix);
      v[0] = _v.x; v[1] = _v.y; v[2] = _v.z;
    } else if (name === 'normal') {
      _n.set(v[0], v[1], v[2]).applyMatrix3(normalMatrix).normalize();
      v[0] = _n.x; v[1] = _n.y; v[2] = _n.z;
    }
    out.push(v);
  }
  return out;
}

function lerpVertex(a, b, t) {
  return a.map((va, i) => va.map((x, k) => x + (b[i][k] - x) * t));
}

// Sutherland-Hodgman against the plane; keepAbove picks the side.
function clipPolygon(poly, y, keepAbove) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a[0][1] - y, db = b[0][1] - y;
    const aIn = keepAbove ? da >= 0 : da < 0;
    const bIn = keepAbove ? db >= 0 : db < 0;
    if (aIn) out.push(a);
    if (aIn !== bIn) out.push(lerpVertex(a, b, da / (da - db)));
  }
  return out;
}

function build(attrs, triangles) {
  if (triangles.length === 0) return null;
  const g = new THREE.BufferGeometry();
  attrs.forEach(({ name, attr }, ai) => {
    const size = attr.itemSize;
    const data = new Float32Array(triangles.length * 3 * size);
    let o = 0;
    for (const tri of triangles) {
      for (const vert of tri) for (let k = 0; k < size; k++) data[o++] = vert[ai][k];
    }
    g.setAttribute(name, new THREE.BufferAttribute(data, size));
  });
  return g;
}

export function sliceAtY(geometry, matrix, y) {
  const src = geometry.index ? geometry.toNonIndexed() : geometry;
  const attrs = Object.entries(src.attributes)
    .map(([name, attr]) => ({ name, attr }));
  const pos = src.attributes.position;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const below = [], above = [];
  const ring = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, count: 0 };
  const addRing = (v) => {
    const p = v[0];
    ring.minX = Math.min(ring.minX, p[0]); ring.maxX = Math.max(ring.maxX, p[0]);
    ring.minZ = Math.min(ring.minZ, p[2]); ring.maxZ = Math.max(ring.maxZ, p[2]);
    ring.count++;
  };

  for (let i = 0; i + 2 < pos.count; i += 3) {
    const tri = [
      readVertex(attrs, i, matrix, normalMatrix),
      readVertex(attrs, i + 1, matrix, normalMatrix),
      readVertex(attrs, i + 2, matrix, normalMatrix)
    ];
    const ys = tri.map((v) => v[0][1]);
    if (ys[0] >= y && ys[1] >= y && ys[2] >= y) { above.push(tri); continue; }
    if (ys[0] < y && ys[1] < y && ys[2] < y) { below.push(tri); continue; }
    for (const keepAbove of [true, false]) {
      const poly = clipPolygon(tri, y, keepAbove);
      for (let k = 1; k + 1 < poly.length; k++) {
        (keepAbove ? above : below).push([poly[0], poly[k], poly[k + 1]]);
      }
      if (keepAbove) for (const v of poly) if (Math.abs(v[0][1] - y) < 1e-6) addRing(v);
    }
  }
  if (src !== geometry) src.dispose();
  return { below: build(attrs, below), above: build(attrs, above), ring };
}
