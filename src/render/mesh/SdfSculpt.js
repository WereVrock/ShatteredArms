// ===== src/render/mesh/SdfSculpt.js =====
// Sculpts one continuous skin out of soft masses: tapered capsules and
// ellipsoids blended into each other (and carved out of each other), then
// meshed with surface nets. Used for bodies that must not read as a pile of
// primitives. Build once and cache: it samples a whole grid.
//
// Shapes (model units):
//   cone(a, b, ra, rb, k)  - capsule from a to b, radius ra -> rb
//   ball(c, [rx,ry,rz], k) - ellipsoid
// k is how far the shape melts into its neighbours. cut(shape) carves it out.
//
// FACETED (tier 0 close-up): sculpt(..., { facet: true }) measures every shape
// with a chamfered-box norm instead of a round one, so each mass becomes flat
// planes with bevelled edges (the chiselled look of BlockyHead), and the
// shading, taken from the field gradient, comes out in flat facets.
//
// The geometry carries a `color` attribute: a multiplier over the material
// colour, darkened in creases plus whatever `paint` returns.
import * as THREE from 'three';

// Chamfered-box norm of (a, b, c) >= 0: cube faces, edge bevels, corner cuts.
function facetNorm(a, b, c) {
  return Math.max(a, b, c, (a + b) * 0.7071, (a + c) * 0.7071, (b + c) * 0.7071,
    (a + b + c) * 0.5774);
}

export function cone(a, b, ra, rb = ra, k = 0.025) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
  const m = Math.max(ra, rb);
  // Facet frame: w along the axis, u level (so flat faces look up and sideways).
  const len = Math.sqrt(len2);
  const w = ab.map((v) => v / len);
  let u = [w[2], 0, -w[0]];
  let ul = Math.hypot(u[0], u[2]);
  if (ul < 0.2) { u = [0, -w[2], w[1]]; ul = Math.hypot(u[1], u[2]); }
  u = u.map((v) => v / ul);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  return {
    k,
    min: [0, 1, 2].map((i) => Math.min(a[i], b[i]) - m),
    max: [0, 1, 2].map((i) => Math.max(a[i], b[i]) + m),
    dist(x, y, z) {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      let t = (px * ab[0] + py * ab[1] + pz * ab[2]) / len2;
      t = t < 0 ? 0 : (t > 1 ? 1 : t);
      const dx = px - ab[0] * t, dy = py - ab[1] * t, dz = pz - ab[2] * t;
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
    },
    fdist(x, y, z) {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      let t = (px * ab[0] + py * ab[1] + pz * ab[2]) / len2;
      t = t < 0 ? 0 : (t > 1 ? 1 : t);
      const dx = px - ab[0] * t, dy = py - ab[1] * t, dz = pz - ab[2] * t;
      return facetNorm(Math.abs(dx * u[0] + dy * u[1] + dz * u[2]),
        Math.abs(dx * v[0] + dy * v[1] + dz * v[2]),
        Math.abs(dx * w[0] + dy * w[1] + dz * w[2])) - (ra + (rb - ra) * t);
    }
  };
}

export function ball(c, r, k = 0.025) {
  const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r];
  return {
    k,
    min: [c[0] - rx, c[1] - ry, c[2] - rz],
    max: [c[0] + rx, c[1] + ry, c[2] + rz],
    dist(x, y, z) {
      const px = x - c[0], py = y - c[1], pz = z - c[2];
      const k0 = Math.hypot(px / rx, py / ry, pz / rz);
      const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    },
    fdist(x, y, z) {
      const n = facetNorm(Math.abs(x - c[0]) / rx, Math.abs(y - c[1]) / ry, Math.abs(z - c[2]) / rz);
      return (n - 1) * Math.min(rx, ry, rz);
    }
  };
}

export function cut(shape) {
  return { ...shape, carve: true };
}

function smin(a, b, k) {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// The blended distance field of a shape list. facet: chamfered-box masses
// with crisper joins (see FACETED above).
export function field(shapes, facet = false) {
  const adds = shapes.filter((s) => !s.carve);
  const cuts = shapes.filter((s) => s.carve);
  const FAR = 0.09;
  const near = (s, x, y, z) => x > s.min[0] - FAR && x < s.max[0] + FAR
    && y > s.min[1] - FAR && y < s.max[1] + FAR && z > s.min[2] - FAR && z < s.max[2] + FAR;
  return (x, y, z) => {
    let d = FAR;
    if (facet) {
      for (const s of adds) if (near(s, x, y, z)) d = smin(d, s.fdist(x, y, z), s.k * 0.35);
      for (const s of cuts) if (near(s, x, y, z)) d = -smin(-d, s.fdist(x, y, z), s.k * 0.35);
      return d;
    }
    for (const s of adds) if (near(s, x, y, z)) d = smin(d, s.dist(x, y, z), s.k);
    for (const s of cuts) if (near(s, x, y, z)) d = -smin(-d, s.dist(x, y, z), s.k);
    return d;
  };
}

// Smooth 3D value noise in 0..1, for skin blotches.
export function noise3(x, y, z) {
  const hash = (i, j, k) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const ease = (t) => t * t * (3 - 2 * t);
  const u = ease(x - i), v = ease(y - j), w = ease(z - k);
  const mix = (a, b, t) => a + (b - a) * t;
  const layer = (kk) => mix(
    mix(hash(i, j, kk), hash(i + 1, j, kk), u),
    mix(hash(i, j + 1, kk), hash(i + 1, j + 1, kk), u), v);
  return mix(layer(k), layer(k + 1), w);
}

// The 12 edges of a grid cell, as corner pairs (bit 0 = x, 1 = y, 2 = z).
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7]];

// cell: grid step (smaller = finer). paint(x, y, z, nx, ny, nz) -> [r, g, b].
// opts.facet: the faceted close-up look (see FACETED above).
export function sculpt(shapes, cell, paint = null, opts = {}) {
  const f = field(shapes, !!opts.facet);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const s of shapes) {
    if (s.carve) continue;
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], s.min[i]);
      hi[i] = Math.max(hi[i], s.max[i]);
    }
  }
  for (let i = 0; i < 3; i++) lo[i] -= cell * 2;
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] + cell * 2 - lo[i]) / cell) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);

  const values = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) {
      for (let i = 0; i < n[0]; i++) {
        values[at(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
      }
    }
  }

  // One vertex per cell the surface passes through, at the mean crossing.
  const vert = new Int32Array(values.length).fill(-1);
  const pos = [];
  const corner = new Float32Array(8);
  for (let k = 0; k < n[2] - 1; k++) {
    for (let j = 0; j < n[1] - 1; j++) {
      for (let i = 0; i < n[0] - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          corner[c] = values[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
          if (corner[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [a, b] of EDGES) {
          if ((corner[a] < 0) === (corner[b] < 0)) continue;
          const t = corner[a] / (corner[a] - corner[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          count++;
        }
        vert[at(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + sx / count) * cell, lo[1] + (j + sy / count) * cell,
          lo[2] + (k + sz / count) * cell);
      }
    }
  }

  // One quad per grid edge the surface crosses, joining the 4 cells round it.
  const index = [];
  const stride = [1, n[0], n[0] * n[1]];
  for (let k = 1; k < n[2] - 1; k++) {
    for (let j = 1; j < n[1] - 1; j++) {
      for (let i = 1; i < n[0] - 1; i++) {
        const o = at(i, j, k);
        for (let axis = 0; axis < 3; axis++) {
          const inA = values[o] < 0;
          if (inA === (values[o + stride[axis]] < 0)) continue;
          const u = stride[(axis + 1) % 3];
          const v = stride[(axis + 2) % 3];
          const q = [vert[o], vert[o - u], vert[o - u - v], vert[o - v]];
          if (!inA) q.reverse();
          index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      }
    }
  }

  const normal = new Float32Array(pos.length);
  const color = new Float32Array(pos.length);
  const e = cell * 0.5;
  for (let p = 0; p < pos.length; p += 3) {
    const x = pos[p], y = pos[p + 1], z = pos[p + 2];
    let nx = f(x + e, y, z) - f(x - e, y, z);
    let ny = f(x, y + e, z) - f(x, y - e, z);
    let nz = f(x, y, z + e) - f(x, y, z - e);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    normal.set([nx, ny, nz], p);
    // Crease shading: little room straight out means a fold.
    const reach = 0.035;
    const open = Math.max(0, Math.min(1, f(x + nx * reach, y + ny * reach, z + nz * reach) / reach));
    const shade = 0.45 + 0.55 * open;
    const tint = paint ? paint(x, y, z, nx, ny, nz) : [1, 1, 1];
    color.set([tint[0] * shade, tint[1] * shade, tint[2] * shade], p);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setIndex(index);
  return geometry;
}
