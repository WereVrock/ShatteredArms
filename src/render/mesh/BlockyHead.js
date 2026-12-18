// ===== src/render/mesh/BlockyHead.js =====
// Tier 0 (close-up) heads: a squarish, chamfered, flat-shaded head instead of a
// sphere. Built by lofting octagonal cross-sections (a rectangle with its four
// corners cut off) stacked up the Y axis, so the front, back and sides are real
// flat faces and the corners are bevelled.
//
// FIT
// HelmetFactory assumes a sphere head of r=0.16 at y=1.02: dome hemisphere
// r=0.18 (upper half), rims r~0.188, great helm r=0.185. The human ring table
// keeps every vertex inside r~0.172 above the equator and inside ~0.18 horizontally
// below it, so no helmet is pierced. Beards (HumanLook FACE_R 0.16) stay proud
// of the jaw. The goblin ring table stays inside the elite dome (R + 0.018).
//
// Geometry is non-indexed with computeVertexNormals(), i.e. flat-shaded facets.
import * as THREE from 'three';
import { mergeGeometries, partMatrix } from './MeshMerge.js';

// Octagon, chamfer c, around (0, dz). Index 0 is front-right.
function octagon(hx, hz, c, dz) {
  return [
    [hx - c, hz + dz],
    [hx, hz - c + dz],
    [hx, -(hz - c) + dz],
    [hx - c, -hz + dz],
    [-(hx - c), -hz + dz],
    [-hx, -(hz - c) + dz],
    [-hx, hz - c + dz],
    [-(hx - c), hz + dz]
  ];
}

// Rings: [y, k, dz, ax, az]; k scales the whole octagon, dz shifts it forward,
// ax / az (default 1) stretch the width / depth of that ring alone.
// opts: { hx, hz, c, scale, from, to, caps }. from..to (inclusive) picks an
// open chain of octagon corners (e.g. 2..5 = the back of the head); omit both
// for the closed ring.
// Cuts every corner of a closed polygon at 1/4 and 3/4 of its edges (Chaikin).
// Stays inside the input, so helmet fit is unchanged; the flat faces keep their
// planes, only the corners become round.
const ROUND_PASSES = 2;
const ROUND_F = 2 ** ROUND_PASSES;
function roundCorners(p) {
  for (let pass = 0; pass < ROUND_PASSES; pass++) {
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = out;
  }
  return p;
}

export function loftGeometry(rings, opts) {
  const { hx, hz, c, scale = 1, caps = true } = opts;
  const open = !((opts.from ?? 0) === 0 && (opts.to ?? 7) === 7);
  // from / to still name octagon corners; map them onto the rounded outline
  // (an open chain of corners a..b covers the edges a..b-1).
  const from = open ? opts.from * ROUND_F : 0;
  const to = open ? opts.to * ROUND_F - (ROUND_F - 1) : 0;
  const pts = rings.map(([y, k, dz = 0, ax = 1, az = 1]) => ({
    y,
    dz,
    p: roundCorners(octagon(hx * k * ax * scale, hz * k * az * scale, c * k * Math.min(ax, az) * scale, dz))
  }));
  const N = pts[0].p.length;

  const pos = [];
  const tri = (a, b, cc, hint) => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = cc[0] - a[0], acy = cc[1] - a[1], acz = cc[2] - a[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) [b, cc] = [cc, b];
    pos.push(...a, ...b, ...cc);
  };

  const last = open ? to : N;
  for (let r = 0; r < pts.length - 1; r++) {
    const A = pts[r];
    const B = pts[r + 1];
    for (let i = from; i < last; i++) {
      const j = open ? i + 1 : (i + 1) % N;
      const a0 = [A.p[i][0], A.y, A.p[i][1]];
      const a1 = [A.p[j][0], A.y, A.p[j][1]];
      const b0 = [B.p[i][0], B.y, B.p[i][1]];
      const b1 = [B.p[j][0], B.y, B.p[j][1]];
      const hint = [(a0[0] + a1[0]) / 2, 0, (a0[2] + a1[2]) / 2];
      tri(a0, a1, b1, hint);
      tri(a0, b1, b0, hint);
    }
  }

  if (caps) {
    const capRing = (ring, dirY) => {
      const centre = [0, ring.y, ring.dz];
      for (let i = from; i < last; i++) {
        const j = open ? i + 1 : (i + 1) % N;
        tri(centre, [ring.p[i][0], ring.y, ring.p[i][1]],
          [ring.p[j][0], ring.y, ring.p[j][1]], [0, dirY, 0]);
      }
    };
    const first = pts[0];
    const lastRing = pts[pts.length - 1];
    // Whichever end is higher gets the up-facing cap.
    if (first.y > lastRing.y) { capRing(first, 1); capRing(lastRing, -1); }
    else { capRing(first, -1); capRing(lastRing, 1); }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(smoothNormals(pos), 3));
  return g;
}

// Normals averaged over every triangle that meets at a vertex position, so the
// bevels and ring steps blend instead of showing as hard facets. The silhouette
// stays squarish; only the shading is softened.
function smoothNormals(pos) {
  const sums = new Map();
  const key = (i) => `${Math.round(pos[i] * 1e4)},${Math.round(pos[i + 1] * 1e4)},${Math.round(pos[i + 2] * 1e4)}`;
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2];
    const abx = pos[t + 3] - ax, aby = pos[t + 4] - ay, abz = pos[t + 5] - az;
    const acx = pos[t + 6] - ax, acy = pos[t + 7] - ay, acz = pos[t + 8] - az;
    // Un-normalised cross product: larger triangles weigh more.
    const n = [aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx];
    for (let v = 0; v < 3; v++) {
      const k = key(t + v * 3);
      const s = sums.get(k);
      if (s) { s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; } else sums.set(k, [...n]);
    }
  }
  const out = new Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const s = sums.get(key(i));
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    out[i] = s[0] / len; out[i + 1] = s[1] / len; out[i + 2] = s[2] / len;
  }
  return out;
}

// Facets for primitives (cones, cylinders): drop the index so every triangle
// gets its own normal.
export function flat(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// human
// ---------------------------------------------------------------------------

export const HUMAN_HEAD_Y = 1.02;

// Anatomical proportions: narrower than deep (width ~0.24, depth ~0.28),
// taller than wide, the jaw narrowing to a chin under the face.
const HUMAN = { hx: 0.122, hz: 0.142, c: 0.045 };

// Top to bottom: bevelled crown, brow, cheekbones, jaw, forward chin.
const HUMAN_RINGS = [
  [0.150, 0.46, -0.004],
  [0.115, 0.76, -0.004],
  [0.065, 0.95, -0.004],
  [0.000, 1.00, -0.002],
  [-0.060, 0.97, 0.004, 0.96, 1],
  [-0.110, 0.86, 0.012, 0.82, 0.94],
  [-0.165, 0.60, 0.026, 0.62, 0.8]
];

// Width of the face for things sized on the old sphere head (beards).
export const HUMAN_BLOCKY_FACE_SCALE_X = 0.86;

// Interpolated ring of the human head at height y.
function humanRingAt(y) {
  const R = HUMAN_RINGS.map(([ry, k, dz, ax = 1, az = 1]) => [ry, k, dz, ax, az]);
  const lerpRing = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  if (y >= R[0][0]) return [y, ...R[0].slice(1)];
  for (let i = 0; i < R.length - 1; i++) {
    const a = R[i];
    const b = R[i + 1];
    if (y <= a[0] && y >= b[0]) {
      const t = (a[0] - y) / (a[0] - b[0]);
      return [y, ...lerpRing(a, b, t).slice(1)];
    }
  }
  return [y, ...R[R.length - 1].slice(1)];
}

// Skin: head block, nose and ears. Head-local (origin = head centre).
export function buildHumanHeadGeometry() {
  const entries = [{ geometry: loftGeometry(HUMAN_RINGS, HUMAN) }];
  entries.push({
    geometry: new THREE.BoxGeometry(0.036, 0.06, 0.032),
    matrix: partMatrix(0, -0.026, 0.148, -0.3, 0, 0)
  });
  for (const side of [-1, 1]) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.02, 0.06, 0.042),
      matrix: partMatrix(side * 0.124, -0.012, -0.004)
    });
  }
  return mergeGeometries(entries);
}

// Hair: nape / back-of-head band that follows the head profile, plus the
// brows (left out under a helmet: they would sit inside it). Style 0/1/2 =
// short / medium / long, same reach as the sphere hair.
const HAIR_BOTTOM = [-0.072, -0.105, -0.145];

export function buildHumanHairGeometry(style, brows = true) {
  const bottom = HAIR_BOTTOM[style % HAIR_BOTTOM.length];
  const ys = [0.04, 0.0, -0.04, -0.08].filter((y) => y > bottom);
  ys.push(bottom);
  const rings = ys.map(humanRingAt);
  const entries = [{
    // Corners 1..6: back plus both side faces, so the hair reaches the ears.
    geometry: loftGeometry(rings, { ...HUMAN, scale: 1.05, from: 1, to: 6 })
  }];
  if (brows) {
    for (const side of [-1, 1]) {
      entries.push({
        geometry: new THREE.BoxGeometry(0.046, 0.011, 0.012),
        matrix: partMatrix(side * 0.044, 0.038, 0.139, 0, 0, side * 0.12)
      });
    }
  }
  return mergeGeometries(entries);
}

// Brows alone, for heads whose hair is a separate model (herder hair).
export function buildHumanBrowsGeometry() {
  return mergeGeometries([-1, 1].map((side) => ({
    geometry: new THREE.BoxGeometry(0.046, 0.011, 0.012),
    matrix: partMatrix(side * 0.044, 0.038, 0.139, 0, 0, side * 0.12)
  })));
}

// Two dark eyes (own material, not tinted).
export function buildHumanEyesGeometry() {
  return mergeGeometries([-1, 1].map((side) => ({
    geometry: new THREE.BoxGeometry(0.017, 0.012, 0.012),
    matrix: partMatrix(side * 0.042, 0.014, 0.140)
  })));
}

// ---------------------------------------------------------------------------
// goblin
// ---------------------------------------------------------------------------

// Exaggerated slender: a narrow (0.16 wide), deep (0.22) head, long and
// pointed below, the jaw running forward into a narrow chin.
const GOBLIN = { hx: 0.08, hz: 0.112, c: 0.03 };

const GOBLIN_RINGS = [
  [0.120, 0.42, -0.004],
  [0.095, 0.72, -0.004],
  [0.055, 0.95, -0.004],
  [0.010, 1.00, 0],
  [-0.050, 0.92, 0.008, 0.9, 1],
  [-0.110, 0.70, 0.022, 0.72, 0.9],
  [-0.165, 0.40, 0.038, 0.55, 0.75]
];

// Head block and brow ridge, head-local. `squashY` is the variant's vertical
// squash (0.86-0.97), `widthK` / `depthK` its width and depth; all three
// stretch the rings, so variants differ in SHAPE, not only in size. The brow
// box is scaled with them so it stays inside the flat front face. Helmeted
// heads (elite dome) are called with 1 / 1: the dome is fitted to the stock
// skull and a wider one would poke through the steel.
// Brow ridge ellipsoid (head-local, before the variant's width/depth factors).
export const GOBLIN_BROW = { halfW: 0.047, halfH: 0.013, halfD: 0.022, cy: 0.034, cz: 0.094 };
// Front surface z of that ridge at sideways offset x (for marks lying on it).
export function goblinBrowSurfaceZ(x) {
  const t = Math.min(1, Math.abs(x) / GOBLIN_BROW.halfW);
  return GOBLIN_BROW.cz + GOBLIN_BROW.halfD * Math.sqrt(1 - t * t);
}

export function goblinBlockyHeadEntries(squashY, brow = true, widthK = 1, depthK = 1) {
  const sy = squashY / 0.91;
  // The ring table's own ax / az stretch the octagon; multiplying them in
  // also stretches the chamfer (loftGeometry takes min(ax, az)), so a wide
  // skull keeps its bevelled corners instead of turning into a box.
  const rings = GOBLIN_RINGS.map(([y, k, dz, ax = 1, az = 1]) => [
    y * sy, k, dz, ax * widthK, az * depthK
  ]);
  const entries = [{ geometry: loftGeometry(rings, GOBLIN) }];
  if (brow) {
    // A soft ridge (half an ellipsoid pillow), not a box. Its front tip (z 0.116)
    // stays behind the head band's face (~0.121), so a band lies over the brow.
    const ridge = new THREE.SphereGeometry(1, 12, 6);
    ridge.scale(GOBLIN_BROW.halfW * widthK, GOBLIN_BROW.halfH, GOBLIN_BROW.halfD * depthK);
    entries.push({ geometry: ridge, matrix: partMatrix(0, GOBLIN_BROW.cy * sy, GOBLIN_BROW.cz * depthK) });
  }
  return entries;
}

// Narrow, slanted eyes (outer corners up).
export function goblinEyesGeometry() {
  return mergeGeometries([-1, 1].map((side) => ({
    geometry: new THREE.BoxGeometry(0.026, 0.016, 0.012),
    matrix: partMatrix(side * 0.032, 0.006, 0.112, 0, 0, side * 0.3)
  })));
}

// Head-cloth band following the faceted head (open octagon tube, no caps).
export const GOBLIN_BAND_SCALE = 1.17;   // face stays in front of the brow ridge
export function goblinBlockyBandGeometry(yBottom, yTop) {
  return loftGeometry([[yTop, 0.97, -0.003], [yBottom, 0.97, -0.003]],
    { ...GOBLIN, scale: GOBLIN_BAND_SCALE, caps: false });
}
// Back of the band (knot and tails hang from here).
export const GOBLIN_BAND_BACK_Z = -(GOBLIN.hz * 0.97 * GOBLIN_BAND_SCALE - 0.003);
// Half-width of the head at ear height, for the ear roots.
export const GOBLIN_BLOCKY_EAR_X = 0.075;

// ---------------------------------------------------------------------------
// hobgoblin
// ---------------------------------------------------------------------------
// Head centre = the old sphere centre (r 0.155, Y squash 0.92). The helmet is
// an upper hemisphere of r 0.177 there, but only 10 x 6 segments, so its flat
// faces come in to ~0.16: every corner above the equator stays inside ~0.157
// (corners poked through as spikes at 0.17). Below it: a heavy jaw pushed
// forward for the tusks.

const HOBGOBLIN = { hx: 0.145, hz: 0.145, c: 0.055 };

const HOBGOBLIN_RINGS = [
  [0.130, 0.46, 0],
  [0.100, 0.70, 0],
  [0.050, 0.87, 0],
  [0.000, 0.96, 0],
  [-0.050, 1.00, 0.006],
  [-0.100, 0.90, 0.016, 0.98, 1],
  [-0.138, 0.66, 0.024, 0.95, 1]
];

// Just the head block: the cheekbone boxes and the two-part nose cluttered the
// face, so the face is block + one nose + eyes + tusks.
export function hobgoblinBlockyHeadEntries(y, z) {
  return [
    { geometry: loftGeometry(HOBGOBLIN_RINGS, HOBGOBLIN), matrix: partMatrix(0, y, z) }
  ];
}

// Eyes (dull amber) and two lower tusks (yellowed bone), one vertex-coloured
// geometry in head-local space.
export const HOBGOBLIN_EYE_COLOR = 0xc89a2a;
export const HOBGOBLIN_TUSK_COLOR = 0xd8ccaa;
