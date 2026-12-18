// ===== src/render/mesh/TrollBody.js =====
// Troll soldiers: gaunt, deeply hunched, head thrust forward, long legs bent
// in a zigzag (knee forward, hock back). No arms: like every other model the
// weapon floats by the body; only the shoulder masses stay. The skin is one
// sculpted surface (SdfSculpt.js).
//
// Three ages, one build each:
//   GROWN    - hump, long nose, tusks, ribs.
//   JUVENILE - the halfway animal: gangly, small hump, short nose, tusks
//              just coming in among the last needle teeth, a tail nub, half
//              blades left on the spine, skin still blotched pale.
//   YOUNG    - the youngling: not a small cute copy but an unfinished animal -
//              flat wedge head, pin eyes, no nose, a lipless needle-toothed
//              mouth, bare saw-back spine, tail stub, pale blotched skin.
//              Never give it human baby proportions.
//
// INDIVIDUALS. Trolls are big on screen, so they differ in the BODY, not in
// clothes: hump, nose, ears, brow, hair, spine (spikes, plates, a hair ridge),
// tusks, horn nubs. Rolled from the soldier seed (append new rolls only). Each
// sculpted variant is cached per tier and built on first use.
//
// TIER 0 (close-up) is the same troll carved in facets (SdfSculpt facet mode):
// flat planes and bevelled edges, like the BlockyHead heads, plus toe claws.
//
// The leg bend is built INTO the geometry, so the ordinary walk cycle (hip
// swing, knee flex) drives it unchanged: the knee pivot just sits forward of
// the hip, and both leg meshes sit on their pivots.
import * as THREE from 'three';
import { addLegs } from './LegBuilder.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { sculpt, cone, ball, cut, field, noise3 } from './SdfSculpt.js';

// Kinds rolled per age (index lists, so ages can share kinds).
//   hair:  0 bald, 1 short side strands, 2 long side strands, 3 crest,
//          4 mane down the neck, 5 chin wisps + strands, 6 crown tuft
//   spine: 0 bare knobs, 1 bony spikes, 2 plates, 3 hair ridge
const GROWN = {
  id: 'grown',
  skin: [0x8a8f82, 0x7d8576, 0x969284, 0x6f7a70, 0x8c8672],
  head: [0, 0.83, 0.37],
  cranium: { c: [0, 0.012, -0.012], r: [0.082, 0.082, 0.095] },
  shoulder: [0.165, 0.83, 0.08],
  spine: [[0.625, -0.157], [0.685, -0.152], [0.745, -0.157], [0.81, -0.135],
    [0.87, -0.115], [0.93, -0.1], [0.975, -0.04], [0.97, 0.035]],
  limb: 1,                                // shoulder and leg thickness
  blotch: 0.22,
  raw: 0,
  builds: 4, noses: 3, ears: 3,
  hair: [0, 0, 1, 2, 3, 4, 5],
  spines: [0, 1, 2, 3]
};
const JUVENILE = {
  id: 'juvenile',
  skin: [0xa19e8f, 0x959a8a, 0xaa9d8e, 0x8b9488, 0x9e9580],
  head: [0, 0.805, 0.377],
  cranium: { c: [0, 0.01, -0.015], r: [0.071, 0.068, 0.085] },
  shoulder: [0.158, 0.826, 0.078],
  spine: [[0.62, -0.15], [0.68, -0.147], [0.74, -0.15], [0.8, -0.13],
    [0.855, -0.11], [0.903, -0.088], [0.935, -0.04], [0.93, 0.03]],
  limb: 0.86,
  blotch: 0.36,
  raw: 0.45,
  builds: 3, noses: 2, ears: 2,
  hair: [0, 0, 6, 3],
  spines: [0, 1, 3]
};
const YOUNG = {
  id: 'young',
  skin: [0xb6ab9c, 0xa9a79a, 0xbca89c, 0x9fa294],
  head: [0, 0.76, 0.385],
  cranium: { c: [0, 0.004, -0.02], r: [0.058, 0.045, 0.072] },
  shoulder: [0.15, 0.82, 0.075],
  spine: [[0.6, -0.15], [0.65, -0.153], [0.7, -0.152], [0.755, -0.143],
    [0.81, -0.12], [0.862, -0.098], [0.893, -0.055], [0.9, 0.0]],
  limb: 0.74,
  blotch: 0.5,
  raw: 1,
  builds: 2, noses: 2, ears: 2,
  hair: [0],
  spines: [0, 0, 1]
};
const LOOKS = { grown: GROWN, juvenile: JUVENILE, young: YOUNG };
const HAIR = [0x2e3222, 0x3c3a2c, 0x1e2016, 0x4a4030, 0x26302a];

const HIP_Y = 0.55;
const HIP_Z = -0.08;
const HIP_X = 0.09;
const KNEE = [0, -0.19, 0.2];             // from the hip
const HOCK = [0, -0.2, -0.23];            // from the knee
const ANKLE = [0, -0.325, -0.165];        // from the knee
const TOES = [-0.032, 0, 0.032];

// Grid step per LOD tier (0 close-up .. 3 low).
const BODY_CELL = [0.015, 0.023, 0.031, 0.045];
const HEAD_CELL = [0.0085, 0.012, 0.017, 0.026];

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const lerp = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const mirror = (p, s) => [p[0] * s, p[1], p[2]];

// ---------------------------------------------------------------------------
// trunk and neck
// ---------------------------------------------------------------------------

// Shoulder ball and a rounded deltoid cap: all that is left of the arm.
// wScale narrows a female's shoulders without touching leg/arm thickness (limb).
function shoulderShapes(s, look, wScale = 1) {
  const [x, y, z] = look.shoulder;
  const r = look.limb * wScale;
  return [
    ball([s * (x - 0.012), y, z], [0.06 * r, 0.052 * r, 0.056 * r], 0.055),
    ball([s * (x + 0.008 * r), y - 0.032 * r, z - 0.004], [0.044 * r, 0.046 * r, 0.046 * r], 0.045)
  ];
}

// Ridges lying ON the ribcage ellipsoid, running from the back down to the
// front. Anything off its surface would hang in the air as loose sticks.
function ribs(side, centre, radii, thickness) {
  const point = (latitude, turn) => [
    centre[0] + side * radii[0] * Math.cos(latitude) * Math.sin(turn),
    centre[1] + radii[1] * Math.sin(latitude),
    centre[2] + radii[2] * Math.cos(latitude) * Math.cos(turn)
  ];
  const shapes = [];
  for (const start of [0.25, -0.15, -0.55]) {
    for (let i = 0; i < 4; i++) {
      shapes.push(cone(point(start - i * 0.09, 2.3 - i * 0.42),
        point(start - (i + 1) * 0.09, 2.3 - (i + 1) * 0.42), thickness, thickness, 0.007));
    }
  }
  return shapes;
}

// Spine points with their outward normal and the tangent up the back
// (both in the YZ plane).
function spineFrames(look) {
  const pts = look.spine;
  return pts.map(([y, z], i) => {
    const [ya, za] = pts[Math.max(0, i - 1)];
    const [yb, zb] = pts[Math.min(pts.length - 1, i + 1)];
    const ty = yb - ya, tz = zb - za;
    const l = Math.hypot(ty, tz) || 1;
    return { p: [0, y, z], t: [0, ty / l, tz / l], n: [0, tz / l, -ty / l] };
  });
}

// build: 0 hump right, 1 hump left, 2 one big central hump, 3 gaunt (no hump,
// bony). female: narrower ribcage/shoulders, wider pelvis, pinched waist -
// bone structure only, same hunch and hump options as males.
function grownTrunk(build, female) {
  const gaunt = build === 3;
  const cageBase = gaunt ? [0.118, 0.1, 0.12] : [0.128, 0.108, 0.128];
  const cage = female ? cageBase.map((r) => r * 0.88) : cageBase;
  const pelvis = female ? [0.112, 0.07, 0.093] : [0.098, 0.07, 0.083];
  const waistR = female ? [0.054, 0.046] : [0.062, 0.052];
  const shapes = [
    ball([0, 0.56, -0.09], pelvis, 0.04),                                // pelvis
    cone([0, 0.56, -0.095], [0, 0.69, -0.09], waistR[0], waistR[1], 0.035), // wasted waist
    cone([0, 0.69, -0.09], [0, 0.82, -0.035], 0.058, female ? 0.088 : 0.1, 0.04),
    ball([0, 0.83, 0.045], cage, 0.045),                                 // ribcage
    cone([0, 0.87, 0.11], [0, 0.835, 0.3], 0.068, 0.045, 0.04),          // neck
    cone([0.045, 0.82, 0.13], [0.03, 0.795, 0.31], 0.017, 0.012, 0.014), // throat cords
    cone([-0.045, 0.82, 0.13], [-0.03, 0.795, 0.31], 0.017, 0.012, 0.014)
  ];
  if (build === 0 || build === 1) {                                       // lopsided hump
    const s = build === 0 ? 1 : -1;
    shapes.push(ball(mirror([0.035, 0.905, -0.02], s), [0.088, 0.075, 0.092], 0.04));
    shapes.push(ball(mirror([-0.055, 0.88, -0.045], s), [0.072, 0.065, 0.07], 0.035));
  } else if (build === 2) {
    shapes.push(ball([0, 0.925, -0.03], [0.105, 0.085, 0.1], 0.045));
  } else {
    shapes.push(ball([0, 0.89, -0.03], [0.075, 0.06, 0.08], 0.035));
  }
  const wScale = female ? 0.86 : 1;
  for (const s of [-1, 1]) {
    shapes.push(ball([s * 0.075, 0.585, -0.07],
      female ? [0.04, 0.038, 0.049] : [0.036, 0.036, 0.045], 0.018));             // hip bone
    shapes.push(ball([s * 0.083, 0.885, -0.055],
      gaunt ? [0.05, 0.068, 0.032] : [0.045, 0.062, 0.028], 0.016));               // shoulder blade
    shapes.push(cone([s * 0.025, 0.8, 0.17], [s * 0.15, 0.845, 0.1], 0.018, 0.016, 0.012)); // collar bone
    shapes.push(...ribs(s, [0, 0.83, 0.045], cage, gaunt ? 0.014 : 0.011));
    shapes.push(...shoulderShapes(s, GROWN, wScale));
  }
  for (const [y, z] of GROWN.spine) {
    shapes.push(ball([0, y, z], gaunt ? [0.02, 0.024, 0.028] : [0.017, 0.022, 0.024], 0.012)); // backbone
  }
  if (female) {
    // Sagging breasts: hanging low off the ribcage rather than sitting on
    // it, which is what reads as "sagging" instead of a perky human bust.
    // A longer, drooping lower cone off each ball sells the hang further.
    for (const s of [-1, 1]) {
      shapes.push(ball([s * 0.067, 0.735, 0.125], [0.052, 0.062, 0.048], 0.032));
      shapes.push(cone([s * 0.067, 0.735, 0.14], [s * 0.078, 0.665, 0.1], 0.045, 0.018, 0.025));
    }
  }
  return shapes;
}

// build: 0 small hump right, 1 left, 2 none. female: same narrower-chest,
// wider-pelvis bone difference as the adults, scaled down for the frame.
function juvenileTrunk(build, female) {
  const cageBase = [0.11, 0.095, 0.117];
  const cage = female ? cageBase.map((r) => r * 0.9) : cageBase;
  const pelvis = female ? [0.097, 0.063, 0.082] : [0.086, 0.063, 0.075];
  const shapes = [
    ball([0, 0.56, -0.09], pelvis, 0.035),
    cone([0, 0.555, -0.097], [0, 0.685, -0.1], female ? 0.045 : 0.051, 0.044, 0.03),
    cone([0, 0.685, -0.1], [0, 0.82, -0.04], 0.049, female ? 0.078 : 0.088, 0.035),
    ball([0, 0.82, 0.035], cage, 0.038),                                 // ribcage
    cone([0, 0.855, 0.1], [0, 0.805, 0.305], 0.055, 0.037, 0.035),       // neck
    cone([0, 0.55, -0.135], [0, 0.505, -0.19], 0.022, 0.008, 0.018)      // tail nub, nearly gone
  ];
  if (build < 2) {
    const s = build === 0 ? 1 : -1;
    shapes.push(ball(mirror([0.03, 0.89, -0.03], s), [0.07, 0.06, 0.075], 0.035));
  }
  const wScale = female ? 0.88 : 1;
  for (const s of [-1, 1]) {
    shapes.push(ball([s * 0.068, 0.588, -0.075],
      female ? [0.034, 0.036, 0.044] : [0.03, 0.033, 0.04], 0.015));
    shapes.push(ball([s * 0.077, 0.88, -0.05], [0.036, 0.058, 0.029], 0.014));
    shapes.push(cone([s * 0.03, 0.81, 0.15], [s * 0.15, 0.835, 0.09], 0.02, 0.018, 0.014));
    shapes.push(...ribs(s, [0, 0.82, 0.035], cage, 0.01));
    shapes.push(...shoulderShapes(s, JUVENILE, wScale));
  }
  // Half blades: the youngling's saw-back wearing down into knobs.
  for (const { p, n } of spineFrames(JUVENILE)) {
    shapes.push(cone(p, add(p, [0, n[1] * 0.02, n[2] * 0.02]), 0.016, 0.006, 0.01));
  }
  return shapes;
}

// build: 0 short tail stub, 1 longer one.
function youngTrunk(build) {
  const tail = build === 1 ? 1.35 : 1;
  const shapes = [
    ball([0, 0.56, -0.09], [0.074, 0.056, 0.066], 0.03),
    cone([0, 0.555, -0.1], [0, 0.68, -0.115], 0.04, 0.036, 0.025),
    cone([0, 0.68, -0.115], [0, 0.82, -0.045], 0.04, 0.075, 0.03),
    ball([0, 0.81, 0.025], [0.09, 0.082, 0.105], 0.03),
    cone([0, 0.835, 0.09], [0, 0.775, 0.31], 0.042, 0.03, 0.03),         // thin neck
    cone([0, 0.545, -0.14], [0, 0.545 - 0.085 * tail, -0.14 - 0.095 * tail], 0.03, 0.017, 0.025), // tail stub
    cone([0, 0.545 - 0.085 * tail, -0.14 - 0.095 * tail],
      [0, 0.545 - 0.155 * tail, -0.15 - 0.095 * tail], 0.017, 0.006, 0.01)
  ];
  for (const s of [-1, 1]) {
    shapes.push(ball([s * 0.06, 0.59, -0.08], [0.025, 0.03, 0.036], 0.012));
    shapes.push(ball([s * 0.07, 0.875, -0.045], [0.026, 0.055, 0.03], 0.012));
    shapes.push(cone([s * 0.06, 0.82, 0.07], [s * 0.15, 0.83, 0.08], 0.03, 0.026, 0.022));
    shapes.push(...ribs(s, [0, 0.81, 0.025], [0.09, 0.082, 0.105], 0.009));
    shapes.push(...shoulderShapes(s, YOUNG));
  }
  // Saw-back: every vertebra stands out as a blunt blade.
  for (const [y, z, dy, dz] of [[0.6, -0.15, 0, -1], [0.65, -0.153, 0.1, -1], [0.7, -0.152, 0.2, -1],
    [0.755, -0.143, 0.35, -1], [0.81, -0.12, 0.5, -1], [0.862, -0.098, 0.75, -0.7],
    [0.893, -0.055, 1, -0.4], [0.9, 0.0, 1, -0.2]]) {
    shapes.push(cone([0, y, z], [0, y + dy * 0.038, z + dz * 0.038], 0.015, 0.004, 0.009));
  }
  return shapes;
}

function trunkShapes(look, build, female) {
  if (look === YOUNG) return youngTrunk(build);
  if (look === JUVENILE) return juvenileTrunk(build, female);
  return grownTrunk(build, female);
}

// ---------------------------------------------------------------------------
// heads. Coordinates are relative to the head centre; +Z is the face.
// v: { nose, ears, brow } rolled per individual.
// ---------------------------------------------------------------------------

// Grown noses: [shapes, nostril points]. 0 long, 1 hooked and drooping,
// 2 short and broken sideways.
const GROWN_NOSES = [
  () => [[cone([0, 0.012, 0.085], [0, -0.04, 0.145], 0.02, 0.022, 0.016),
    cone([0, -0.04, 0.145], [0, -0.082, 0.152], 0.03, 0.017, 0.012)],
  [[-0.017, -0.073, 0.165], [0.017, -0.073, 0.165]]],
  () => [[cone([0, 0.016, 0.085], [0, -0.018, 0.158], 0.021, 0.026, 0.016),
    cone([0, -0.018, 0.158], [0, -0.098, 0.148], 0.03, 0.013, 0.012)],
  [[-0.018, -0.07, 0.172], [0.018, -0.07, 0.172]]],
  () => [[cone([0, 0.01, 0.088], [0.014, -0.03, 0.128], 0.02, 0.027, 0.016),
    ball([0.012, -0.05, 0.132], [0.03, 0.022, 0.024], 0.012)],
  [[-0.004, -0.06, 0.153], [0.027, -0.06, 0.153]]]
];

function grownEar(s, kind) {
  const base = [s * 0.072, -0.005, -0.012];
  if (kind === 1) {                                                      // drooping
    return [cone(base, [s * 0.13, -0.03, -0.04], 0.027, 0.017, 0.014),
      cone([s * 0.13, -0.03, -0.04], [s * 0.165, -0.1, -0.05], 0.017, 0.006, 0.006)];
  }
  if (kind === 2 && s > 0) {                                             // torn
    return [cone(base, [s * 0.128, 0.02, -0.042], 0.027, 0.02, 0.014),
      cut(ball([s * 0.13, 0.034, -0.044], [0.014, 0.012, 0.03], 0.006))];
  }
  return [cone(base, [s * 0.135, 0.022, -0.045], 0.027, 0.016, 0.014),
    cone([s * 0.135, 0.022, -0.045], [s * 0.2, 0.055, -0.085], 0.016, 0.005, 0.006)];
}

function grownHead(v) {
  const [nose, nostrils] = GROWN_NOSES[v.nose]();
  const f = v.female ? 0.9 : 1;
  const shapes = [
    ball([0, 0.012, -0.012], [0.082 * f, 0.082 * f, 0.095], 0.03),       // cranium
    ball([0, -0.022, 0.05], [0.062 * f, 0.052, 0.062], 0.025),           // muzzle
    ...nose,
    cone([0, -0.092, 0.1], [0, -0.1, 0.045], 0.026 * f, 0.03, 0.02)      // chin, lighter for females
  ];
  if (v.brow) shapes.push(ball([0, 0.045, 0.085], [0.03, 0.02, 0.02], 0.015));
  for (const s of [-1, 1]) {
    shapes.push(v.brow                                                    // brow
      ? cone([s * 0.004, 0.034, 0.1], [s * 0.075, 0.04, 0.06], 0.027 * f, 0.022, 0.016)
      : cone([s * 0.004, 0.038, 0.095], [s * 0.07, 0.042, 0.062], 0.021 * f, 0.019, 0.014));
    shapes.push(ball([s * 0.058, -0.018, 0.058], [0.026, 0.02, 0.03], 0.016));                  // cheekbone
    shapes.push(cone([s * 0.06, -0.025, -0.005], [s * 0.028, -0.094, 0.095], 0.026 * f, 0.02, 0.016)); // jaw
    shapes.push(...grownEar(s, v.ears));
    shapes.push(cut(ball([s * 0.036, 0.008, 0.102], [0.023, 0.017, 0.026], 0.012)));            // socket
    shapes.push(cut(ball([s * 0.108, 0.008, -0.01], [0.022, 0.016, 0.022], 0.01)));             // ear bowl
  }
  for (const n of nostrils) shapes.push(cut(ball(n, 0.009, 0.005)));
  shapes.push(cut(ball([0, -0.065, 0.1], [0.066, 0.0095, 0.055], 0.008)));                      // mouth
  return shapes;
}

// Juvenile: smaller skull, the nose only starting to grow. Nose 0 straight,
// 1 snub. Ears 0 swept back, 1 still buds.
function juvenileHead(v) {
  const f = v.female ? 0.92 : 1;
  const shapes = [
    ball([0, 0.01, -0.015], [0.071 * f, 0.068 * f, 0.085], 0.028),       // cranium
    ball([0, -0.022, 0.04], [0.055 * f, 0.046, 0.058], 0.024),           // muzzle
    cone([0, -0.083, 0.085], [0, -0.09, 0.035], 0.022 * f, 0.026, 0.018) // chin
  ];
  let nostrilY = -0.052, nostrilZ = 0.138;
  if (v.nose === 1) {
    shapes.push(cone([0, 0.006, 0.075], [0, -0.028, 0.115], 0.02, 0.026, 0.014));
    shapes.push(ball([0, -0.04, 0.118], [0.026, 0.018, 0.018], 0.01));
    nostrilY = -0.045; nostrilZ = 0.133;
  } else {
    shapes.push(cone([0, 0.008, 0.075], [0, -0.03, 0.122], 0.018, 0.02, 0.014));
    shapes.push(cone([0, -0.03, 0.122], [0, -0.058, 0.128], 0.024, 0.014, 0.01));
  }
  for (const s of [-1, 1]) {
    shapes.push(cone([s * 0.004, 0.03, 0.083], [s * 0.062, 0.034, 0.054], 0.017, 0.015, 0.012)); // brow
    shapes.push(ball([s * 0.05, -0.018, 0.048], [0.022, 0.018, 0.026], 0.014));                  // cheekbone
    shapes.push(cone([s * 0.053, -0.022, -0.008], [s * 0.025, -0.083, 0.08], 0.022, 0.017, 0.014)); // jaw
    if (v.ears === 1) {
      shapes.push(cone([s * 0.064, -0.003, -0.015], [s * 0.11, 0.03, -0.055], 0.022, 0.008, 0.01));
    } else {
      shapes.push(cone([s * 0.064, -0.003, -0.015], [s * 0.115, 0.016, -0.045], 0.022, 0.013, 0.012));
      shapes.push(cone([s * 0.115, 0.016, -0.045], [s * 0.16, 0.04, -0.075], 0.013, 0.004, 0.005));
    }
    shapes.push(cut(ball([s * 0.04, 0.006, 0.083], [0.02, 0.015, 0.022], 0.01)));               // socket
    shapes.push(cut(ball([s * 0.095, 0.006, -0.012], [0.018, 0.013, 0.018], 0.008)));           // ear bowl
    shapes.push(cut(ball([s * 0.014, nostrilY, nostrilZ], 0.007, 0.004)));                       // nostril
  }
  shapes.push(cut(ball([0, -0.056, 0.087], [0.06, 0.009, 0.05], 0.007)));                       // mouth
  return shapes;
}

// Nose 0/1: snout length. Ears 0/1: bud length.
function youngHead(v) {
  const snout = v.nose === 1 ? 0.112 : 0.098;
  const shapes = [
    ball([0, 0.004, -0.02], [0.058, 0.045, 0.072], 0.025),               // small flat skull
    cone([0, 0.0, 0.01], [0, -0.022, snout], 0.049, 0.029, 0.025),       // blunt unfinished snout
    cone([0, -0.054, -0.005], [0, -0.056, snout - 0.018], 0.024, 0.014, 0.014) // slack lower jaw
  ];
  const bud = v.ears === 1 ? [0.092, 0.02, -0.08] : [0.078, 0.014, -0.068];
  for (const s of [-1, 1]) {
    shapes.push(ball([s * 0.047, -0.025, -0.01], [0.02, 0.025, 0.03], 0.014));       // jaw hinge
    shapes.push(cone([s * 0.048, 0.005, -0.045], mirror(bud, s), 0.013, 0.006, 0.008)); // ear bud
    shapes.push(cut(ball([s * 0.048, 0.012, 0.035], 0.01, 0.008)));                  // eye pit
    shapes.push(cut(cone([s * 0.009, -0.004, snout + 0.024], [s * 0.014, -0.018, snout + 0.03],
      0.0045, 0.004, 0.003)));                                                        // nostril slit
  }
  shapes.push(cut(ball([0, -0.037, 0.075], [0.085, 0.009, 0.085], 0.006)));           // gaping lipless mouth
  return shapes;
}

function headShapes(look, v) {
  if (look === YOUNG) return youngHead(v);
  if (look === JUVENILE) return juvenileHead(v);
  return grownHead(v);
}

// Eye spheres and the dark hollows painted round sockets and mouth.
const FACE = {
  grown: { eye: [0.035, 0.008, 0.089], eyeR: 0.011,
    marks: [[[0.036, 0.008, 0.095], [0.028, 0.022, 0.03], 0.45], [[0, -0.065, 0.1], [0.062, 0.013, 0.055], 0.25]] },
  juvenile: { eye: [0.04, 0.006, 0.077], eyeR: 0.0092,
    marks: [[[0.04, 0.006, 0.079], [0.024, 0.019, 0.026], 0.42], [[0, -0.056, 0.087], [0.055, 0.012, 0.05], 0.25]] },
  young: { eye: [0.046, 0.012, 0.037], eyeR: 0.0065,
    marks: [[[0.047, 0.012, 0.035], [0.017, 0.017, 0.02], 0.35], [[0, -0.037, 0.068], [0.07, 0.014, 0.07], 0.22]] }
};

// ---------------------------------------------------------------------------
// painting
// ---------------------------------------------------------------------------

// Darker down the back, paler underneath, uneven blotches.
function skinPaint(look, offset = [0, 0, 0]) {
  return (x, y, z, nx, ny, nz) => {
    const wx = x + offset[0], wy = y + offset[1], wz = z + offset[2];
    const back = Math.max(0, ny * 0.6 - nz * 0.8);
    const spots = noise3(wx * 26, wy * 26, wz * 26) * 0.6 + noise3(wx * 70, wy * 70, wz * 70) * 0.4;
    const v = 1.05 - back * 0.22 - Math.max(0, spots - 0.5) * look.blotch * 2.2
      + Math.max(0, 0.45 - spots) * 0.25;
    // The young are raw: a little pink where the skin is thin.
    const raw = look.raw * Math.max(0, noise3(wx * 11, wy * 11, wz * 11) - 0.45);
    return [v, v * (1 - raw * 0.35), v * (1 - raw * 0.35)];
  };
}

// A dark hollow around a point (eye sockets, mouth), in head coordinates.
function hollows(base, spots) {
  return (x, y, z, nx, ny, nz) => {
    const c = base(x, y, z, nx, ny, nz);
    for (const [p, r, depth] of spots) {
      const d = Math.hypot((Math.abs(x) - p[0]) / r[0], (y - p[1]) / r[1], (z - p[2]) / r[2]);
      if (d < 1) return [c[0] * depth, c[1] * depth * 0.8, c[2] * depth * 0.8];
    }
    return c;
  };
}

function skinGeometry(look, build, female, tier) {
  return cachedGeometry(`race.troll.${look.id}.skin.${build}.${female ? 1 : 0}.${tier}`, () =>
    sculpt(trunkShapes(look, build, female), BODY_CELL[tier], skinPaint(look), { facet: tier === 0 }));
}

function headGeometry(look, v, tier) {
  return cachedGeometry(
    `race.troll.${look.id}.head.${v.nose}${v.ears}${v.brow}${v.female ? 1 : 0}.${tier}`, () => {
      const g = sculpt(headShapes(look, v), HEAD_CELL[tier],
        hollows(skinPaint(look, look.head), FACE[look.id].marks), { facet: tier === 0 });
      g.translate(...look.head);
      return g;
    });
}

// ---------------------------------------------------------------------------
// hard parts: eyes, teeth, horn, hair
// ---------------------------------------------------------------------------

// A cone from `from` to `to`. flat < 1 squashes it across X into a blade.
function spike(from, to, radius, seg = 4, flat = 1) {
  const a = new THREE.Vector3(...from);
  const dir = new THREE.Vector3(...to).sub(a);
  const geometry = new THREE.ConeGeometry(radius, dir.length(), seg);
  if (flat !== 1) geometry.scale(flat, 1, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const mid = a.addScaledVector(dir, 0.5);
  return { geometry, matrix: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)) };
}

// tusk: 0 small, 1 big, 2 one broken.
function teethGeometry(look, tusk) {
  return cachedGeometry(`race.troll.${look.id}.teeth.${tusk}`, () => {
    const h = look.head;
    const teeth = [];
    const needles = (rows, y, yLow, scale) => {
      for (const s of [-1, 1]) {
        rows.forEach(([x, z, len], i) => {
          teeth.push(spike(add(h, [s * x, y, z]), add(h, [s * x, y - len, z + 0.003]), 0.0036 * scale));
          if (i % 2 === 0) {
            teeth.push(spike(add(h, [s * x * 0.75, yLow, z - 0.014]),
              add(h, [s * x * 0.75, yLow + len * 0.8, z - 0.012]), 0.0032 * scale));
          }
        });
      }
    };
    if (look === YOUNG) {
      // Uneven needles, top and bottom, all round the long mouth.
      needles([[0.01, 0.106, 0.017], [0.021, 0.09, 0.023], [0.028, 0.071, 0.012],
        [0.034, 0.052, 0.019], [0.039, 0.033, 0.01]], -0.028, -0.049, 1);
    } else if (look === JUVENILE) {
      // The last needles at the front, tusks pushing up behind them.
      needles([[0.012, 0.115, 0.012], [0.024, 0.104, 0.015]], -0.05, -0.064, 1.1);
      const k = tusk === 1 ? 1.25 : 1;
      for (const s of [-1, 1]) {
        const root = [s * 0.036, -0.07, 0.085];
        teeth.push(spike(add(h, root), add(h, [s * 0.043, -0.07 + 0.034 * k, 0.098]), 0.0085, 5));
      }
    } else {
      const k = tusk === 1 ? 1.3 : 0.85;
      for (const s of [-1, 1]) {
        const broken = tusk === 2 && s > 0 ? 0.45 : 1;
        const root = [s * 0.043, -0.082, 0.098];
        const tip = [s * (0.043 + 0.013 * k), -0.082 + 0.06 * k * broken, 0.098 + 0.02 * k * broken];
        teeth.push(spike(add(h, root), add(h, tip), 0.012 * Math.sqrt(k), 5));
        teeth.push(spike(add(h, [s * 0.018, -0.056, 0.128]), add(h, [s * 0.018, -0.072, 0.132]), 0.006));
      }
    }
    return mergeGeometries(teeth);
  });
}

function eyeGeometry(look) {
  return cachedGeometry(`race.troll.${look.id}.eyes`, () => {
    const face = FACE[look.id];
    return mergeGeometries([-1, 1].map((s) => ({
      geometry: new THREE.SphereGeometry(face.eyeR, 6, 5),
      matrix: partMatrix(...add(look.head, mirror(face.eye, s)))
    })));
  });
}

// Bony growths: spikes or plates down the spine, horn nubs on the brow.
// Null when the individual has none.
// part: 'spine' (spikes / plates down the back) or 'head' (the horns), kept as
// two meshes so a head cut takes the horns and leaves the spikes (gore).
function hornGeometry(look, spineKind, horns, part) {
  const spiked = spineKind === 1 || spineKind === 2;
  if (part === 'spine' ? !spiked : !horns) return null;
  return cachedGeometry(`race.troll.${look.id}.horn.${part}.${spineKind}.${horns ? 1 : 0}`, () => {
    const parts = [];
    if (part === 'spine') {
      const frames = spineFrames(look);
      const top = look === GROWN ? 0.065 : (look === JUVENILE ? 0.042 : 0.03);
      frames.forEach(({ p, n, t }, i) => {
        const len = top * (0.45 + 0.55 * Math.sin(Math.PI * (i + 1) / (frames.length + 1)));
        const base = add(p, [0, n[1] * 0.006, n[2] * 0.006]);
        const tip = add(base, [0, n[1] * len - t[1] * len * 0.45, n[2] * len - t[2] * len * 0.45]);
        parts.push(spineKind === 2
          ? spike(base, tip, len * 0.55, 4, 0.22)
          : spike(add(base, [0, -n[1] * 0.01, -n[2] * 0.01]), tip, 0.013 * look.limb, 5));
      });
    }
    if (part === 'head') {
      const h = look.head;
      const k = look === GROWN ? 1 : 0.7;
      for (const s of [-1, 1]) {
        parts.push(spike(add(h, [s * 0.045 * k, 0.058 * k, 0.045 * k]),
          add(h, [s * 0.07 * k, 0.105 * k, 0.01 * k]), 0.015 * k, 5));
      }
    }
    return mergeGeometries(parts);
  });
}

// Point on the top of the cranium above head-local (x, z).
function crown(look, x, z) {
  const { c, r } = look.cranium;
  const q = 1 - ((x - c[0]) / r[0]) ** 2 - ((z - c[2]) / r[2]) ** 2;
  return c[1] + r[1] * Math.sqrt(Math.max(0, q));
}

// Head hair (style) plus the hair ridge down the spine (spine kind 3).
// Null when bald and no ridge.
// part: 'head' (scalp hair) or 'ridge' (down the spine): two meshes for gore.
function hairGeometry(look, style, spineKind, part) {
  const ridge = part === 'ridge';
  if (ridge ? spineKind !== 3 : style === 0) return null;
  return cachedGeometry(`race.troll.${look.id}.hair.${part}.${style}.${spineKind === 3 ? 1 : 0}`, () => {
    const h = look.head;
    const strands = [];
    const at = (p) => add(h, p);
    if (!ridge && (style === 1 || style === 2 || style === 5)) {
      // Lank strands from the sides of the skull.
      const drop = style === 2 ? 0.14 : 0.07;
      for (const s of [-1, 1]) {
        for (const [x, y, z] of [[0.035, 0.088, -0.015], [0.058, 0.07, -0.05], [0.03, 0.075, -0.075],
          [0.012, 0.09, -0.045]]) {
          const bend = at([s * (x + 0.045), y - 0.03, z - 0.035]);
          strands.push(spike(bend, at([s * x, y, z]), 0.007));
          strands.push(spike(bend, at([s * (x + 0.055), y - 0.03 - drop, z - 0.05]), 0.007));
        }
      }
    }
    if (!ridge && style === 5) {
      // Chin wisps.
      for (const x of [-0.022, 0, 0.022]) {
        strands.push(spike(at([x, -0.088, 0.075]), at([x * 1.3, -0.16, 0.085]), 0.007));
      }
    }
    if (!ridge && style === 3) {
      // Crest: stiff tufts in a row down the middle of the skull.
      const k = look === GROWN ? 1 : 0.75;
      for (let i = 0; i < 7; i++) {
        const z = (0.07 - i * 0.027) * k;
        const root = at([0, crown(look, 0, z) - 0.012, z]);
        const len = (0.045 + 0.025 * Math.sin(Math.PI * (i + 0.5) / 7)) * k;
        strands.push(spike(root, add(root, [0, len * 0.75, -len * 0.65]), 0.012 * k, 5));
      }
    }
    if (!ridge && style === 4) {
      // Mane: from the back of the skull along the neck to the hump.
      for (const x of [-0.045, -0.018, 0.018, 0.045]) {
        const root = at([x, crown(look, x, -0.05) - 0.01, -0.05]);
        const mid = [x * 1.25, 0.945, 0.17];
        strands.push(spike(mid, root, 0.011));
        strands.push(spike(mid, [x * 1.5, 0.985, 0.0], 0.011));
      }
    }
    if (!ridge && style === 6) {
      // A tuft on the crown.
      for (const [x, z, lean] of [[0, 0.0, 0], [-0.018, -0.015, -1], [0.018, -0.015, 1],
        [-0.01, 0.018, -0.5], [0.01, 0.018, 0.5]]) {
        const root = at([x, crown(look, x, z) - 0.01, z]);
        strands.push(spike(root, add(root, [lean * 0.02, 0.05, -0.03]), 0.008));
      }
    }
    if (ridge) {
      // A ridge of coarse hair down the spine.
      const len = look === GROWN ? 0.055 : 0.04;
      for (const { p, n, t } of spineFrames(look)) {
        for (const x of [-0.012, 0.012]) {
          const root = add(p, [x, -n[1] * 0.006, -n[2] * 0.006]);
          strands.push(spike(root, add(root, [x * 0.8, n[1] * len * 0.55 - t[1] * len,
            n[2] * len * 0.55 - t[2] * len]), 0.009));
        }
      }
    }
    return mergeGeometries(strands);
  });
}

// ---------------------------------------------------------------------------
// team colour: rags and cords fitted onto the skin
// ---------------------------------------------------------------------------

// A cord lying on the skin: rays from `centre` in the plane of u and v, each
// walked in from outside until it meets the surface.
function fittedCord(sdf, centre, u, v, reach, radius, steps = 28) {
  const points = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const dir = [0, 1, 2].map((k) => u[k] * Math.cos(a) + v[k] * Math.sin(a));
    let r = reach;
    while (r > 0.015 && sdf(centre[0] + dir[0] * r, centre[1] + dir[1] * r, centre[2] + dir[2] * r) > radius * 0.5) {
      r -= 0.004;
    }
    points.push(new THREE.Vector3(centre[0] + dir[0] * r, centre[1] + dir[1] * r, centre[2] + dir[2] * r));
  }
  return { geometry: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), steps, radius, 5, true) };
}

// Torn cloth hanging from the waist: strips of uneven length.
function rags(entries, z, tilt, widths, top) {
  let x = -widths.reduce((sum, w) => sum + w[0], 0) / 2;
  for (const [w, len] of widths) {
    entries.push({
      geometry: new THREE.BoxGeometry(w * 0.92, len, 0.012),
      matrix: partMatrix(x + w / 2, top - len / 2, z + Math.abs(x + w / 2) * (z < -0.1 ? 0.2 : -0.2), tilt)
    });
    x += w;
  }
}

// Must stay the body's first mesh (the instancer's body origin).
function teamGeometry(look, build, female) {
  return cachedGeometry(`race.troll.${look.id}.team.${build}.${female ? 1 : 0}`, () => {
    const sdf = field(trunkShapes(look, build, female));
    const entries = [];
    const X = [1, 0, 0];
    const Z = [0, 0, 1];
    if (look === YOUNG) {
      // Owned like livestock: a rope collar and a scrap of cloth.
      const neck = [0, 0.808, 0.19];
      entries.push(fittedCord(sdf, neck, X, [0, 0.96, 0.27], 0.08, 0.009, 20));
      entries.push(fittedCord(sdf, [0, 0.565, -0.095], X, Z, 0.13, 0.009));
      rags(entries, -0.012, -0.12, [[0.03, 0.09], [0.035, 0.15], [0.025, 0.07]], 0.565);
    } else if (look === JUVENILE) {
      entries.push(fittedCord(sdf, [0, 0.578, -0.09], X, Z, 0.13, 0.011));
      rags(entries, 0.01, -0.1, [[0.03, 0.1], [0.04, 0.17], [0.03, 0.11]], 0.57);
      rags(entries, -0.168, 0.12, [[0.035, 0.09], [0.045, 0.14], [0.03, 0.1]], 0.57);
    } else {
      entries.push(fittedCord(sdf, [0, 0.585, -0.09], X, Z, 0.14, 0.013));
      entries.push(fittedCord(sdf, [0, 0.835, 0.03], [0.82, 0.57, 0], [0, -0.25, 0.97], 0.17, 0.01));
      rags(entries, 0.012, -0.1, [[0.03, 0.12], [0.045, 0.21], [0.03, 0.15], [0.02, 0.09]], 0.575);
      rags(entries, -0.185, 0.12, [[0.035, 0.1], [0.05, 0.18], [0.04, 0.13], [0.025, 0.08]], 0.575);
    }
    return mergeGeometries(entries);
  });
}

// ---------------------------------------------------------------------------
// legs
// ---------------------------------------------------------------------------

function thighShapes(r) {
  const mid = lerp([0, 0, 0], KNEE, 0.4);
  return [
    cone([0, 0, 0], mid, 0.042 * r, 0.047 * r, 0.02),
    cone(mid, KNEE, 0.047 * r, 0.024 * r, 0.02),
    ball(KNEE, 0.034 * r, 0.012)
  ];
}

function shinShapes(r) {
  const calf = lerp([0, 0, 0], HOCK, 0.32);
  const shapes = [
    ball([0, 0, 0], 0.03 * r, 0.012),
    cone([0, 0, 0], calf, 0.026 * r, 0.039 * r, 0.016),
    cone(calf, HOCK, 0.039 * r, 0.017 * r, 0.016),
    ball(add(HOCK, [0, 0, -0.008]), 0.026 * r, 0.01),
    cone(HOCK, ANKLE, 0.02 * r, 0.021 * r, 0.012),
    ball(add(ANKLE, [0, -0.004, 0.01]), [0.03 * r, 0.022, 0.035], 0.014)
  ];
  for (const f of TOES) {                                                 // three long toes
    shapes.push(cone(add(ANKLE, [f * 0.3, -0.008, 0.015]), [f, -0.34, -0.03 - Math.abs(f)],
      0.019 * r, 0.015 * r, 0.008));
  }
  return shapes;
}

// Dark toe claws, carrying a colour attribute so they merge into the shin
// (the skin material multiplies it: skin colour * 0.3).
function toeClaws(r) {
  return TOES.map((f) => {
    const tip = [f, -0.34, -0.03 - Math.abs(f)];
    const c = spike(add(tip, [0, 0.006, -0.01]), add(tip, [0, -0.012, 0.03 * r + 0.004]), 0.011 * r);
    const n = c.geometry.attributes.position.count;
    c.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.3), 3));
    return c;
  });
}

function addBentLegs(body, material, look, tier) {
  const paint = skinPaint(look, [0, 0.4, 0]);
  const opts = { facet: tier === 0 };
  const thigh = cachedGeometry(`race.troll.${look.id}.thigh.${tier}`, () =>
    sculpt(thighShapes(look.limb), BODY_CELL[tier] * 0.85, paint, opts));
  const shin = cachedGeometry(`race.troll.${look.id}.shin.${tier}`, () => {
    const g = sculpt(shinShapes(look.limb), BODY_CELL[tier] * 0.85, paint, opts);
    if (tier > 2) return g;
    const merged = mergeGeometries([{ geometry: g }, ...toeClaws(look.limb)]);
    g.dispose();
    return merged;
  });
  addLegs(body, material, thigh, shin);
  const u = body.userData;
  for (const [hip, knee, side] of [[u.legLeftPivot, u.legLeftKnee, -1], [u.legRightPivot, u.legRightKnee, 1]]) {
    hip.position.set(side * HIP_X, HIP_Y, HIP_Z);
    hip.userData.gait = 0.45;
    hip.children[0].position.set(0, 0, 0);
    knee.position.set(...KNEE);
    knee.children[0].position.set(0, 0, 0);
  }
}

// ---------------------------------------------------------------------------

// Far tier: a loincloth, a leaning back block with a forward head and broad
// shoulders, two bent leg strokes.
function createUltraTrollBody(color, skinHex, look) {
  const body = new THREE.Group();
  const teamMat = cachedMaterial(`ultraTroll.team.${color}`, () =>
    new THREE.MeshLambertMaterial({ color }));
  const skinMat = cachedMaterial(`ultraTroll.skin.${skinHex}`, () =>
    new THREE.MeshLambertMaterial({ color: skinHex }));
  body.add(new THREE.Mesh(cachedGeometry('ultraTroll.wrap', () => {
    const g = new THREE.BoxGeometry(0.2, 0.18, 0.18);
    g.translate(0, 0.52, -0.08);
    return g;
  }), teamMat));
  const stroke = (a, b, ra, rb) => {
    const s = spike(a, b, 1);
    s.geometry.dispose();
    s.geometry = new THREE.CylinderGeometry(rb, ra, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 4);
    return s;
  };
  const [sx, sy, sz] = look.shoulder;
  body.add(new THREE.Mesh(cachedGeometry(`ultraTroll.skin.v2.${look.id}`, () => mergeGeometries([
    stroke([0, 0.56, -0.1], [0, 0.88, 0.06], 0.07, 0.13 * look.limb),
    stroke([0, 0.85, 0.1], add(look.head, [0, 0, 0.1]), 0.07 * look.limb, 0.05),
    stroke([-sx - 0.03, sy - 0.02, sz], [sx + 0.03, sy - 0.02, sz], 0.06 * look.limb, 0.06 * look.limb)
  ])), skinMat));
  const legs = new THREE.Mesh(cachedGeometry(`ultraTroll.legs.${look.id}`, () => {
    const strokes = [];
    for (const x of [-HIP_X, HIP_X]) {
      strokes.push(stroke([x, 0.55, -0.08], [x, 0.36, 0.12], 0.045 * look.limb, 0.03 * look.limb));
      strokes.push(stroke([x, 0.36, 0.12], [x, 0.16, -0.11], 0.032 * look.limb, 0.022 * look.limb));
      strokes.push(stroke([x, 0.16, -0.11], [x, 0.0, -0.03], 0.024 * look.limb, 0.024 * look.limb));
    }
    return mergeGeometries(strokes);
  }), skinMat);
  legs.userData.noShadow = true;
  body.add(legs);
  body.userData.baseMaterial = teamMat;
  return body;
}

// Rolls one troll's body from the seeded roller (append new rolls only).
function rollIndividual(look, roll) {
  const v = {};
  v.skin = look.skin[roll(look.skin.length)];
  v.hairHex = HAIR[roll(HAIR.length)];
  v.hair = look.hair[roll(look.hair.length)];
  v.build = roll(look.builds);
  v.nose = roll(look.noses);
  v.ears = roll(look.ears);
  v.brow = look === GROWN ? roll(2) : 0;
  v.spine = look.spines[roll(look.spines.length)];
  v.tusk = roll(3);
  v.horns = look !== YOUNG && roll(5) === 0;
  v.female = look !== YOUNG && roll(2) === 0;
  // Posture: a small individual lean (forward/back hunch) and sway
  // (sideways lean), on top of the fixed hunch baked into the geometry.
  // Applied as a rigid rotation of the torso about the hip (see
  // createTrollBody), not a reshape, so it is cheap and uniform across ages.
  v.lean = (roll(7) - 3) * 0.028;   // ~-0.084..0.084 rad
  v.sway = (roll(7) - 3) * 0.022;   // ~-0.066..0.066 rad
  return v;
}

// roll(n): the caller's seeded roller. tier: SoldierMeshFactory LOD (0..4).
// age: 'grown' | 'juvenile' | 'young'.
export function createTrollBody(color, roll, tier = 1, age = 'grown') {
  const look = LOOKS[age] || GROWN;
  const v = rollIndividual(look, roll);
  if (tier === 4) return createUltraTrollBody(color, v.skin, look);

  const low = tier === 3;
  const body = new THREE.Group();

  // Team mesh stays a direct, unpivoted child of `body` at identity
  // position: the instancer's flicker audit (SoldierInstancer.js) assumes
  // the first mesh it ever sees on a body is at local (0,0,0).
  const teamMat = new THREE.MeshLambertMaterial({ color });
  body.add(new THREE.Mesh(teamGeometry(look, v.build, v.female), teamMat));

  // Skin, head and all spikes/hair/eyes/teeth sit in one subgroup, pivoted
  // at the hip (see rollIndividual's v.lean/v.sway), so each individual's
  // posture is one rigid rotation, not a reshape. Every torso part is
  // authored in absolute body-space, so each mesh is shifted by -PIVOT and
  // the group itself sits at +PIVOT: identity when lean/sway are 0, a bend
  // about the hip otherwise. Legs are NOT in this group - they keep their
  // own walk-cycle pivots and stay planted regardless of upper-body lean.
  const PIVOT = [0, HIP_Y, HIP_Z];
  const torso = new THREE.Group();
  torso.position.set(...PIVOT);
  torso.rotation.x = v.lean;
  torso.rotation.z = v.sway;
  torso.userData.goreFrame = true;   // gore: head parts inside it carry its lean
  body.add(torso);
  const unpivot = (mesh) => { mesh.position.set(-PIVOT[0], -PIVOT[1], -PIVOT[2]); return mesh; };

  const skinMat = new THREE.MeshLambertMaterial({ color: v.skin, vertexColors: true });
  torso.add(unpivot(new THREE.Mesh(skinGeometry(look, v.build, v.female, tier), skinMat)));
  const headMesh = unpivot(new THREE.Mesh(headGeometry(look, v, tier), skinMat));
  headMesh.userData.goreHead = true;
  torso.add(headMesh);
  // The trunk's neck points almost straight forward and ends just inside the
  // skull: the stump is its end, the severed head's cap sits against it.
  body.userData.goreNeck = {
    y: look.head[1] + 0.005, z: look.head[2] - 0.07,
    headY: look.head[1] + 0.005, headZ: look.head[2] - 0.075,
    r: 0.05 * look.limb, tilt: 1.75, frame: torso
  };
  addBentLegs(body, skinMat, look, tier);

  const flat = (key, hex) => cachedMaterial(`race.troll.${key}`, () =>
    new THREE.MeshLambertMaterial({ color: hex }));
  const detail = (geometry, material, onHead = false) => {
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.noShadow = true;
    if (onHead) mesh.userData.goreHead = true;
    torso.add(unpivot(mesh));
  };
  // Spikes, plates and hair change the outline: kept down to the low tier.
  detail(hornGeometry(look, v.spine, v.horns, 'spine'), flat('horn', 0x5e5646));
  detail(hornGeometry(look, v.spine, v.horns, 'head'), flat('horn', 0x5e5646), true);
  const hairMat = new THREE.MeshLambertMaterial({ color: v.hairHex });
  const scalp = hairGeometry(look, v.hair, v.spine, 'head');
  const ridge = hairGeometry(look, v.hair, v.spine, 'ridge');
  detail(scalp, hairMat, true);
  detail(ridge, hairMat);
  if (scalp || ridge) body.userData.hairMaterial = hairMat;
  if (!low) {
    detail(eyeGeometry(look), flat(`eye.${look.id}`, look === YOUNG ? 0x0c0806 : 0x2a1404), true);
    detail(teethGeometry(look, v.tusk), flat('tooth', 0xc9bd96), true);
  }

  body.userData.baseMaterial = teamMat;
  body.userData.skinMaterial = skinMat;
  body.userData.legMaterial = skinMat;
  return body;
}
