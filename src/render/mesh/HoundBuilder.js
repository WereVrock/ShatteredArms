// ===== src/render/mesh/HoundBuilder.js =====
// Goblin war hound: a low, gaunt, hunched quadruped with a wedge skull, red
// glowing eyes, canines and a drooping whip tail. Used as a riderless mount
// for the goblinHound unit type (mountType: 'hound', bodyVariant
// 'riderlessBeast'), so the whole visual lives in this builder.
//
// SHAPE
// Rump, torso, neck and head are ONE smooth lofted surface (HoundShape).
// Thigh masses, jaw, ears, tail and legs are smooth ellipsoids and tapered
// tubes whose roots are buried in that surface, so nothing floats. Ribs,
// countershading and the chest patch are vertex colour; flank welts lie in the
// hide. The old bone
// spikes were removed by request and stay removed.
//
// LOD: all tiers are the same shape at falling resolution.
//   0 close-up (mid ring count cut into flat facets, see Facet.js),
//   1 detailed, 2 medium, 3 simple (a few rings, faceted limbs, no small parts),
//   4 ultra (barely any rings, no paws or eyes, legs baked in).
//
// INDIVIDUALITY. A look is rolled from the soldier id (see rollHoundLook): one
// of 4 coats, one feature (plain, pale chest scar patch, torn left ear, flank
// scar) and an eye colour (red / orange / sick yellow). Geometry is cached per
// (tier, coat, feature). Team gear (collar, armour, war paint, emblems) comes
// from HoundWarKit.
//
// INTERFACE CONTRACT (same as HorseBuilder / BeastMountBuilder):
//   group.userData.horseLegs = { fl, fr, bl, br }  — leg pivots (tiers 1-3)
//   group.userData.riderMountHeight = 0.30 (unused: hounds are riderless)
//   group.scale = 1.4
// Leg geometry is authored pivot-relative (paw bottom at Y = -0.24), pivots at
// Y = 0.24 so the paws touch the ground.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { scaledMatrix, mountRng, weightedIndex } from './MountParts.js';
import { densify, ringAt, REAR_APEX, NOSE_APEX, THIGHS, HOUND_SURFACE } from './HoundShape.js';
import { surfaceAt } from './BeastWarPaint.js';
import { addHoundKit } from './HoundWarKit.js';
import { facetModel } from './Facet.js';

const MOUNT_SCALE = 1.4;
const RIDER_MOUNT_HEIGHT = 0.30;
const LEG_TOP_Y = 0.24;
const LEG_X = 0.072;
const LEG_Z_FRONT = 0.122;
const LEG_Z_BACK = -0.188;

// --- palette ------------------------------------------------------------
const DARK_COLOR  = 0x0c0808;
const BONE_COLOR  = 0xd8d0b0;
const CLAW_COLOR  = 0xb8ad88;
const SCAR_COLOR  = 0xb89888;   // pale scar tissue (chest patch, flank scar)

// Coats. top/side/belly: countershaded body. rib: rib shading. jaw: lower jaw.
// bristle: topline tufts. paw: lower legs and paws.
export const HOUND_COATS = [
  { name: 'blood', weight: 40, top: 0x350a0a, side: 0x4a1010, belly: 0x6e2a22, rib: 0x6a241e, jaw: 0x5a1c18, bristle: 0x1a0606, paw: 0x1c0808 },
  { name: 'ember', weight: 20, top: 0x1a0606, side: 0x2a0c0a, belly: 0x4a1c18, rib: 0x461a14, jaw: 0x3a1210, bristle: 0x0c0404, paw: 0x0e0404 },
  { name: 'rust',  weight: 20, top: 0x4a2410, side: 0x62301a, belly: 0x8a5236, rib: 0x86482e, jaw: 0x6a3a26, bristle: 0x2a1408, paw: 0x2a1408 },
  { name: 'ashen', weight: 20, top: 0x40302c, side: 0x58443e, belly: 0x7e6a60, rib: 0x766258, jaw: 0x6a554c, bristle: 0x241a18, paw: 0x241a18 }
];
export const HOUND_EYES = [0xff2020, 0xff7a18, 0xc8e030];

// feature: 0 plain, 1 chest scar patch, 2 torn left ear, 3 flank scar.
export function rollHoundLook(seed) {
  const r = mountRng(seed, 3);
  const coat = weightedIndex(r, HOUND_COATS.map((c) => c.weight));
  const feature = weightedIndex(r, [40, 20, 20, 20]);
  const eye = weightedIndex(r, [60, 25, 15]);
  return { coat, feature, eye };
}

const DETAIL = {
  0: { sub: 2, radial: 12, sw: 10, sh: 6, tube: 8, round: 6, legRound: 6, small: true, eyes: true },
  1: { sub: 3, radial: 18, sw: 10, sh: 8, tube: 12, round: 8, legRound: 7, small: true, eyes: true },
  2: { sub: 2, radial: 11, sw: 7, sh: 5, tube: 7, round: 6, legRound: 5, small: true, eyes: true },
  // Low tiers: `rings` keeps only those body rings (same silhouette), `legFat`
  // thickens the 3-4 sided legs so they keep their apparent width far away.
  3: { sub: 1, rings: [0, 2, 4, 6, 8, 9, 11, 13, 15], radial: 6, sw: 5, sh: 3, tube: 3, round: 3,
       legTube: 4, legRound: 4, legFat: 1.15, small: false, eyes: true },
  4: { sub: 1, rings: [0, 2, 6, 9, 11, 13, 15], radial: 5, sw: 4, sh: 2, tube: 2, round: 3,
       legTube: 3, legRound: 3, legFat: 1.35, small: false, eyes: false, noPaws: true }
};

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Coat colour of a hide point. `up` is the vertical part of its normal.
function coatColor(H, feature) {
  const top = new THREE.Color(H.top), side = new THREE.Color(H.side), belly = new THREE.Color(H.belly);
  const rib = new THREE.Color(H.rib), scar = new THREE.Color(SCAR_COLOR), dark = new THREE.Color(DARK_COLOR);
  return (x, y, z, up, out) => {
    out.copy(side);
    if (up >= 0) out.lerp(top, smooth(0, 0.9, up));
    else out.lerp(belly, smooth(0, 0.75, -up));
    // Soft mottling.
    out.multiplyScalar(0.93 + 0.07 * (Math.sin(x * 71 + z * 43) + Math.sin(y * 57 - z * 29)));
    // Ribs: slanted soft bands on the flank.
    const flank = smooth(0.055, 0.075, Math.abs(x)) * smooth(-0.03, 0.0, z) * smooth(0.15, 0.12, z)
      * smooth(0.31, 0.28, y);
    out.lerp(rib, flank * smooth(0.2, 0.9, Math.sin((z + y * 0.35) * 150)));
    // Dark mask over the eyes and down the muzzle.
    out.lerp(dark, 0.45 * smooth(0.40, 0.47, z) * smooth(0.1, 0.7, up));
    if (feature === 1) {
      const d = ((x / 0.06) ** 2) + (((y - 0.22) / 0.06) ** 2) + (((z - 0.21) / 0.05) ** 2);
      out.lerp(scar, 0.85 * smooth(1.3, 0.6, d));
    }
  };
}

function colorGeometry(geo, matrix, colorFn) {
  if (matrix) geo.applyMatrix4(matrix);
  geo.deleteAttribute('uv');
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getY(i), c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return { geometry: geo };
}

// Smooth-normal skin over the body rings, closed at rump and nose.
function loft(d, colorFn) {
  const all = densify(d.sub);
  const rings = d.rings ? d.rings.map((i) => all[i]) : all;
  const R = rings.length, N = d.radial;
  const pos = [], idx = [];
  for (const [z, cy, rx, ry] of rings) {
    for (let j = 0; j < N; j++) {
      const a = (j / N) * Math.PI * 2;
      pos.push(rx * Math.sin(a), cy + ry * Math.cos(a), z);
    }
  }
  for (let i = 0; i < R - 1; i++) {
    for (let j = 0; j < N; j++) {
      const j2 = (j + 1) % N;
      const a = i * N + j, b = i * N + j2, c = a + N, e = b + N;
      idx.push(a, c, b, b, c, e);
    }
  }
  const back = pos.length / 3;
  pos.push(0, REAR_APEX[1], REAR_APEX[0]);
  pos.push(0, NOSE_APEX[1], NOSE_APEX[0]);
  for (let j = 0; j < N; j++) {
    const j2 = (j + 1) % N;
    idx.push(back, j, j2);
    idx.push(back + 1, (R - 1) * N + j2, (R - 1) * N + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return colorGeometry(g, null, colorFn);
}

// Smooth tapered tube through `points` with one radius per point. `colorAt(u)`
// gives the colour along it. The ends close to a point.
function tube(points, radii, steps, round, colorAt) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, steps, 1, round, false);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    curve.getPointAt(u, p);
    const f = u * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(f));
    const r = i === 0 || i === steps ? 0.0005 : radii[k] + (radii[k + 1] - radii[k]) * (f - k);
    const c = colorAt(u);
    for (let j = 0; j <= round; j++) {
      const v = i * (round + 1) + j;
      pos.setXYZ(v, p.x + (pos.getX(v) - p.x) * r, p.y + (pos.getY(v) - p.y) * r, p.z + (pos.getZ(v) - p.z) * r);
      col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
    }
  }
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return { geometry: g };
}

const flat = (hex) => { const c = new THREE.Color(hex); return () => c; };
const blend = (a, b, from, to) => {
  const A = new THREE.Color(a), B = new THREE.Color(b), c = new THREE.Color();
  return (u) => c.copy(A).lerp(B, smooth(from, to, u));
};

// Leg paths, pivot-relative. Hind legs carry the dog's backward hock.
const FRONT_LEG = {
  points: [[0, 0.030, 0], [0, -0.050, -0.012], [0, -0.110, -0.006], [0, -0.175, -0.002], [0, -0.222, 0.014]],
  radii: [0.036, 0.029, 0.019, 0.015, 0.015]
};
const HIND_LEG = {
  points: [[0, 0.030, 0], [0, -0.055, 0.030], [0, -0.118, -0.016], [0, -0.165, -0.030], [0, -0.222, 0.008]],
  radii: [0.040, 0.032, 0.018, 0.015, 0.015]
};

// Entries of one leg, shifted to `at`.
function legEntries(d, H, shape, at) {
  const move = (p) => [p[0] + at[0], p[1] + at[1], p[2] + at[2]];
  const radii = d.legFat ? shape.radii.map((r) => r * d.legFat) : shape.radii;
  const out = [tube(shape.points.map(move), radii, d.legTube || d.tube, d.legRound, blend(H.side, H.paw, 0.35, 0.7))];
  const end = shape.points[shape.points.length - 1];
  if (!d.noPaws) {
    const paw = new THREE.SphereGeometry(1, d.sw, d.sh);
    out.push({ geometry: paint(paw, H.paw), matrix: scaledMatrix(...move([0, -0.223, end[2] + 0.004]), 0.024, 0.017, 0.034) });
  }
  if (d.small && d.sw >= 10) {
    for (const x of [-0.012, 0, 0.012]) {
      const z = end[2] + 0.028;
      out.push(tube([move([x, -0.222, z]), move([x, -0.228, z + 0.014]), move([x, -0.238, z + 0.019])],
        [0.006, 0.004, 0.001], 3, 4, flat(CLAW_COLOR)));
    }
  }
  return out;
}

function buildBody(tier, coat, feature) {
  const d = DETAIL[tier];
  const H = HOUND_COATS[coat];
  const fur = coatColor(H, feature);
  const e = [loft(d, fur)];
  const ball = (x, y, z, rx, ry, rz, hex, tilt = 0, roll = 0) => e.push({
    geometry: paint(new THREE.SphereGeometry(1, d.sw, d.sh), hex),
    matrix: scaledMatrix(x, y, z, rx, ry, rz, tilt, 0, roll)
  });

  for (const s of [-1, 1]) {
    for (const [x, y, z, rx, ry, rz] of THIGHS) {
      e.push(colorGeometry(new THREE.SphereGeometry(1, d.sw, d.sh),
        scaledMatrix(s * x, y, z, rx, ry, rz), fur));
    }
    // Ears: curved tapers rooted in the skull. A torn ear stops short.
    const torn = feature === 2 && s === -1;
    const ear = torn
      ? [[s * 0.036, 0.425, 0.400], [s * 0.056, 0.462, 0.385], [s * 0.064, 0.478, 0.372]]
      : [[s * 0.036, 0.425, 0.400], [s * 0.060, 0.470, 0.378], [s * 0.074, 0.494, 0.338]];
    e.push(tube(ear, torn ? [0.026, 0.017, 0.009] : [0.026, 0.015, 0.001], d.tube, d.round, blend(H.side, DARK_COLOR, 0.2, 0.7)));
  }

  // Flank scar: raised welts lying in the hide (too thin for vertex colour).
  if (feature === 3 && tier < 4) {
    for (const [dz, dt, len] of [[0, 0, 1], [-0.035, 0.22, 0.7]]) {
      const welt = [-1, -0.5, 0, 0.5, 1].map((u) =>
        surfaceAt(HOUND_SURFACE, 0.025 + dz + u * 0.075 * len, -1.40 - dt + u * 0.38, -0.001).p);
      e.push(tube(welt, [0.001, 0.0048, 0.0055, 0.0045, 0.001], d.tube, 4, flat(SCAR_COLOR)));
    }
  }

  // Lower jaw hinged inside the skull, with a dark mouth cavity above it.
  e.push(tube([[0, 0.365, 0.385], [0, 0.331, 0.445], [0, 0.320, 0.515], [0, 0.322, 0.578]],
    [0.030, 0.027, 0.020, 0.011], d.tube, d.round, flat(H.jaw)));
  ball(0, 0.340, 0.495, 0.024, 0.010, 0.072, DARK_COLOR);
  ball(0, 0.372, 0.606, 0.022, 0.017, 0.018, DARK_COLOR);

  if (d.small) {
    for (const s of [-1, 1]) {
      // Heavy brow ridge over each eye socket.
      ball(s * 0.037, 0.421, 0.454, 0.028, 0.013, 0.030, H.bristle, 0.25, s * -0.42);
      ball(s * 0.045, 0.404, 0.463, 0.017, 0.013, 0.014, DARK_COLOR);
      // Fangs, rooted in the gums.
      const fang = (x, y0, z, len, r) => e.push(tube(
        [[x, y0, z], [x * 1.05, y0 + len * 0.55, z + 0.004], [x * 1.05, y0 + len, z]],
        [r, r * 0.7, 0.001], 4, 4, flat(BONE_COLOR)));
      fang(s * 0.025, 0.355, 0.560, -0.040, 0.008);
      fang(s * 0.027, 0.353, 0.520, -0.022, 0.006);
      fang(s * 0.016, 0.322, 0.566, 0.028, 0.006);
    }
    // Bristle mane: overlapping tufts swept back along the topline.
    const N = d.sw >= 10 ? 16 : 9;
    for (let i = 0; i < N; i++) {
      const z = 0.325 - i * (0.53 / (N - 1));
      const r = ringAt(z);
      const h = 0.024 + 0.022 * Math.exp(-(((z - 0.13) / 0.13) ** 2));
      e.push(tube([[0, r.cy + r.ry - 0.014, z], [0, r.cy + r.ry + h * 0.55, z - h * 0.35], [0, r.cy + r.ry + h * 0.8, z - h]],
        [0.013, 0.007, 0.001], 4, 4, flat(H.bristle)));
    }
  }

  // Drooping whip tail, rooted inside the rump.
  e.push(tube([[0, 0.285, -0.255], [0, 0.285, -0.340], [0, 0.225, -0.425], [0, 0.145, -0.480], [0, 0.120, -0.560]],
    [0.034, 0.026, 0.018, 0.011, 0.002], d.tube + 2, d.round, blend(H.side, H.bristle, 0.5, 1)));

  // Ultra tier: legs baked into the body, no pivots.
  if (tier === 4) {
    for (const x of [-LEG_X, LEG_X]) {
      e.push(...legEntries(d, H, FRONT_LEG, [x, LEG_TOP_Y, LEG_Z_FRONT]));
      e.push(...legEntries(d, H, HIND_LEG, [x, LEG_TOP_Y, LEG_Z_BACK]));
    }
  }
  return mergeColoredGeometries(e);
}

function buildEyes(d) {
  return mergeGeometries([-1, 1].map((s) => ({
    geometry: new THREE.SphereGeometry(1, d.sw >= 10 ? 7 : 5, 4),
    matrix: partMatrix(s * 0.050, 0.404, 0.472, 0, 0, s * -0.4)
      .multiply(new THREE.Matrix4().makeScale(0.012, 0.0085, 0.010))
  })));
}

function buildHound(tier, seed, teamColor) {
  const d = DETAIL[tier];
  const look = rollHoundLook(seed);
  const H = HOUND_COATS[look.coat];
  const group = new THREE.Group();
  const mat = cachedMaterial('hound.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));

  const bodyGeo = cachedGeometry(`hound.v4.body.${tier}.${look.coat}.${look.feature}`,
    () => buildBody(tier, look.coat, look.feature));
  group.add(new THREE.Mesh(bodyGeo, mat));

  if (d.eyes) {
    // Eyes: unlit so they read as a faint glow even in the darkest biome.
    const eyeMat = cachedMaterial(`hound.eyeMat.${look.eye}`, () =>
      new THREE.MeshBasicMaterial({ color: HOUND_EYES[look.eye] }));
    group.add(new THREE.Mesh(cachedGeometry(`hound.v4.eyes.${tier}`, () => buildEyes(d)), eyeMat));
  }

  if (tier < 4) {
    const legGeo = (name, shape) => cachedGeometry(`hound.v4.leg.${tier}.${look.coat}.${name}`,
      () => mergeColoredGeometries(legEntries(d, H, shape, [0, 0, 0])));
    const front = legGeo('f', FRONT_LEG);
    const hind = legGeo('b', HIND_LEG);
    const horseLegs = {};
    for (const lx of [-LEG_X, LEG_X]) {
      for (const lz of [LEG_Z_BACK, LEG_Z_FRONT]) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, LEG_TOP_Y, lz);
        pivot.add(new THREE.Mesh(lz > 0 ? front : hind, mat));
        group.add(pivot);
        horseLegs[(lz > 0 ? 'f' : 'b') + (lx < 0 ? 'l' : 'r')] = pivot;
      }
    }
    group.userData.horseLegs = horseLegs;
  }

  addHoundKit(group, tier === 0 ? 1 : tier, seed, teamColor);
  if (tier === 0) facetModel(group);
  group.scale.setScalar(MOUNT_SCALE);
  group.userData.riderMountHeight = RIDER_MOUNT_HEIGHT;
  return group;
}

export function createCloseupHoundBase(seed, teamColor) {
  return buildHound(0, seed, teamColor);
}

export function createHoundBase(seed, teamColor) {
  return buildHound(1, seed, teamColor);
}

export function createMediumHoundBase(seed, teamColor) {
  return buildHound(2, seed, teamColor);
}

export function createSimpleHoundBase(seed, teamColor) {
  return buildHound(3, seed, teamColor);
}

export function createUltraSimpleHoundBase(seed, teamColor) {
  return buildHound(4, seed, teamColor);
}
