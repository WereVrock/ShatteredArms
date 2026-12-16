// ===== src/render/mesh/ChargobBeastBuilder.js =====
// Chargob beast: a huge, savage, armoured boar-rhino forced to fight by its
// goblin handlers (see UnitTypes.goblinChargobBeast, ChargobPack).
//
// Used as a riderless mount: the composer's 'riderlessBeast' path skips the
// body and weapon, and `mountType: 'chargob'` routes to this builder.
//
// SHAPE
// The torso, neck and head are ONE smooth lofted surface: elliptical
// cross-sections (RINGS) from rump to nose, smoothed with a Catmull-Rom
// spline and wrapped into a mesh with shared vertices (smooth normals).
// Horns and tusks are tapered curved tubes. Legs are lathe profiles whose top
// flares into a thigh buried in the body; a static muscle blob painted with
// the coat function bridges leg and flank, so legs read as part of the body.
//
// INDIVIDUALITY
// CHARGOB_VARIANTS looks, picked from the soldier seed (the same look at every
// LOD tier). Each look rolls: palette, coat pattern, war paint, face blaze,
// scars, body proportions (bulk / hump / head), nose horn style, brow horn
// style, tusk style, ears, back crest, nose ring,
// leg thickness, sock and hoof colour, tail length and end, eye colour.
// On top of that a free per-instance size and per-axis jitter (group scale)
// and a per-instance tail swish phase / speed. All colour is vertex colour.
// Team gear (collar, armour, war paint, emblems) is a separate mesh with its
// own seeded roll, see ChargobWarKit; tier 4 only gets two team bands.
//
// TAIL
// The tail hangs from a pivot at its root (userData.tailPivot). It animates
// itself through a shared Mesh.onBeforeRender hook (no per-beast closure):
// tier 1 has two segments (the tip lags the base = whip), tier 2 one segment.
// Tuning lives in pivot.userData.tailAnim = { phase, freq, amp, tip }; a view
// can scale `amp` / `freq` (e.g. faster while charging).
//
// PERFORMANCE
// Geometry is cached per (tier, variant), built lazily. Body + horns + tusks +
// ears + spikes + eyes merge into ONE mesh. Per beast: body, 4 leg
// pivots, tail (1-2), team kit. Only the body casts a shadow.
//   tier 1: 8 draw calls, tier 2: 7, tier 3: 6, tier 4: 2.
//
// LOD
//   createCloseupChargobBeast      tier 0 (mid ring count, flat facets: Facet.js)
//   createChargobBeast             tier 1 detailed
//   createMediumChargobBeast       tier 2
//   createSimpleChargobBeast       tier 3 (tail baked into the body)
//   createUltraSimpleChargobBeast  tier 4 (no pivots, legs baked in)
//
// INTERFACE CONTRACT (same as HorseBuilder / BeastMountBuilder / HoundBuilder)
//   group.userData.horseLegs = { fl, fr, bl, br }  (tiers 1-3)
//   group.userData.riderMountHeight
//
// Geometries and materials are cached (MeshCache.js): never dispose them.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import {
  mergeGeometries,
  mergeColoredGeometries,
  paint,
  partMatrix
} from './MeshMerge.js';
import { buildChargobKitGeometry, chargobKitIndex } from './ChargobWarKit.js';

// Overall world scale; the single knob for the beast's size.
export const CHARGOB_SCALE = 1.1;
// Number of distinct looks. Each costs one cached geometry per tier in use.
export const CHARGOB_VARIANTS = 32;
// Per-instance size spread: scale * (1 - x .. 1 + x).
const SIZE_SPREAD = 0.08;
// Per-instance, per-axis spread on top of that.
const AXIS_SPREAD = 0.04;

// Seat of a rider (orc chargob rider); unused by the riderless beasts.
const RIDER_MOUNT_HEIGHT = 0.6;

const LEG_TOP_Y = 0.36;
const LEG_LENGTH = 0.36;
// The hip pivot sits inside the body, so the swinging leg top never leaves it.
const LEG_PIVOT_Y = 0.46;
const LEG_X = 0.16;
const LEG_Z_FRONT = 0.29;
const LEG_Z_BACK = -0.30;

// Static muscle blobs at the leg tops: [x, z, rx, ry, rz].
const THIGHS = [
  [-0.16, LEG_Z_FRONT, 0.13, 0.17, 0.19],
  [0.16, LEG_Z_FRONT, 0.13, 0.17, 0.19],
  [-0.16, LEG_Z_BACK, 0.135, 0.18, 0.22],
  [0.16, LEG_Z_BACK, 0.135, 0.18, 0.22]
];
const THIGH_Y = 0.50;

// Cross-section squareness: |sin|^(2/n). n = 2 is an ellipse, higher is boxier.
const SQUARE_EXP = 2 / 2.4;

// --- body profile: [z, centreY, halfWidth, halfHeight] -----------------
const RINGS = [
  [-0.62, 0.58, 0.07, 0.07],
  [-0.54, 0.61, 0.17, 0.18],
  [-0.44, 0.63, 0.27, 0.28],   // haunch
  [-0.30, 0.63, 0.32, 0.31],
  [-0.14, 0.61, 0.32, 0.30],
  [ 0.00, 0.61, 0.31, 0.29],   // barrel
  [ 0.14, 0.65, 0.32, 0.32],
  [ 0.28, 0.70, 0.31, 0.35],   // shoulder hump
  [ 0.42, 0.67, 0.27, 0.32],
  [ 0.55, 0.62, 0.23, 0.26],   // neck
  [ 0.68, 0.56, 0.22, 0.23],
  [ 0.80, 0.52, 0.22, 0.22],
  [ 0.92, 0.52, 0.23, 0.21],   // skull
  [ 1.02, 0.51, 0.20, 0.18],
  [ 1.12, 0.47, 0.15, 0.14],   // muzzle
  [ 1.21, 0.44, 0.115, 0.105],
  [ 1.28, 0.435, 0.07, 0.065]
];
const REAR_APEX = [-0.67, 0.58];  // [z, y]
const NOSE_APEX = [1.34, 0.43];

// --- palettes ----------------------------------------------------------
const PALETTES = [
  { hide: 0x55653a, dark: 0x3c4a2a, belly: 0x8a8a5a, accent: 0x2c3320 },  // olive
  { hide: 0x6b4a34, dark: 0x47301f, belly: 0x9a7a58, accent: 0x2a1a10 },  // rust
  { hide: 0x4a5d52, dark: 0x33423a, belly: 0x7d8c78, accent: 0x1c2622 },  // slate green
  { hide: 0x5f5a3e, dark: 0x433f2a, belly: 0x91875c, accent: 0x24200f },  // khaki
  { hide: 0x5b5b55, dark: 0x3d3d38, belly: 0x8c8a7c, accent: 0x1d1d1a },  // ash
  { hide: 0x6a5a2e, dark: 0x4a3e1e, belly: 0xa0904e, accent: 0x2a2210 },  // ochre
  { hide: 0x3f4f35, dark: 0x2b3824, belly: 0x6e7d55, accent: 0x161d12 },  // dark moss
  { hide: 0x73503a, dark: 0x523626, belly: 0xa88a66, accent: 0x2c1a10 },  // clay
  { hide: 0x5a4a55, dark: 0x3c303a, belly: 0x8c7a86, accent: 0x1e161c },  // plum grey
  { hide: 0x8a7a58, dark: 0x5f5238, belly: 0xb9a982, accent: 0x3a3020 },  // sand
  { hide: 0x4a5568, dark: 0x333c4a, belly: 0x7c889a, accent: 0x1a2028 },  // blue grey
  { hide: 0x34332f, dark: 0x22221f, belly: 0x5c5a50, accent: 0x0f0f0d }   // blackish
];
const PATTERNS = ['stripes', 'spots', 'saddle', 'mottle', 'piebald', 'dorsal', 'brindle'];
// No team hues here: red and blue paint belongs to the team kit.
const PAINTS = [0x6a4a30, 0xd8d0b0, 0xc89a30, 0x2a2a2a];
// Matte eye colours (no glow; dimmed again when baked).
const EYE_COLORS = [0xd8a820, 0xc86a20, 0xb8c830, 0xc89018, 0xa02a1a];
const HOOFS = [0x2a2418, 0x3a2e22, 0x6a604a];

const BONE = new THREE.Color(0xd8d0b0);
const BONE_DARK = new THREE.Color(0x8c8060);
const BONE_TIP = new THREE.Color(0xe6dfc4);
const MOUTH = new THREE.Color(0x0a0a08);
const SCAR = new THREE.Color(0xb8a58c);

// --- horn / tusk / tail paths (control points; first point is the base) --
const NOSE_STYLES = [
  [[0, 0.57, 1.15], [0, 0.70, 1.27], [0, 0.86, 1.32], [0, 1.00, 1.29]],   // 0 curved up
  [[0, 0.55, 1.12], [0, 0.62, 1.30], [0, 0.70, 1.50], [0, 0.76, 1.66]],   // 2 lance
  [[0, 0.57, 1.16], [0, 0.66, 1.25], [0, 0.74, 1.29]]                      // 4 stub
];
const NOSE_SECOND = [[0, 0.68, 1.00], [0, 0.80, 1.05], [0, 0.93, 1.04], [0, 1.02, 0.98]];
const NOSE_TWIN = [[0.05, 0.57, 1.14], [0.08, 0.68, 1.22], [0.12, 0.80, 1.24], [0.16, 0.90, 1.20]];

const BROW_STYLES = [
  [[0.20, 0.66, 0.86], [0.34, 0.72, 0.80], [0.46, 0.84, 0.68], [0.50, 1.02, 0.52]], // swept back-up
  [[0.20, 0.68, 0.86], [0.38, 0.74, 0.80], [0.48, 0.66, 0.72], [0.46, 0.52, 0.76]], // ram curl
  [[0.18, 0.70, 0.88], [0.24, 0.84, 0.86], [0.28, 1.00, 0.82], [0.28, 1.14, 0.76]], // upright
  [[0.20, 0.66, 0.86], [0.32, 0.72, 0.74], [0.40, 0.78, 0.56], [0.42, 0.82, 0.34]]  // long sweep
];

const TUSK_STYLES = [
  [[0.11, 0.31, 1.08], [0.17, 0.30, 1.22], [0.21, 0.40, 1.31], [0.21, 0.55, 1.30]], // upturned
  [[0.11, 0.31, 1.08], [0.17, 0.27, 1.18], [0.21, 0.17, 1.22], [0.21, 0.08, 1.16]], // hooked down
  [[0.11, 0.31, 1.08], [0.16, 0.36, 1.16], [0.17, 0.45, 1.18]]                       // stubby
];

// The first point sits INSIDE the rump, so the swinging root never shows a seam.
const TAIL_PTS = [[0, 0.60, -0.46], [0, 0.60, -0.70], [0, 0.55, -0.92], [0, 0.45, -1.08], [0, 0.33, -1.18]];
const TAIL_SPLIT = 0.5;

const LEG_BASE = [
  [0.000, -0.18], [0.075, -0.18], [0.095, -0.15], [0.088, -0.11], [0.070, -0.09],
  [0.072, -0.02], [0.082, 0.05], [0.100, 0.12], [0.115, 0.20], [0.118, 0.26],
  [0.095, 0.31], [0.000, 0.335]
];

// Same leg outline (hoof, ankle, thigh) in four spans, for the far tiers.
const LEG_LOW = [
  [0.000, -0.18], [0.095, -0.16], [0.072, -0.09], [0.115, 0.20], [0.000, 0.335]
];

// --- detail profiles ---------------------------------------------------
const DETAIL = {
  detailed: {
    key: 'd', sub: 3, step: 1, radial: 20, sw: 10, sh: 8, tubeSteps: 8, tubeRadial: 8,
    coneSeg: 6, ico: 1, legSeg: 10, spikes: 9, face: true, collar: true, noseRing: true,
    tusks: true, ears: true, eyes: true, pupils: true,
    tailMode: 'two', staticLegs: false
  },
  medium: {
    key: 'm', sub: 2, step: 1, radial: 10, sw: 6, sh: 5, tubeSteps: 5, tubeRadial: 5,
    coneSeg: 5, ico: 0, legSeg: 6, spikes: 4, face: true, collar: false, noseRing: false,
    tusks: true, ears: true, eyes: true, pupils: false,
    tailMode: 'one', staticLegs: false
  },
  simple: {
    key: 's', sub: 1, step: 2, radial: 7, sw: 4, sh: 3, tubeSteps: 3, tubeRadial: 3,
    coneSeg: 4, ico: 0, legSeg: 4, lowLeg: true, kitCoarse: 0.5, spikes: 0, face: false, collar: false, noseRing: false,
    tusks: true, ears: false, eyes: false, pupils: false,
    tailMode: 'baked', staticLegs: false
  },
  ultra: {
    key: 'u', sub: 1, step: 3, radial: 5, sw: 4, sh: 2, tubeSteps: 2, tubeRadial: 3,
    coneSeg: 3, ico: 0, legSeg: 4, lowLeg: true, spikes: 0, face: false, collar: false, noseRing: false,
    tusks: false, ears: false, eyes: false, pupils: false,
    tailMode: 'baked', staticLegs: true
  }
};


// =========================================================================
// small helpers
// =========================================================================

function sstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(ix, iy, iz, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263)
        ^ Math.imul(iz, 1274126177) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 3D value noise in [0, 1].
function vnoise3(x, y, z, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  let fx = x - x0, fy = y - y0, fz = z - z0;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  const c000 = hash3(x0, y0, z0, s), c100 = hash3(x0 + 1, y0, z0, s);
  const c010 = hash3(x0, y0 + 1, z0, s), c110 = hash3(x0 + 1, y0 + 1, z0, s);
  const c001 = hash3(x0, y0, z0 + 1, s), c101 = hash3(x0 + 1, y0, z0 + 1, s);
  const c011 = hash3(x0, y0 + 1, z0 + 1, s), c111 = hash3(x0 + 1, y0 + 1, z0 + 1, s);
  return l(l(l(c000, c100, fx), l(c010, c110, fx), fy),
           l(l(c001, c101, fx), l(c011, c111, fx), fy), fz);
}

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// Subdivides a ring list `sub` times per segment with a Catmull-Rom spline.
function densify(rings, sub) {
  const out = [];
  const n = rings.length;
  for (let i = 0; i < n - 1; i++) {
    const a = rings[Math.max(0, i - 1)], b = rings[i];
    const c = rings[i + 1], d = rings[Math.min(n - 1, i + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      out.push([
        catmull(a[0], b[0], c[0], d[0], t),
        catmull(a[1], b[1], c[1], d[1], t),
        catmull(a[2], b[2], c[2], d[2], t),
        catmull(a[3], b[3], c[3], d[3], t)
      ]);
    }
  }
  out.push(rings[n - 1].slice());
  return out;
}

// Body proportions of one look: bulk (barrel/haunch size), hump (shoulder
// height, 0..1) and head (skull size).
function morphRings(bulk, hump, head) {
  return RINGS.map(([z, cy, rx, ry]) => {
    const w = sstep(-0.62, -0.30, z) * (1 - sstep(0.80, 1.00, z));
    const k = 1 + (bulk - 1) * w;
    rx *= k; ry *= k;
    const hw = Math.exp(-(((z - 0.28) / 0.22) ** 2));
    cy += hump * 0.045 * hw;
    ry += hump * 0.05 * hw;
    const hk = 1 + (head - 1) * sstep(0.85, 1.0, z);
    rx *= hk; ry *= hk;
    return [z, cy, rx, ry];
  });
}

const _ring = { cy: 0, rx: 0, ry: 0 };

// Interpolated cross-section of a dense ring list at z.
function ringAt(dense, z) {
  let i = 0;
  while (i < dense.length - 2 && dense[i + 1][0] < z) i++;
  const a = dense[i], b = dense[i + 1];
  const t = Math.max(0, Math.min(1, (z - a[0]) / ((b[0] - a[0]) || 1)));
  _ring.cy = a[1] + (b[1] - a[1]) * t;
  _ring.rx = a[2] + (b[2] - a[2]) * t;
  _ring.ry = a[3] + (b[3] - a[3]) * t;
  return _ring;
}

function surfacePoint(dense, z, theta) {
  const r = ringAt(dense, z);
  const s = Math.sin(theta), c = Math.cos(theta);
  return {
    x: r.rx * Math.sign(s) * Math.pow(Math.abs(s), SQUARE_EXP),
    y: r.cy + r.ry * Math.sign(c) * Math.pow(Math.abs(c), SQUARE_EXP),
    z
  };
}

// =========================================================================
// lofted surface
// =========================================================================

// Wraps `rings` into a smooth-normal mesh. `colorFn(x,y,z,up,out)` writes the
// vertex colour (null = no colour attribute). `capped` closes rump and nose.
function loft(rings, radial, colorFn, capped) {
  const R = rings.length;
  const nV = R * radial + (capped ? 2 : 0);
  const pos = new Float32Array(nV * 3);
  const col = colorFn ? new Float32Array(nV * 3) : null;
  const idx = [];
  const tmp = new THREE.Color();
  let n = 0;

  const put = (x, y, z, up) => {
    pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
    if (col) {
      colorFn(x, y, z, up, tmp);
      col[n * 3] = tmp.r; col[n * 3 + 1] = tmp.g; col[n * 3 + 2] = tmp.b;
    }
    n++;
  };

  for (let i = 0; i < R; i++) {
    const z = rings[i][0], cy = rings[i][1], rx = rings[i][2], ry = rings[i][3];
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const s = Math.sin(th), c = Math.cos(th);
      put(
        rx * Math.sign(s) * Math.pow(Math.abs(s), SQUARE_EXP),
        cy + ry * Math.sign(c) * Math.pow(Math.abs(c), SQUARE_EXP),
        z, c
      );
    }
  }

  for (let i = 0; i < R - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      const a = i * radial + j, b = i * radial + j2;
      const c = (i + 1) * radial + j, d = (i + 1) * radial + j2;
      idx.push(a, c, b, b, c, d);
    }
  }

  if (capped) {
    const apexA = n; put(0, REAR_APEX[1], REAR_APEX[0], 0);
    const apexB = n; put(0, NOSE_APEX[1], NOSE_APEX[0], 0);
    const last = (R - 1) * radial;
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      idx.push(apexA, j, j2);
      idx.push(apexB, last + j2, last + j);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function bodyRings(d, v) {
  const all = densify(v.rings, d.sub);
  if (d.step === 1) return all;
  const out = [];
  for (let i = 0; i < all.length; i += d.step) out.push(all[i]);
  if (out[out.length - 1] !== all[all.length - 1]) out.push(all[all.length - 1]);
  return out;
}

// Curved, tapered tube with a base->tip colour gradient.
function tube(points, r0, r1, steps, radial, c0, c1) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const g = new THREE.TubeGeometry(curve, steps, 1, radial, false);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const cc = new THREE.Color();
  const stride = radial + 1;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    curve.getPointAt(u, p);
    const r = r1 + (r0 - r1) * Math.pow(1 - u, 0.85);
    cc.copy(c0).lerp(c1, u);
    for (let j = 0; j < stride; j++) {
      const k = i * stride + j;
      pos.setXYZ(
        k,
        p.x + (pos.getX(k) - p.x) * r,
        p.y + (pos.getY(k) - p.y) * r,
        p.z + (pos.getZ(k) - p.z) * r
      );
      col[k * 3] = cc.r; col[k * 3 + 1] = cc.g; col[k * 3 + 2] = cc.b;
    }
  }
  // End caps: without them the open ends of a horn or tail show the inside.
  // The cap ring is a copy of the end ring, so the cap has its own flat normal.
  const nBase = pos.count;
  const nExtra = 2 * (stride + 1);
  const P = new Float32Array((nBase + nExtra) * 3);
  const N = new Float32Array((nBase + nExtra) * 3);
  const C = new Float32Array((nBase + nExtra) * 3);
  P.set(pos.array);
  N.set(g.attributes.normal.array);
  C.set(col);
  const idx = Array.from(g.index.array);
  const tan = new THREE.Vector3();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  let w = nBase;
  for (let end = 0; end <= 1; end++) {
    const ring0 = end === 0 ? 0 : steps * stride;
    curve.getTangentAt(end, tan);
    if (end === 0) tan.negate();
    curve.getPointAt(end, p);
    cc.copy(end === 0 ? c0 : c1);
    const centre = w + stride;
    for (let j = 0; j < stride; j++) {
      const src = (ring0 + j) * 3;
      const dst = (w + j) * 3;
      P[dst] = P[src]; P[dst + 1] = P[src + 1]; P[dst + 2] = P[src + 2];
      N[dst] = tan.x; N[dst + 1] = tan.y; N[dst + 2] = tan.z;
      C[dst] = col[src]; C[dst + 1] = col[src + 1]; C[dst + 2] = col[src + 2];
    }
    P[centre * 3] = p.x; P[centre * 3 + 1] = p.y; P[centre * 3 + 2] = p.z;
    N[centre * 3] = tan.x; N[centre * 3 + 1] = tan.y; N[centre * 3 + 2] = tan.z;
    C[centre * 3] = cc.r; C[centre * 3 + 1] = cc.g; C[centre * 3 + 2] = cc.b;

    // Pick the winding so the cap faces outward along the tube axis.
    va.set(P[centre * 3], P[centre * 3 + 1], P[centre * 3 + 2]);
    vb.set(P[w * 3], P[w * 3 + 1], P[w * 3 + 2]);
    vc.set(P[(w + 1) * 3], P[(w + 1) * 3 + 1], P[(w + 1) * 3 + 2]);
    vb.sub(va);
    vc.sub(va);
    const flip = vb.cross(vc).dot(tan) < 0;
    for (let j = 0; j < radial; j++) {
      if (flip) idx.push(centre, w + j + 1, w + j);
      else idx.push(centre, w + j, w + j + 1);
    }
    w += stride + 1;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(idx);
  g.deleteAttribute('uv');
  return g;
}

// Bakes `matrix` into a fresh geometry and colours every vertex with the coat
// function (so a blob blends into the surface it sits on). Returns the geometry.
function paintWith(geo, matrix, colorFn) {
  if (matrix) geo.applyMatrix4(matrix);
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    colorFn(pos.getX(k), pos.getY(k), pos.getZ(k), nor.getY(k), c);
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// =========================================================================
// variants
// =========================================================================

const _variants = [];

function getVariant(i) {
  if (!_variants[i]) _variants[i] = makeVariant(i);
  return _variants[i];
}

function makeVariant(i) {
  const rng = mulberry32((0x9E3779B1 ^ Math.imul(i + 1, 0x85EBCA6B)) >>> 0);
  const pick = (n) => Math.floor(rng() * n);
  const pal = PALETTES[i % PALETTES.length];

  const hide = new THREE.Color(pal.hide);
  hide.offsetHSL((rng() - 0.5) * 0.05, (rng() - 0.5) * 0.20, (rng() - 0.5) * 0.10);
  const dark = new THREE.Color(pal.dark);
  dark.offsetHSL(0, 0, (rng() - 0.5) * 0.04);
  const belly = new THREE.Color(pal.belly);
  const accent = new THREE.Color(pal.accent);

  const bulk = 0.92 + rng() * 0.18;
  const hump = rng();
  const head = 0.92 + rng() * 0.18;
  const rings = morphRings(bulk, hump, head);

  const v = {
    hide, dark, belly, accent,
    rings,
    dense: densify(rings, 8),

    // coat
    pattern: PATTERNS[pick(PATTERNS.length)],
    noiseSeed: Math.floor(rng() * 1000),
    stripeFreq: 16 + rng() * 10,
    stripeSlant: (rng() - 0.5) * 1.6,
    spotScale: 5 + rng() * 4,
    spotThr: 0.60 + rng() * 0.06,
    spotColor: rng() < 0.5 ? accent : belly.clone().lerp(BONE, 0.3),
    saddleZ: -0.05 + (rng() - 0.5) * 0.3,
    saddleColor: rng() < 0.5 ? accent : belly,
    patchColor: rng() < 0.5 ? belly.clone().lerp(BONE, 0.4) : accent,
    blaze: rng() < 0.5,
    blazeColor: belly.clone().lerp(BONE, 0.35),
    paintStyle: rng() < 0.45 ? 1 + pick(3) : 0,
    paintColor: new THREE.Color(PAINTS[pick(PAINTS.length)]),
    scars: [],

    // horns, tusks, ears
    noseStyle: pick(5),
    noseK: 0.65 + rng() * 0.7,
    browStyle: pick(5),             // 4 = no brow horns
    browK: 0.8 + rng() * 0.45,
    tuskStyle: pick(4),             // 3 = no tusks
    tuskK: 0.7 + rng() * 0.7,
    broken: rng() < 0.3 ? (rng() < 0.5 ? -1 : 1) : 0,
    earStyle: pick(4),
    earSide: rng() < 0.5 ? -1 : 1,

    // armour / ornament
    backStyle: pick(4),             // 0 spikes, 1 plates, 2 mane, 3 none
    spikeCount: 4 + pick(6),
    spikeK: 0.8 + rng() * 0.6,
    iron: new THREE.Color(0x3c3c44).lerp(new THREE.Color(0x6a4630), rng() < 0.4 ? 0.7 : 0.0),
    noseRing: rng() < 0.35,

    // tail
    tailEnd: pick(5),
    tailK: 0.8 + rng() * 0.4,
    tailAmp: 0.28 + rng() * 0.22,

    // eyes, legs
    eyeHex: EYE_COLORS[pick(EYE_COLORS.length)],
    legK: 0.9 + rng() * 0.22,
    hoof: new THREE.Color(HOOFS[pick(HOOFS.length)])
  };

  const sockMode = pick(3);
  v.sock = sockMode === 1
    ? belly.clone().lerp(BONE, 0.3)
    : sockMode === 2 ? accent.clone().lerp(dark, 0.4) : hide.clone().lerp(dark, 0.3);
  v.legUpper = hide.clone().lerp(dark, 0.25);
  v.legTop = hide.clone();

  const nScars = 1 + pick(3);
  for (let k = 0; k < nScars; k++) {
    const z = -0.45 + rng() * 0.9;
    const side = rng() < 0.5 ? -1 : 1;
    const th = side * (0.9 + rng() * 1.3);
    const p = surfacePoint(v.dense, z, th);
    v.scars.push({ x: p.x, y: p.y, z: p.z, lr: 0.12 + rng() * 0.05, wr: 0.05, a: rng() * Math.PI });
  }
  return v;
}

// Seed -> variant and per-instance numbers. No seed = random look.
function seedInfo(seed) {
  let h;
  if (seed === undefined || seed === null) {
    h = (Math.random() * 4294967296) >>> 0;
  } else {
    h = Math.imul((seed | 0) ^ 0x5bd1e995, 0x9E3779B1);
    h ^= h >>> 15;
    h = Math.imul(h, 0x85EBCA6B);
    h ^= h >>> 13;
    h >>>= 0;
  }
  const h2 = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  return {
    variant: h % CHARGOB_VARIANTS,
    size: ((h >>> 8) & 255) / 255,
    ax: ((h >>> 16) & 255) / 255,
    ay: ((h >>> 24) & 255) / 255,
    az: (h2 & 255) / 255,
    phase: (((h2 >>> 8) & 1023) / 1023) * Math.PI * 2,
    freqK: ((h2 >>> 18) & 255) / 255
  };
}

// =========================================================================
// coat colour
// =========================================================================

function makeBodyColorFn(v) {
  const tmp = new THREE.Color();
  return (x, y, z, up, out) => {
    out.copy(v.hide);
    // Soft mottling.
    out.multiplyScalar(0.86 + 0.28 * vnoise3(x * 5, y * 5, z * 5, v.noiseSeed));
    // Dark back, pale belly, dark head.
    out.lerp(v.dark, 0.45 * sstep(0.25, 1.0, up));
    out.lerp(v.belly, 0.75 * sstep(-0.1, -0.85, up));
    out.lerp(v.dark, 0.35 * sstep(0.72, 0.95, z));

    switch (v.pattern) {
      case 'stripes': {
        const w = (z + y * 0.6 * v.stripeSlant) * v.stripeFreq
          + (vnoise3(x * 2.2, y * 2.2, z * 2.2, v.noiseSeed + 7) - 0.5) * 4.0;
        const s = 0.5 + 0.5 * Math.sin(w);
        const band = sstep(0.6, 0.8, s) * sstep(-0.3, 0.4, up)
          * sstep(-0.55, -0.4, z) * sstep(0.62, 0.5, z);
        out.lerp(v.accent, 0.85 * band);
        break;
      }
      case 'spots': {
        const n = vnoise3(x * v.spotScale, y * v.spotScale, z * v.spotScale, v.noiseSeed + 3);
        out.lerp(v.spotColor, 0.85 * sstep(v.spotThr, v.spotThr + 0.08, n) * sstep(-0.6, 0.0, up));
        break;
      }
      case 'saddle': {
        const zz = z + (vnoise3(x * 3, y * 3, z * 3, v.noiseSeed + 5) - 0.5) * 0.25;
        const band = sstep(0.30, 0.14, Math.abs(zz - v.saddleZ)) * sstep(0.1, 0.6, up);
        out.lerp(v.saddleColor, 0.85 * band);
        break;
      }
      case 'piebald': {
        const n = vnoise3(x * 1.8, y * 1.8, z * 1.8, v.noiseSeed + 13);
        out.lerp(v.patchColor, 0.9 * sstep(0.54, 0.60, n));
        break;
      }
      case 'dorsal': {
        const e = (vnoise3(x * 4, y * 4, z * 4, v.noiseSeed + 17) - 0.5) * 0.08;
        out.lerp(v.accent, 0.85 * sstep(0.16, 0.10, Math.abs(x) + e) * sstep(0.1, 0.5, up));
        break;
      }
      case 'brindle': {
        const w = z * 30 + y * 14 + (vnoise3(x * 3, y * 3, z * 3, v.noiseSeed + 19) - 0.5) * 5;
        const s = 0.5 + 0.5 * Math.sin(w);
        out.lerp(v.dark, 0.55 * sstep(0.55, 0.85, s) * sstep(-0.5, 0.2, up));
        break;
      }
      default: {
        const n = vnoise3(x * 2.2, y * 2.2, z * 2.2, v.noiseSeed + 11);
        out.lerp(v.dark, 0.5 * sstep(0.5, 0.75, n));
        break;
      }
    }

    // Face blaze.
    if (v.blaze && z > 0.78) {
      out.lerp(v.blazeColor, 0.8 * sstep(0.07, 0.02, Math.abs(x)) * sstep(0.0, 0.5, up) * sstep(0.78, 0.95, z));
    }

    // War paint.
    if (v.paintStyle === 1 && z > 0.84 && z < 1.16 && Math.abs(x) > 0.1) {
      // Cheek stripes.
      const s = Math.sin(z * 46);
      out.lerp(v.paintColor, 0.85 * sstep(0.7, 0.88, s) * sstep(0.62, 0.52, y));
    } else if (v.paintStyle === 2) {
      // Shoulder bar.
      out.lerp(v.paintColor, 0.85 * sstep(0.06, 0.035, Math.abs(z - 0.36)) * sstep(-0.1, 0.4, up));
    } else if (v.paintStyle === 3) {
      // Ring around each eye.
      const ex = Math.abs(x) - 0.19, ey = y - 0.575, ez = z - 0.995;
      const d2 = ex * ex + ey * ey + ez * ez;
      out.lerp(v.paintColor, 0.85 * sstep(0.0036, 0.0049, d2) * sstep(0.0100, 0.0081, d2));
    }

    // Healed scars: elongated pale patches on the flank.
    for (let k = 0; k < v.scars.length; k++) {
      const sc = v.scars[k];
      const dz = z - sc.z, dy = y - sc.y;
      const u = (dz * Math.cos(sc.a) + dy * Math.sin(sc.a)) / sc.lr;
      const w = (-dz * Math.sin(sc.a) + dy * Math.cos(sc.a)) / sc.wr;
      const kx = sstep(0.12, 0.04, Math.abs(x - sc.x));
      out.lerp(SCAR, 0.7 * kx * sstep(1.0, 0.3, u * u + w * w));
    }

    // Sunken eye sockets.
    const ex = Math.abs(x) - 0.19;
    const ey = y - 0.575, ez = z - 0.995;
    out.lerp(tmp.copy(v.accent), 0.8 * sstep(0.0081, 0.0016, ex * ex + ey * ey + ez * ez));
  };
}

// =========================================================================
// tail
// =========================================================================

// Curve, root and joint of a variant's tail (memoised on the variant).
function tailOf(v) {
  if (v._tail) return v._tail;
  const r0 = TAIL_PTS[0];
  const pts = TAIL_PTS.map((p) => new THREE.Vector3(
    r0[0] + (p[0] - r0[0]) * v.tailK,
    r0[1] + (p[1] - r0[1]) * v.tailK,
    r0[2] + (p[2] - r0[2]) * v.tailK
  ));
  const curve = new THREE.CatmullRomCurve3(pts);
  v._tail = {
    curve,
    root: pts[0].clone(),
    joint: curve.getPointAt(TAIL_SPLIT),
    end: curve.getPointAt(1)
  };
  return v._tail;
}

// Tube along u0..u1 of the tail, points expressed relative to `origin`.
function tailTube(d, v, u0, u1, origin, r0, r1, c0, c1) {
  const t = tailOf(v);
  const pts = [];
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const p = t.curve.getPointAt(u0 + (u1 - u0) * (i / n));
    pts.push([p.x - origin.x, p.y - origin.y, p.z - origin.z]);
  }
  return tube(pts, r0, r1, d.tubeSteps, d.tubeRadial, c0, c1);
}

// Tail end ornament, relative to `origin`.
function tailEndEntries(d, v, origin) {
  const t = tailOf(v);
  const e = t.end;
  const dir = t.curve.getTangentAt(1).normalize();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const qAxis = new THREE.Quaternion().setFromUnitVectors(Y, dir);
  const qRing = new THREE.Quaternion().setFromUnitVectors(Z, dir);
  // Two directions perpendicular to the tail axis.
  const u = new THREE.Vector3(1, 0, 0).applyQuaternion(qAxis);
  const w = new THREE.Vector3(0, 0, 1).applyQuaternion(qAxis);
  const ex = e.x - origin.x, ey = e.y - origin.y, ez = e.z - origin.z;
  const seg = Math.max(4, d.coneSeg);
  const sw = Math.max(6, d.sw);
  const sh = Math.max(5, d.sh);
  const out = [];

  const add = (g, color, m) => out.push({ geometry: paint(g, color), matrix: m });
  // Point `a` units past the tube end, along the tail axis.
  const at = (a) => new THREE.Vector3(ex + dir.x * a, ey + dir.y * a, ez + dir.z * a);
  const place = (pos, q, sx, sy, sz) =>
    new THREE.Matrix4().compose(pos, q, new THREE.Vector3(sx, sy, sz));
  const ball = (a, r, color) =>
    add(new THREE.SphereGeometry(1, sw, sh), color, place(at(a), qAxis, r, r, r));
  // Cone starting at `from`, pointing along `vec`.
  const spike = (from, vec, r, h, color) => {
    const q = new THREE.Quaternion().setFromUnitVectors(Y, vec);
    const c = from.clone().addScaledVector(vec, h / 2);
    add(new THREE.ConeGeometry(r, h, seg), color, place(c, q, 1, 1, 1));
  };
  // Direction around the tail axis at angle `ang`, tilted forward by `fwd`.
  const radial = (ang, fwd) => new THREE.Vector3()
    .addScaledVector(u, Math.cos(ang))
    .addScaledVector(w, Math.sin(ang))
    .addScaledVector(dir, fwd)
    .normalize();
  const spikedBall = (a, r, ballColor, spikeColor, n, phase, len, sr) => {
    const c = at(a);
    ball(a, r, ballColor);
    spike(c.clone().addScaledVector(dir, r * 0.8), dir, sr, len, spikeColor);
    for (let k = 0; k < n; k++) {
      const vec = radial(phase + (k / n) * Math.PI * 2, 0.25);
      spike(c.clone().addScaledVector(vec, r * 0.8), vec, sr, len, spikeColor);
    }
  };

  switch (v.tailEnd) {
    case 0: { // bone club: spindle, iron band, pointed tip
      add(new THREE.SphereGeometry(1, sw, sh), BONE, place(at(0.10), qAxis, 0.07, 0.15, 0.07));
      add(new THREE.TorusGeometry(0.062, 0.014, 5, 10), v.iron, place(at(0.03), qRing, 1, 1, 1));
      spike(at(0.22), dir, 0.03, 0.08, BONE_DARK);
      break;
    }
    case 1: // spiked iron ball
      spikedBall(0.06, 0.075, v.iron, v.iron, 4, 0, 0.075, 0.022);
      break;
    case 2: { // arrow-head barb
      spike(at(-0.01), dir, 0.034, 0.13, BONE);
      for (const s of [-1, 1]) {
        const vec = new THREE.Vector3()
          .addScaledVector(u, 0.8 * s)
          .addScaledVector(dir, -0.5)
          .normalize();
        spike(at(0.10), vec, 0.02, 0.075, BONE_DARK);
      }
      break;
    }
    case 3: { // fur tuft: fan of dark cones around a soft base
      ball(0.02, 0.05, v.dark);
      spike(at(0.0), dir, 0.038, 0.18, v.accent);
      for (let k = 0; k < 5; k++) {
        const vec = new THREE.Vector3()
          .addScaledVector(dir, 1)
          .addScaledVector(radial((k / 5) * Math.PI * 2, 0), 0.55)
          .normalize();
        spike(at(0.0), vec, 0.036, 0.15, k % 2 ? v.dark : v.accent);
      }
      break;
    }
    default: // 4: spiked bone ball
      spikedBall(0.05, 0.062, BONE, BONE_DARK, 6, Math.PI / 6, 0.06, 0.02);
      break;
  }
  return out;
}

// Shared per-frame swish, installed as Mesh.onBeforeRender on the tail base
// mesh (`this` is that mesh, its parent is the tail pivot). The value written
// here is used by the next frame's matrix update, which is invisible.
function tailBeforeRender() {
  const pivot = this.parent;
  const a = pivot && pivot.userData.tailAnim;
  if (!a) return;
  const t = performance.now() * 0.001 * a.freq + a.phase;
  pivot.rotation.y = Math.sin(t) * a.amp;
  pivot.rotation.x = Math.sin(t * 0.6 + 1.3) * a.amp * 0.25;
  if (a.tip) {
    a.tip.rotation.y = Math.sin(t - 1.1) * a.amp * 1.1;
    a.tip.rotation.x = Math.sin(t * 0.6 + 0.5) * a.amp * 0.4;
  }
}

// =========================================================================
// geometry builders
// =========================================================================

function buildLegGeometry(d, v) {
  const profile = (d.lowLeg ? LEG_LOW : LEG_BASE).map(([r, y]) => new THREE.Vector2(r * v.legK, y));
  const g = new THREE.LatheGeometry(profile, d.legSeg);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const y = pos.getY(k);
    if (y < -0.112) {
      c.copy(v.hoof);
    } else {
      // Sock -> upper leg -> flank colour, so the thigh melts into the body.
      c.copy(v.sock).lerp(v.legUpper, sstep(-0.08, 0.10, y));
      c.lerp(v.legTop, sstep(0.10, 0.28, y));
    }
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Body, thighs, horns, tusks, ears, spikes, face, eyes, (tail and
// legs at the tiers that bake them), all merged into one geometry.
function buildBodyGeometry(d, v) {
  const entries = [];
  const colorFn = makeBodyColorFn(v);
  const add = (geometry, color, matrix) =>
    entries.push({ geometry: paint(geometry, color), matrix });
  const ell = (rx, ry, rz) => {
    const g = new THREE.SphereGeometry(1, d.sw, d.sh);
    g.scale(rx, ry, rz);
    return g;
  };
  const horn = (pts, k, r0, r1, c0, c1) => {
    const b = pts[0];
    const scaled = pts.map((p) => [
      b[0] + (p[0] - b[0]) * k, b[1] + (p[1] - b[1]) * k, b[2] + (p[2] - b[2]) * k
    ]);
    // Bury the base: an extra point behind the root, inside the head, so the
    // round base ring never shows against the curved skull.
    const bx = b[0] - scaled[1][0], by = b[1] - scaled[1][1], bz = b[2] - scaled[1][2];
    const bl = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
    const bury = Math.max(0.07, r0 * 1.5) / bl;
    scaled.unshift([b[0] + bx * bury, b[1] + by * bury, b[2] + bz * bury]);
    entries.push({ geometry: tube(scaled, r0, r1, d.tubeSteps, d.tubeRadial, c0, c1) });
  };
  const mirror = (pts, s) => pts.map((p) => [p[0] * s, p[1], p[2]]);

  // The smooth torso / neck / head.
  entries.push({ geometry: loft(bodyRings(d, v), d.radial, colorFn, true) });

  // Thigh / shoulder muscle: painted with the coat so legs read as part of
  // the body.
  for (const [x, z, rx, ry, rz] of THIGHS) {
    entries.push({ geometry: paintWith(ell(rx, ry, rz), partMatrix(x, THIGH_Y, z), colorFn) });
  }

  // Face relief.
  if (d.face) {
    for (const s of [-1, 1]) {
      add(ell(0.11, 0.04, 0.09), v.dark, partMatrix(s * 0.13, 0.65, 1.0, 0.2, 0, s * -0.35));
      add(ell(0.07, 0.09, 0.10), v.hide, partMatrix(s * 0.19, 0.45, 0.92));
    }
    add(ell(0.12, 0.055, 0.17), v.dark, partMatrix(0, 0.305, 1.07));
    add(ell(0.135, 0.012, 0.16), MOUTH, partMatrix(0, 0.33, 1.12));
  }

  // Matte eyes (no glow): dim amber sphere, dark slit pupil at tier 1.
  if (d.eyes) {
    const eyeCol = new THREE.Color(v.eyeHex).multiplyScalar(0.62);
    for (const s of [-1, 1]) {
      add(ell(0.030, 0.026, 0.026), eyeCol, partMatrix(s * 0.192, 0.575, 0.992));
      if (d.pupils) {
        add(ell(0.008, 0.021, 0.011), MOUTH, partMatrix(s * 0.218, 0.575, 1.0));
      }
    }
  }

  // Nose horn(s).
  const nk = v.noseK;
  switch (v.noseStyle) {
    case 1:
      horn(NOSE_STYLES[0], nk, 0.075, 0.010, BONE_DARK, BONE_TIP);
      horn(NOSE_SECOND, nk * 0.8, 0.05, 0.008, BONE_DARK, BONE_TIP);
      break;
    case 2:
      horn(NOSE_STYLES[1], nk, 0.07, 0.010, BONE_DARK, BONE_TIP);
      break;
    case 3:
      for (const s of [-1, 1]) horn(mirror(NOSE_TWIN, s), nk * 0.9, 0.045, 0.008, BONE_DARK, BONE_TIP);
      break;
    case 4:
      horn(NOSE_STYLES[2], nk, 0.11, 0.045, BONE_DARK, BONE);
      break;
    default:
      horn(NOSE_STYLES[0], nk, 0.075, 0.010, BONE_DARK, BONE_TIP);
      break;
  }

  // Brow horns.
  if (v.browStyle < 4) {
    for (const s of [-1, 1]) {
      const broken = v.broken === s;
      horn(mirror(BROW_STYLES[v.browStyle], s), broken ? v.browK * 0.55 : v.browK,
        0.06, broken ? 0.03 : 0.009, BONE_DARK, broken ? BONE_DARK : BONE_TIP);
    }
  }

  // Tusks.
  if (d.tusks && v.tuskStyle < 3) {
    for (const s of [-1, 1]) {
      horn(mirror(TUSK_STYLES[v.tuskStyle], s), v.tuskK, 0.04, 0.007, BONE_DARK, BONE);
    }
  }

  // Ears.
  if (d.ears && v.earStyle !== undefined) {
    const len = v.earStyle === 1 ? 0.26 : v.earStyle === 2 ? 0.10 : 0.18;
    const rad = v.earStyle === 1 ? 0.08 : v.earStyle === 2 ? 0.05 : 0.055;
    for (const s of [-1, 1]) {
      if (v.earStyle === 3 && s === v.earSide) continue; // one ear torn off
      add(new THREE.ConeGeometry(rad, len, d.coneSeg), v.dark,
        partMatrix(s * (0.17 + len * 0.36), 0.68 + len * 0.25, 0.80 - len * 0.1, -0.5, 0, -s * 1.0));
    }
  }

  // Back crest: spikes, flat plates or a dark mane, seated on the surface.
  const n = v.backStyle === 3 ? 0 : Math.min(v.spikeCount, d.spikes);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const z = 0.36 + (-0.46 - 0.36) * t;
    const r = ringAt(v.dense, z);
    const top = r.cy + r.ry;
    if (v.backStyle === 2) {
      const h = (0.08 + 0.06 * Math.sin(t * Math.PI)) * v.spikeK;
      add(new THREE.ConeGeometry(0.035, h, d.coneSeg), v.dark,
        partMatrix(0, top - 0.02 + h / 2, z, -0.25, 0, 0));
    } else {
      const h = (0.10 + 0.09 * Math.sin(t * Math.PI)) * v.spikeK;
      const g = new THREE.ConeGeometry(0.04, h, d.coneSeg);
      if (v.backStyle === 1) g.scale(1.8, 1, 0.5);
      add(g, BONE, partMatrix(0, top - 0.02 + h / 2, z, -0.15, 0, 0));
    }
  }

  // Nose ring.
  if (d.noseRing && v.noseRing) {
    add(new THREE.TorusGeometry(0.05, 0.011, 5, 10), v.iron,
      partMatrix(0, 0.40, 1.30, 0, Math.PI / 2, 0));
  }

  // Tail baked into the body (tier 3 only; tiers 1-2 animate it separately).
  if (d.tailMode === 'baked') {
    const zero = new THREE.Vector3();
    entries.push({ geometry: tailTube(d, v, 0, 1, zero, 0.10, 0.03, v.hide, v.dark) });
    for (const e of tailEndEntries(d, v, zero)) entries.push(e);
  }

  // Ultra tier: legs baked in, no pivots.
  if (d.staticLegs) {
    const legGeo = buildLegGeometry(d, v);
    for (const lx of [-LEG_X, LEG_X]) {
      for (const lz of [LEG_Z_BACK, LEG_Z_FRONT]) {
        entries.push({ geometry: legGeo, matrix: partMatrix(lx, LEG_TOP_Y - LEG_LENGTH / 2, lz) });
      }
    }
  }

  return mergeColoredGeometries(entries);
}

// Two open rings hugging the barrel of this variant's body.
function buildBandGeometry(d, v) {
  const dense = densify(v.rings, 4);
  const entries = [];
  for (const [z0, z1] of [[-0.20, -0.09], [0.01, 0.12]]) {
    const rings = dense
      .filter((r) => r[0] >= z0 && r[0] <= z1)
      .map((r) => [r[0], r[1], r[2] * 1.05, r[3] * 1.05]);
    if (rings.length >= 2) entries.push({ geometry: loft(rings, d.radial, null, false) });
  }
  return mergeGeometries(entries);
}

// =========================================================================
// assembly
// =========================================================================

function vertexMaterial() {
  return cachedMaterial('chargob.vertexMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function addLegs(group, d, v, variant, bodyMat) {
  const legGeo = cachedGeometry(`chargob.leg.${d.key}.${variant}`, () => buildLegGeometry(d, v));
  const horseLegs = {};
  for (const lx of [-LEG_X, LEG_X]) {
    for (const lz of [LEG_Z_BACK, LEG_Z_FRONT]) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, LEG_PIVOT_Y, lz);

      const leg = new THREE.Mesh(legGeo, bodyMat);
      leg.position.y = (LEG_TOP_Y - LEG_LENGTH / 2) - LEG_PIVOT_Y;
      pivot.add(leg);   // legs cast a shadow so the hooves are not left floating
      group.add(pivot);

      // End-first keying ('fl','fr','bl','br'): the shared trot cycle reads
      // legs.fl etc. Reversing it silently breaks the animation.
      const end = lz > 0 ? 'f' : 'b';
      const side = lx < 0 ? 'l' : 'r';
      horseLegs[end + side] = pivot;
    }
  }
  group.userData.horseLegs = horseLegs;
}

// Animated tail: a root pivot (one mesh) and, at tier 1, a tip pivot that
// swishes a little behind it.
function addTail(group, d, v, variant, info, bodyMat) {
  const t = tailOf(v);
  const two = d.tailMode === 'two';

  const baseGeo = cachedGeometry(`chargob.tailBase.${d.key}.${variant}`, () => {
    if (two) {
      return tailTube(d, v, 0, TAIL_SPLIT, t.root, 0.10, 0.062, v.hide, v.hide.clone().lerp(v.dark, 0.5));
    }
    const g = tailTube(d, v, 0, 1, t.root, 0.10, 0.03, v.hide, v.dark);
    return mergeColoredGeometries([{ geometry: g }, ...tailEndEntries(d, v, t.root)]);
  });

  const pivot = new THREE.Group();
  pivot.position.copy(t.root);

  const baseMesh = new THREE.Mesh(baseGeo, bodyMat);
  baseMesh.userData.noShadow = true;
  baseMesh.onBeforeRender = tailBeforeRender;
  pivot.add(baseMesh);

  let tipPivot = null;
  if (two) {
    const tipGeo = cachedGeometry(`chargob.tailTip.${d.key}.${variant}`, () => {
      const mid = v.hide.clone().lerp(v.dark, 0.5);
      const g = tailTube(d, v, TAIL_SPLIT, 1, t.joint, 0.062, 0.03, mid, v.dark);
      // Ball joint at the pivot: stays closed however far the tip swings.
      const joint = paint(new THREE.SphereGeometry(0.066, 8, 6), mid);
      return mergeColoredGeometries([
        { geometry: g },
        { geometry: joint },
        ...tailEndEntries(d, v, t.joint)
      ]);
    });
    tipPivot = new THREE.Group();
    tipPivot.position.copy(t.joint).sub(t.root);
    const tipMesh = new THREE.Mesh(tipGeo, bodyMat);
    tipMesh.userData.noShadow = true;
    tipPivot.add(tipMesh);
    pivot.add(tipPivot);
  }

  pivot.userData.tailAnim = {
    phase: info.phase,
    freq: 2.0 + info.freqK * 1.2,
    amp: v.tailAmp,
    tip: tipPivot
  };
  group.add(pivot);
  group.userData.tailPivot = pivot;
}

function addTeamBands(group, d, v, variant, teamColor) {
  const geo = cachedGeometry(`chargob.bandGeo.${d.key}.${variant}`, () => buildBandGeometry(d, v));
  const mat = cachedMaterial(`chargob.bandMat.${teamColor}`, () =>
    new THREE.MeshLambertMaterial({ color: teamColor }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noShadow = true;
  group.add(mesh);
}

// Body surface of a variant for the team kit: the lofted torso plus the thigh
// blobs. The ring lookup is memoised because one ray cast stays at one z.
function kitSurface(v) {
  if (v._kitSurf) return v._kitSurf;
  let lastZ = NaN, cy = 0, rx = 0, ry = 0;
  const seek = (z) => {
    if (z === lastZ) return;
    const r = ringAt(v.dense, z);
    lastZ = z; cy = r.cy; rx = r.rx; ry = r.ry;
  };
  v._kitSurf = {
    rMax: 0.58,
    axisY: (z) => { seek(z); return cy; },
    inside(x, y, z) {
      seek(z);
      if (Math.pow(Math.abs(x) / rx, 2.4) + Math.pow(Math.abs(y - cy) / ry, 2.4) <= 1) return true;
      for (let i = 0; i < THIGHS.length; i++) {
        const t = THIGHS[i];
        const dx = (x - t[0]) / t[2], dy = (y - THIGH_Y) / t[3], dz = (z - t[1]) / t[4];
        if (dx * dx + dy * dy + dz * dz <= 1) return true;
      }
      return false;
    }
  };
  return v._kitSurf;
}

function addTeamKit(group, d, v, variant, teamColor, seed, bodyMat) {
  const kit = chargobKitIndex(seed);
  const geo = cachedGeometry(`chargob.kit.${d.key}.${variant}.${kit}.${teamColor}`,
    () => {
      const surf = d.kitCoarse ? { ...kitSurface(v), coarse: d.kitCoarse } : kitSurface(v);
      return buildChargobKitGeometry(d, surf, kit, teamColor);
    });
  const mesh = new THREE.Mesh(geo, bodyMat);
  mesh.userData.noShadow = true;
  group.add(mesh);
}

function buildChargob(d, teamColor, seed) {
  const info = seedInfo(seed);
  const variant = info.variant;
  const v = getVariant(variant);
  const group = new THREE.Group();
  const bodyMat = vertexMaterial();

  const bodyGeo = cachedGeometry(`chargob.body.${d.key}.${variant}`, () => buildBodyGeometry(d, v));
  group.add(new THREE.Mesh(bodyGeo, bodyMat));

  if (!d.staticLegs) addLegs(group, d, v, variant, bodyMat);
  if (d.tailMode === 'one' || d.tailMode === 'two') addTail(group, d, v, variant, info, bodyMat);
  if (teamColor) {
    if (d.staticLegs) addTeamBands(group, d, v, variant, teamColor);
    else addTeamKit(group, d, v, variant, teamColor, seed, bodyMat);
  }

  // Free per-individual size and proportion differences.
  const s = CHARGOB_SCALE * (1 - SIZE_SPREAD + 2 * SIZE_SPREAD * info.size);
  group.scale.set(
    s * (1 + (info.ax * 2 - 1) * AXIS_SPREAD),
    s * (1 + (info.ay * 2 - 1) * AXIS_SPREAD),
    s * (1 + (info.az * 2 - 1) * AXIS_SPREAD)
  );
  group.userData.riderMountHeight = RIDER_MOUNT_HEIGHT * group.scale.y / CHARGOB_SCALE;
  // Rider leg pose over the broad barrel (SoldierView._applyWalkCycle).
  group.userData.riderThighOutRad     = 1.05;
  group.userData.riderThighOutX       = 0.11;
  group.userData.riderThighForwardZ   = 0.06;
  group.userData.riderThighForwardRad = 0.70;
  group.userData.riderShinBackRad     = 0.75;
  return group;
}

// `seed` is the soldier id handed over by SoldierMeshFactory; it selects the
// variant and the per-instance numbers, so a beast keeps its look across LOD
// tiers.
// Tier 0 is the close-up camera, so it gets the full smooth detailed build,
// same as tier 1 - flat-faceting an already-smooth sculpted body just made
// the closest camera distance look worse than the one further out.
export function createCloseupChargobBeast(teamColor, seed) {
  return buildChargob(DETAIL.detailed, teamColor, seed);
}

export function createChargobBeast(teamColor, seed) {
  return buildChargob(DETAIL.detailed, teamColor, seed);
}

export function createMediumChargobBeast(teamColor, seed) {
  return buildChargob(DETAIL.medium, teamColor, seed);
}

export function createSimpleChargobBeast(teamColor, seed) {
  return buildChargob(DETAIL.simple, teamColor, seed);
}

export function createUltraSimpleChargobBeast(teamColor, seed) {
  return buildChargob(DETAIL.ultra, teamColor, seed);
}