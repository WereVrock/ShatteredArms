// ===== src/render/mesh/ChargobWarKit.js =====
// Team gear for the Chargob beast: a dyed collar (always) plus two or three
// pieces picked from stripes, emblem, face paint, shoulder / haunch plates,
// saddle lames, war cloth and helm.
// CHARGOB_KITS outfits, picked from the soldier seed independently of the body
// variant; the builder fits them to that variant's body surface.
import * as THREE from 'three';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { mountRng } from './MountParts.js';
import {
  stripe, plate, stud, emblem, dyeColor, pickPieces, EMBLEMS, METALS,
  BONE_PAINT, SOOT_PAINT, IRON, LEATHER, BONE_PLATE
} from './BeastWarPaint.js';

export const CHARGOB_KITS = 48;

export function chargobKitIndex(seed) {
  return Math.floor(mountRng(seed, 23)() * CHARGOB_KITS);
}

// [piece, weight, is paint]
const PIECES = [
  ['stripes', 32, true], ['emblem', 30, true], ['face', 16, true], ['cloth', 14, true],
  ['shoulder', 30, false], ['haunch', 18, false], ['lames', 16, false], ['helm', 18, false]
];
const CLASH = [['cloth', 'lames'], ['cloth', 'stripes']];

function rollKit(k) {
  const r = mountRng(k, 41);
  const pick = (n) => Math.floor(r() * n);
  const chance = (p) => r() < p;
  const worn = pickPieces(r, PIECES, CLASH, 0.3);
  return {
    shift: r() * 2 - 1,
    collar: pick(4),            // 0 studded, 1 spiked, 2 double, 3 wide with tags
    trim: chance(0.5) ? BONE_PLATE : IRON,
    stripes: worn.has('stripes') ? pick(6) : -1,  // tiger, bands, spine, haunch rings, chevrons, slashes
    stripeCount: 2 + pick(2),
    slant: (r() - 0.5) * 0.3,
    emblem: worn.has('emblem') ? (k * 3 + pick(3)) % EMBLEMS.length : -1,
    emblem2: pick(EMBLEMS.length),
    emblemAt: pick(2),          // 0 haunch, 1 shoulder
    emblemSide: pick(3),        // 0 left, 1 right, 2 both
    backing: chance(0.55) ? BONE_PAINT : SOOT_PAINT,
    face: worn.has('face') ? 1 + pick(4) : 0,     // eye band, nose line, cheek bars, forehead sign
    metal: METALS[pick(METALS.length)],
    metal2: METALS[pick(METALS.length)],
    shoulder: worn.has('shoulder') ? 1 + pick(3) : 0,  // 1 left, 2 right, 3 both
    haunch: worn.has('haunch') ? 1 + pick(2) : 0,      // 1 left, 2 right
    saddle: worn.has('lames') ? 1 : worn.has('cloth') ? 2 : 0,
    dyedPlate: chance(0.4),     // a dye band or rim on the armour
    helm: worn.has('helm'),
    spikes: chance(0.4)
  };
}

function collar(list, k, dye, detail) {
  const base = partMatrix(0, 0.60, 0.62, 0.4, 0, 0);
  const radial = detail.collar ? 18 : detail.kitCoarse ? 7 : 10;
  const ring = (tube, color, shift) => {
    const g = new THREE.TorusGeometry(0.255, tube, detail.kitCoarse ? 3 : 6, radial);
    g.scale(0.93, 1.02, 1);
    const m = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, shift));
    list.push({ geometry: paint(g, color), matrix: m });
  };
  if (k.collar === 2) {
    ring(0.030, dye, -0.048);
    ring(0.030, dye, 0.038);
  } else {
    const g = new THREE.CylinderGeometry(0.272, 0.272, k.collar === 3 ? 0.15 : 0.105, radial, 1, true);
    g.rotateX(Math.PI / 2);
    g.scale(0.93, 1.02, 1);
    list.push({ geometry: paint(g, dye), matrix: base });
    const half = k.collar === 3 ? 0.075 : 0.052;
    ring(0.013, LEATHER, half);
    ring(0.013, LEATHER, -half);
  }
  if (!detail.eyes) return;
  const around = (count, skip, build) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      if (skip && Math.sin(a) < -0.85) continue;
      const m = base.clone()
        .multiply(new THREE.Matrix4().makeTranslation(0.265 * 0.93 * Math.cos(a), 0.265 * 1.02 * Math.sin(a), 0))
        .multiply(new THREE.Matrix4().makeRotationZ(a - Math.PI / 2));
      build(m);
    }
  };
  if (k.collar === 1) {
    around(9, true, (m) => list.push({
      geometry: paint(new THREE.ConeGeometry(0.028, 0.115, 4), k.trim),
      matrix: m.multiply(new THREE.Matrix4().makeTranslation(0, 0.065, 0))
    }));
  } else if (k.collar !== 2) {
    around(11, true, (m) => list.push({
      geometry: paint(new THREE.SphereGeometry(0.021, 5, 4), k.trim),
      matrix: m.multiply(new THREE.Matrix4().makeTranslation(0, 0.016, 0))
    }));
  }
  if (k.collar === 3) {
    // Two dyed rags knotted to the sides.
    for (const s of [-1, 1]) {
      const g = new THREE.ConeGeometry(0.06, 0.20, 3);
      g.rotateX(Math.PI);
      g.scale(0.3, 1, 1);
      list.push({ geometry: paint(g, dye), matrix: partMatrix(s * 0.275, 0.45, 0.57, -0.25, 0, s * 0.12) });
    }
  }
  // Leash ring.
  list.push({
    geometry: paint(new THREE.TorusGeometry(0.045, 0.012, 5, 10), IRON),
    matrix: partMatrix(0, 0.315, 0.67, 0, Math.PI / 2, 0)
  });
}

function stripes(list, surf, k, dye, off, seg) {
  const base = { off, color: dye, seg };
  const n = k.stripeCount;
  switch (k.stripes) {
    case 0: // tiger strokes
      for (let i = 0; i < n; i++) {
        const z = 0.18 - i * (0.58 / n);
        for (const s of [-1, 1]) {
          stripe(list, surf, { ...base, z, width: 0.085, t0: s * 0.15, t1: s * (1.7 + (i % 2) * 0.3), slant: k.slant, taper: 0.9 });
        }
      }
      break;
    case 1: // girth bands right over the back
      for (let i = 0; i < n; i++) {
        stripe(list, surf, { ...base, z: 0.10 - i * 0.19, width: i === 0 ? 0.12 : 0.07, t0: -2.35, t1: 2.35, taper: 0.3 });
      }
      break;
    case 2: // twin spine lines with side licks
      for (const s of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const z0 = -0.46 + i * 0.1;
          plate(list, surf, { z0, z1: z0 + 0.102, t0: s * 0.30 - 0.11, t1: s * 0.30 + 0.11, off, color: dye, round: 0, nz: 2, nt: 2 });
        }
        for (let i = 0; i < n; i++) {
          stripe(list, surf, { ...base, z: 0.16 - i * 0.18, width: 0.06, t0: s * 0.38, t1: s * 1.45, slant: -0.16, taper: 0.95 });
        }
      }
      break;
    case 3: // rings round the haunch
      for (let i = 0; i < Math.min(n, 3); i++) {
        stripe(list, surf, { ...base, z: -0.27 - i * 0.115, width: 0.058, t0: -2.7, t1: 2.7, taper: 0.15 });
      }
      break;
    case 4: // chevrons along the back, pointing forward
      for (let i = 0; i < n; i++) {
        const z = 0.12 - i * 0.18;
        for (const s of [-1, 1]) {
          stripe(list, surf, { ...base, z, width: 0.07, t0: 0, t1: s * 1.6, slant: -0.20, taper: 0.55 });
        }
      }
      break;
    default: // lopsided slashes
      for (const s of [-1, 1]) {
        const m = s < 0 ? n : 2;
        for (let i = 0; i < m; i++) {
          stripe(list, surf, { ...base, z: 0.14 - i * 0.14, width: 0.065, t0: s * 0.45, t1: s * 2.05, slant: 0.34, taper: 0.92 });
        }
      }
      break;
  }
}

function armour(list, surf, k, dye, detail) {
  const rimOf = (c) => new THREE.Color(c).multiplyScalar(0.6);
  const rivets = (zs, ts, off, r) => {
    if (!detail.eyes) return;
    for (const z of zs) for (const t of ts) stud(list, surf, z, t, off, r, BONE_PLATE, false);
  };
  for (const s of [-1, 1]) {
    const bit = s < 0 ? 1 : 2;
    if (k.shoulder & bit) {
      plate(list, surf, { z0: 0.15, z1: 0.45, t0: s * 0.95 - 0.42, t1: s * 0.95 + 0.42, off: 0.035, color: k.metal, rim: rimOf(k.metal) });
      if (k.dyedPlate) {
        plate(list, surf, { z0: 0.37, z1: 0.43, t0: s * 0.95 - 0.40, t1: s * 0.95 + 0.40, off: 0.058, color: dye, round: 0.05, nz: 2, nt: 6 });
      }
      rivets([0.19, 0.34], [s * 0.66, s * 1.24], 0.050, 0.019);
      if (k.spikes && detail.eyes) {
        for (const z of [0.21, 0.31, 0.40]) stud(list, surf, z, s * 0.62, 0.048, 0.025, BONE_PLATE, true);
      }
    }
    if (k.haunch === bit) {
      plate(list, surf, { z0: -0.50, z1: -0.24, t0: s * 0.90 - 0.45, t1: s * 0.90 + 0.45, off: 0.032, color: k.metal2, rim: k.dyedPlate ? dye : rimOf(k.metal2) });
      rivets([-0.45, -0.29], [s * 0.60, s * 1.20], 0.044, 0.018);
    }
  }
  if (k.saddle === 1) {
    // Overlapping lames along the back, every other one dyed.
    for (let i = 0; i < 3; i++) {
      const z0 = -0.20 + i * 0.105;
      plate(list, surf, {
        z0, z1: z0 + 0.12, t0: -0.80, t1: 0.80, off: 0.030 + i * 0.008,
        color: i === 1 && k.dyedPlate ? dye : k.metal, rim: rimOf(k.metal), round: 0.12, nz: 3, nt: 8
      });
    }
  } else if (k.saddle === 2) {
    // War cloth hanging down both flanks, bone hem and a dark girth strap.
    plate(list, surf, { z0: -0.22, z1: 0.10, t0: -1.70, t1: 1.70, off: 0.022, color: dye, rim: BONE_PAINT, round: 0.10, nz: 6, nt: 18 });
    for (const z of [-0.185, 0.065]) {
      stripe(list, surf, { z, width: 0.028, t0: -1.58, t1: 1.58, off: 0.040, color: BONE_PAINT, taper: 0 });
    }
    stripe(list, surf, { z: -0.06, width: 0.045, t0: 1.6, t1: Math.PI * 2 - 1.6, off: 0.016, color: LEATHER, taper: 0 });
    if (detail.eyes) {
      for (const s of [-1, 1]) {
        emblem(list, surf, k.emblem2, { z: -0.06, theta: 1.10, size: 0.085, radius: 0.31, side: s, off: 0.047, step: 0.05, color: SOOT_PAINT });
      }
    }
  }
  if (k.helm) {
    plate(list, surf, { z0: 0.84, z1: 1.08, t0: -0.55, t1: 0.55, off: 0.045, color: k.metal2, rim: rimOf(k.metal2), round: 0.35 });
    if (k.dyedPlate) {
      plate(list, surf, { z0: 0.86, z1: 1.07, t0: -0.11, t1: 0.11, off: 0.072, color: dye, round: 0, nz: 5, nt: 3 });
    }
    rivets([0.89, 1.02], [-0.38, 0.38], 0.062, 0.016);
  }
}

function face(list, surf, k, dye) {
  const base = { off: 0.014, color: dye, seg: 12 };
  if (k.face === 1) {
    stripe(list, surf, { ...base, z: 0.90, width: 0.075, t0: -2.0, t1: 2.0, taper: 0.35 });
  } else if (k.face === 2) {
    if (!k.helm) {
      for (let i = 0; i < 6; i++) {
        stripe(list, surf, { ...base, z: 0.80 + i * 0.085, width: 0.090, t0: -0.20, t1: 0.20, taper: 0, seg: 4 });
      }
    }
  } else if (k.face === 3) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        stripe(list, surf, { ...base, z: 0.98 + i * 0.065, width: 0.034, t0: s * 0.95, t1: s * 2.1, slant: 0.05, taper: 0.8 });
      }
    }
  } else if (k.face === 4) {
    for (const s of [-1, 1]) {
      stripe(list, surf, { ...base, z: 0.88, width: 0.05, t0: 0, t1: s * 0.85, slant: -0.16, taper: 0.5 });
      stripe(list, surf, { ...base, z: 0.78, width: 0.04, t0: 0, t1: s * 0.85, slant: -0.16, taper: 0.5 });
    }
  }
}

function emblems(list, surf, k, dye, step) {
  if (k.emblem < 0) return;
  const onShoulder = k.emblemAt === 1;
  const sides = k.emblemSide === 2 ? [-1, 1] : [k.emblemSide === 0 ? -1 : 1];
  for (const side of sides) {
    const bit = side < 0 ? 1 : 2;
    const armoured = onShoulder ? (k.shoulder & bit) !== 0 : k.haunch === bit;
    emblem(list, surf, k.emblem, {
      z: onShoulder ? (armoured ? 0.27 : 0.30) : -0.35,
      theta: armoured ? 0.95 : 1.28,
      size: armoured ? 0.082 : 0.135,
      radius: 0.33,
      side,
      off: armoured ? 0.062 : 0.020,
      step,
      color: dye,
      backing: k.backing
    });
  }
}

// `surfFor(plateOn)` is the body surface of the variant; `detail` is the tier
// profile of ChargobBeastBuilder.
export function buildChargobKitGeometry(detail, surf, index, teamColor) {
  const k = rollKit(index);
  const dye = dyeColor(teamColor, k.shift);
  const list = [];
  const far = !detail.eyes;
  collar(list, k, dye, detail);
  // Low-poly bodies sit further inside the true curve, so less lift is needed.
  const off = far ? 0.004 : 0.012;
  stripes(list, surf, k, dye, off, detail.collar ? 22 : far ? 8 : 14);
  armour(list, surf, k, dye, detail);
  emblems(list, surf, k, dye, detail.collar ? 0.04 : far ? 0.2 : 0.09);
  if (!far) face(list, surf, k, dye);
  return mergeColoredGeometries(list);
}
