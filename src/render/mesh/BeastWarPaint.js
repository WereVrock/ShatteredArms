// ===== src/render/mesh/BeastWarPaint.js =====
// Surface-following parts for the goblin beasts' team gear: war paint
// (stripes, emblems) and small curved armour plates. Used by HoundWarKit and
// ChargobWarKit.
//
// A "surface" describes a beast body for BUILD-time ray casts:
//   { axisY(z), inside(x, y, z), rMax }
// Points on it are addressed by (z, theta): theta 0 is the spine, +PI/2 the
// right flank (+X), -PI/2 the left flank, PI the belly.
//
// Every function returns / pushes merge entries for mergeColoredGeometries.
import * as THREE from 'three';
import { paint, partMatrix } from './MeshMerge.js';

export const BONE_PAINT = 0xe0d8b8;
export const SOOT_PAINT = 0x14100c;
export const IRON = 0x55555e;
export const RUST = 0x6e4a32;
export const LEATHER = 0x52351e;
export const BONE_PLATE = 0xb4a884;
export const METALS = [IRON, RUST, 0x3a3a40, BONE_PLATE, LEATHER];

// Goblin dye mixed from the team colour: brighter and more saturated than the
// uniform colour so it reads on dark hides. `shift` in [-1, 1] is the
// individual batch.
export function dyeColor(teamColor, shift = 0) {
  return new THREE.Color(teamColor).offsetHSL(shift * 0.012, 0.22, 0.09 + shift * 0.04);
}

// Distance from the body axis to the outermost surface along theta.
function castRadius(surf, z, theta) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const cy = surf.axisY(z);
  const STEPS = 20;
  const step = surf.rMax / STEPS;
  let t = surf.rMax;
  while (t > 0 && !surf.inside(s * t, cy + c * t, z)) t -= step;
  if (t <= 0) return 0;
  let lo = t, hi = t + step;
  for (let i = 0; i < 8; i++) {
    const m = (lo + hi) / 2;
    if (surf.inside(s * m, cy + c * m, z)) lo = m;
    else hi = m;
  }
  return lo;
}

// Ray casts are sampled on a lazy (z, theta) grid kept on the surface and
// interpolated: a kit asks for thousands of points, mostly close together.
const GRID_Z = 0.016;
const GRID_T = 0.07;

function radiusAt(surf, z, theta) {
  const grid = surf.grid || (surf.grid = new Map());
  const fz = z / GRID_Z, ft = theta / GRID_T;
  const iz = Math.floor(fz), it = Math.floor(ft);
  const u = fz - iz, v = ft - it;
  const node = (i, j) => {
    const key = (i + 512) * 1024 + (j + 512);
    let r = grid.get(key);
    if (r === undefined) {
      r = castRadius(surf, i * GRID_Z, j * GRID_T);
      grid.set(key, r);
    }
    return r;
  };
  return (node(iz, it) * (1 - u) + node(iz + 1, it) * u) * (1 - v)
    + (node(iz, it + 1) * (1 - u) + node(iz + 1, it + 1) * u) * v;
}

export function surfaceAt(surf, z, theta, off) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const r = radiusAt(surf, z, theta) + off;
  return { p: [s * r, surf.axisY(z) + c * r, z], n: [s, c, 0] };
}

// Non-indexed flat-coloured triangle soup with winding fixed to face `n`.
function soup() {
  const pos = [];
  const nor = [];
  return {
    tri(a, b, c) {
      const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2];
      const vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2];
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const nx = a.n[0] + b.n[0] + c.n[0];
      const ny = a.n[1] + b.n[1] + c.n[1];
      const nz = a.n[2] + b.n[2] + c.n[2];
      const order = fx * nx + fy * ny + fz * nz >= 0 ? [a, b, c] : [a, c, b];
      for (const v of order) {
        pos.push(v.p[0], v.p[1], v.p[2]);
        nor.push(v.n[0], v.n[1], v.n[2]);
      }
    },
    entry(color) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      return { geometry: paint(g, color) };
    }
  };
}

// Brush stroke running from theta t0 to t1. Its centre line sits at
// z + slant * (progress - 0.5); width tapers toward both ends by `taper`.
export function stripe(list, surf, o) {
  const { z, width, t0, t1, slant = 0, taper = 0.6, off, color } = o;
  // surf.coarse (< 1, far LOD tiers) cuts the segment count.
  const seg = surf.coarse ? Math.max(3, Math.round((o.seg ?? 18) * surf.coarse)) : o.seg ?? 18;
  const s = soup();
  let prev = null;
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const th = t0 + (t1 - t0) * u;
    const w = width * (1 - taper * Math.pow(Math.abs(u * 2 - 1), 2));
    const zc = z + slant * (u - 0.5);
    const cur = [
      surfaceAt(surf, zc - w / 2, th, off),
      surfaceAt(surf, zc, th, off + 0.001),
      surfaceAt(surf, zc + w / 2, th, off)
    ];
    if (prev) {
      for (let k = 0; k < 2; k++) {
        s.tri(prev[k], cur[k], cur[k + 1]);
        s.tri(prev[k], cur[k + 1], prev[k + 1]);
      }
    }
    prev = cur;
  }
  list.push(s.entry(color));
}

// Curved armour plate over z0..z1 x t0..t1, `off` above the body, with side
// walls down to the hide. `round` pulls the corners in.
export function plate(list, surf, o) {
  const { z0, z1, t0, t1, off, color, rim, round = 0.3 } = o;
  const cut = (n) => (surf.coarse ? Math.max(1, Math.round(n * surf.coarse)) : n);
  const nz = cut(o.nz ?? 6), nt = Math.max(2, cut(o.nt ?? 8));
  const face = soup();
  const wall = soup();
  const tm = (t0 + t1) / 2, th = (t1 - t0) / 2;
  const at = (i, j, lift) => {
    const u = i / nz, v = j / nt;
    const k = 1 - round * Math.pow(Math.abs(u * 2 - 1), 3);
    return surfaceAt(surf, z0 + (z1 - z0) * u, tm + (v * 2 - 1) * th * k, lift);
  };
  // The middle bulges a little so the plate reads as hammered, not wrapped.
  const bulge = (i, j) => off * (1 + 0.45 * Math.sin((i / nz) * Math.PI) * Math.sin((j / nt) * Math.PI));
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nt; j++) {
      const a = at(i, j, bulge(i, j)), b = at(i + 1, j, bulge(i + 1, j));
      const c = at(i + 1, j + 1, bulge(i + 1, j + 1)), d = at(i, j + 1, bulge(i, j + 1));
      face.tri(a, b, c);
      face.tri(a, c, d);
    }
  }
  const edge = (pts, outN) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const [i0, j0] = pts[k], [i1, j1] = pts[k + 1];
      const a = at(i0, j0, off), b = at(i1, j1, off);
      const c = at(i1, j1, -0.004), d = at(i0, j0, -0.004);
      for (const v of [a, b, c, d]) v.n = outN(v);
      wall.tri(a, b, c);
      wall.tri(a, c, d);
    }
  };
  const along = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k));
  const tangent = (sign) => (v) => {
    const a = Math.atan2(v.n[0], v.n[1]);
    return [Math.cos(a) * sign, -Math.sin(a) * sign, 0];
  };
  edge(along(nt, (j) => [0, j]), () => [0, 0, -1]);
  edge(along(nt, (j) => [nz, j]), () => [0, 0, 1]);
  edge(along(nz, (i) => [i, 0]), tangent(-1));
  edge(along(nz, (i) => [i, nt]), tangent(1));
  list.push(face.entry(color));
  list.push(wall.entry(rim === undefined ? color : rim));
}

// Rivet / stud sitting on the surface.
export function stud(list, surf, z, theta, off, r, color, pointed) {
  const { p, n } = surfaceAt(surf, z, theta, off);
  const geometry = pointed
    ? new THREE.ConeGeometry(r, r * 3.4, 4)
    : new THREE.SphereGeometry(r, 5, 4);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], n[1], n[2]));
  const lift = pointed ? r * 1.4 : 0;
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(p[0] + n[0] * lift, p[1] + n[1] * lift, p[2]),
    q, new THREE.Vector3(1, 1, 1));
  list.push({ geometry: paint(geometry, color), matrix });
}

export function box(list, w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0) {
  list.push({ geometry: paint(new THREE.BoxGeometry(w, h, d), color), matrix: partMatrix(x, y, z, rx, ry, rz) });
}

// --- emblems: 2D shapes in a [-1, 1] square (a = forward, b = up) ----------

const circle = (cx, cy, rx, ry = rx, n = 10) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
});

// Tapered bar from (x0,y0) to (x1,y1).
const bar = (x0, y0, x1, y1, w0, w1 = w0) => {
  const dx = x1 - x0, dy = y1 - y0;
  const l = Math.hypot(dx, dy) || 1;
  const px = -dy / l / 2, py = dx / l / 2;
  return [
    [x0 + px * w0, y0 + py * w0], [x1 + px * w1, y1 + py * w1],
    [x1 - px * w1, y1 - py * w1], [x0 - px * w0, y0 - py * w0]
  ];
};

const arc = (r0, r1, a0, a1, n = 9) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const u = a0 + ((a1 - a0) * i) / n, v = a0 + ((a1 - a0) * (i + 1)) / n;
    const w0 = r1 - r0;
    out.push([
      [Math.cos(u) * r0, Math.sin(u) * r0], [Math.cos(u) * (r0 + w0), Math.sin(u) * (r0 + w0)],
      [Math.cos(v) * (r0 + w0), Math.sin(v) * (r0 + w0)], [Math.cos(v) * r0, Math.sin(v) * r0]
    ]);
  }
  return out;
};

// Each emblem: { main: [convex polygons], cut: [polygons painted in soot] }.
export const EMBLEMS = [
  { // goblin hand print
    main: [circle(0, -0.28, 0.44, 0.48),
      bar(-0.32, 0.0, -0.72, 0.66, 0.24, 0.16), bar(-0.10, 0.12, -0.22, 0.98, 0.24, 0.16),
      bar(0.14, 0.12, 0.28, 0.95, 0.24, 0.16), bar(0.34, -0.06, 0.74, 0.54, 0.24, 0.16),
      bar(0.30, -0.45, 0.88, -0.12, 0.26, 0.16)],
    cut: []
  },
  { // skull
    main: [circle(0, 0.20, 0.72, 0.64, 12), [[-0.40, -0.25], [0.40, -0.25], [0.30, -0.80], [-0.30, -0.80]]],
    cut: [circle(-0.29, 0.14, 0.20, 0.22, 7), circle(0.29, 0.14, 0.20, 0.22, 7),
      [[0, -0.08], [-0.11, -0.28], [0.11, -0.28]],
      bar(-0.13, -0.52, -0.13, -0.80, 0.07), bar(0.13, -0.52, 0.13, -0.80, 0.07)]
  },
  { // three claw slashes
    main: [-0.5, 0, 0.5].flatMap((x) => [
      bar(x - 0.28, -0.9, x, 0, 0.02, 0.30), bar(x, 0, x + 0.28, 0.9, 0.30, 0.02)]),
    cut: []
  },
  { // watching eye
    main: [[[-0.98, 0], [-0.45, 0.52], [0.45, 0.52], [0.98, 0], [0.45, -0.52], [-0.45, -0.52]]],
    cut: [circle(0, 0, 0.36, 0.40), bar(0, 0.34, 0, -0.34, 0.001)],
    pupil: [bar(0, -0.36, 0, 0.36, 0.14)]
  },
  { // fanged jaws
    main: [bar(-0.9, 0.55, 0.9, 0.55, 0.28), bar(-0.9, -0.55, 0.9, -0.55, 0.28),
      [[-0.78, 0.45], [-0.38, 0.45], [-0.58, -0.30]], [[0.38, 0.45], [0.78, 0.45], [0.58, -0.30]],
      [[-0.28, -0.45], [0.28, -0.45], [0, 0.20]]],
    cut: []
  },
  { // lightning
    main: [[[0.05, 0.98], [0.55, 0.98], [0.05, 0.02], [-0.42, 0.02]],
      [[-0.42, 0.02], [0.05, 0.02], [0.42, 0.14], [-0.02, 0.14]],
      [[0.0, 0.14], [0.45, 0.14], [-0.45, -0.98], [-0.05, 0.0]]],
    cut: []
  },
  { // crude cross with dots
    main: [bar(-0.75, -0.75, 0.75, 0.75, 0.30, 0.22), bar(-0.75, 0.75, 0.75, -0.75, 0.30, 0.22),
      circle(0, 0.78, 0.15), circle(0, -0.78, 0.15), circle(-0.78, 0, 0.15), circle(0.78, 0, 0.15)],
    cut: []
  },
  { // ring and dot
    main: [...arc(0.60, 0.92, 0, Math.PI * 2, 14), circle(0, 0, 0.28)],
    cut: []
  },
  { // crescent
    main: arc(0.45, 0.92, Math.PI * 0.35, Math.PI * 1.65, 11),
    cut: [],
    extra: [circle(0.45, 0, 0.18)]
  },
  { // double chevron
    main: [0.45, -0.25].flatMap((y) => [
      bar(-0.85, y - 0.45, 0.04, y + 0.30, 0.28), bar(-0.04, y + 0.30, 0.85, y - 0.45, 0.28)]),
    cut: []
  }
];

// Picks the pieces one outfit wears: one paint piece, one other piece and
// sometimes a third. `pool` is [name, weight, isPaint]; names listed together
// in `clash` never share a beast. Every piece stays reachable.
export function pickPieces(r, pool, clash, thirdChance) {
  const worn = new Set();
  const draw = (candidates) => {
    const open = candidates.filter(([name]) => !worn.has(name)
      && !clash.some((group) => group.includes(name) && group.some((o) => worn.has(o))));
    let x = r() * open.reduce((sum, p) => sum + p[1], 0);
    const hit = open.find((p) => (x -= p[1]) < 0) || open[open.length - 1];
    worn.add(hit[0]);
  };
  draw(pool.filter((p) => p[2]));
  draw(pool);
  if (r() < thirdChance) draw(pool);
  return worn;
}

// Draws one convex polygon onto the surface, subdivided so it hugs the hide.
function drape(s, surf, o, poly, lift) {
  const { z, theta, size, radius, side, off, step } = o;
  const map = (a, b) => surfaceAt(
    surf, z + side * a * size, side * (theta - (b * size) / radius), off + lift);
  let cx = 0, cy = 0;
  for (const [x, y] of poly) { cx += x; cy += y; }
  cx /= poly.length; cy /= poly.length;
  for (let i = 0; i < poly.length; i++) {
    const A = [cx, cy], B = poly[i], C = poly[(i + 1) % poly.length];
    const len = Math.max(
      Math.hypot(B[0] - A[0], B[1] - A[1]),
      Math.hypot(C[0] - A[0], C[1] - A[1]),
      Math.hypot(C[0] - B[0], C[1] - B[1])) * size;
    const n = Math.max(1, Math.min(5, Math.ceil(len / step)));
    const pt = (i1, i2) => {
      const u = i1 / n, v = i2 / n;
      return map(A[0] + (B[0] - A[0]) * u + (C[0] - A[0]) * v,
        A[1] + (B[1] - A[1]) * u + (C[1] - A[1]) * v);
    };
    for (let p = 0; p < n; p++) {
      for (let q = 0; q < n - p; q++) {
        s.tri(pt(p, q), pt(p + 1, q), pt(p, q + 1));
        if (q < n - p - 1) s.tri(pt(p + 1, q), pt(p + 1, q + 1), pt(p, q + 1));
      }
    }
  }
}

// Paints emblem `index` centred on (z, theta) of one flank (side +1 / -1).
// `radius` converts arc length to theta. `backing` adds a daubed disc behind.
export function emblem(list, surf, index, o) {
  const E = EMBLEMS[index % EMBLEMS.length];
  const layer = (polys, color, lift, scale = 1) => {
    if (!polys || !polys.length) return;
    const s = soup();
    for (const poly of polys) {
      drape(s, surf, o, scale === 1 ? poly : poly.map(([x, y]) => [x * scale, y * scale]), lift);
    }
    list.push(s.entry(color));
  };
  if (o.backing !== undefined) layer([circle(0, 0, 1.28, 1.22, 12)], o.backing, 0);
  layer(E.main, o.color, 0.003);
  layer(E.extra, o.color, 0.003);
  layer(E.cut, o.backing === undefined ? SOOT_PAINT : o.backing, 0.005);
  layer(E.pupil, o.color, 0.007);
}
