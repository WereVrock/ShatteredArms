// ===== src/render/mesh/OfficerSash.js =====
// The lieutenant's ivory sash: a cloth band that wraps the chest from the right
// shoulder to the left hip and back round, creased along its length, knotted at
// the hip with two loose tails. Part of the merged officer kit
// (OfficerInsignia.js); everything is built in the kit's chest frame.
import * as THREE from 'three';

const IVORY = 0xe8e0c8;
const IVORY_SHADE = 0xc9bd9a;
const TRIM = 0x9a8248;

// Cross-section of the band, top edge to bottom: [position across, lift off the
// chest]. Neighbouring stripes share an edge, so no slit shows from above.
const SECTION = [
  [0.00, 0.009], [0.12, 0.017], [0.32, 0.022], [0.50, 0.014],
  [0.68, 0.022], [0.88, 0.017], [1.00, 0.009]
];
// One colour per stripe between them; the shaded one is the crease.
const STRIPE_COLOURS = [TRIM, IVORY, IVORY_SHADE, IVORY, IVORY, TRIM];

// Radius of a [radius, y] lathe profile at height y (clamped at both ends).
export function profileRadius(profile, y) {
  if (y <= profile[0][1]) return profile[0][0];
  for (let i = 1; i < profile.length; i++) {
    const [r1, y1] = profile[i];
    if (y > y1) continue;
    const [r0, y0] = profile[i - 1];
    return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  }
  return profile[profile.length - 1][0];
}

// A strip of quads: point(i / cols, j / rows) -> [x, y, z].
function sheet(cols, rows, point) {
  const pos = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) pos.push(...point(i / cols, j / rows));
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// add(geometry, colour, placement, onChest), f = the officer body fit.
export function addSash(add, f) {
  const low = f.chest[0][1] + 0.05 * f.k;
  const high = f.chest[f.chest.length - 1][1];
  const width = 0.085 * f.k + 0.008;
  // theta 0 = front, +PI/2 = left side (+X). Linear in sin, so the band reads
  // as one straight diagonal from the front and from behind.
  const centreY = (theta) => (low + high) / 2 - (high - low) / 2 * Math.sin(theta);
  const at = (theta, y, lift) => {
    const r = profileRadius(f.chest, y) + lift;
    return [r * Math.sin(theta), y, r * Math.cos(theta)];
  };
  const put = (geo, hex) => add(geo, hex, [0, 0, 0, 0, 0, 0], true);

  STRIPE_COLOURS.forEach((hex, i) => {
    const [from, liftFrom] = SECTION[i];
    const [to, liftTo] = SECTION[i + 1];
    put(sheet(32, 1, (u, v) => {
      const theta = u * Math.PI * 2;
      return at(theta, centreY(theta) + width * (0.5 - (from + (to - from) * v)),
        liftFrom + (liftTo - liftFrom) * v);
    }), hex);
  });

  // Knot on the left hip, toward the front.
  const knotTheta = 1.0;
  const knotY = centreY(knotTheta);
  const knot = new THREE.SphereGeometry(width * 0.46, 8, 6);
  knot.scale(1, 0.85, 0.7);
  const [kx, ky, kz] = at(knotTheta, knotY, 0.026);
  add(knot, IVORY_SHADE, [kx, ky, kz, 0, knotTheta, 0], true);

  // Two tails of unequal length, flaring and swinging apart, trimmed ends.
  for (const [swing, length, hex] of [[-0.22, 0.19, IVORY], [0.16, 0.14, IVORY_SHADE]]) {
    const L = length * f.k;
    const tail = (v0, v1, colour) => put(sheet(4, 3, (u, v) => {
      const t = v0 + (v1 - v0) * v;
      const half = (0.18 + 0.20 * t) * width / f.chest[0][0];
      const theta = knotTheta + swing * t + (u - 0.5) * 2 * half;
      const y = knotY - t * L - (t > 0.99 ? Math.abs(u - 0.5) * -0.05 * f.k : 0);
      const fold = Math.sin(u * Math.PI * 2) * 0.006 * t;
      const r = profileRadius(f.chest, y) + 0.024 + 0.02 * t + fold;
      return [r * Math.sin(theta), y, r * Math.cos(theta)];
    }), colour);
    tail(0, 0.82, hex);
    tail(0.82, 1, TRIM);
  }
}
