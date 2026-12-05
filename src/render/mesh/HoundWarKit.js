// ===== src/render/mesh/HoundWarKit.js =====
// Team gear for the goblin war hound: a dyed collar (always) plus two or three
// pieces picked from stripes, emblem, face paint, shoulder / back / haunch
// plates, helm and blanket. HOUND_KITS distinct outfits,
// picked from the soldier seed, independent of the coat roll. One extra merged
// mesh per hound; geometry cached per (tier, kit, team colour).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, paint } from './MeshMerge.js';
import { mountRng } from './MountParts.js';
import {
  stripe, plate, stud, box, emblem, dyeColor, pickPieces, EMBLEMS, METALS,
  BONE_PAINT, SOOT_PAINT, IRON, LEATHER, BONE_PLATE
} from './BeastWarPaint.js';
import { HOUND_SURFACE as SURF } from './HoundShape.js';

export const HOUND_KITS = 36;

// [piece, weight, is paint]
const PIECES = [
  ['stripes', 32, true], ['emblem', 30, true], ['face', 16, true], ['drape', 12, true],
  ['shoulder', 30, false], ['back', 18, false], ['haunch', 14, false], ['helm', 18, false]
];
const CLASH = [['drape', 'back'], ['drape', 'stripes'], ['helm', 'face']];

// The outfit of one kit index: identical at every tier.
function rollKit(k) {
  const r = mountRng(k, 29);
  const pick = (n) => Math.floor(r() * n);
  const chance = (p) => r() < p;
  const worn = pickPieces(r, PIECES, CLASH, 0.25);
  const haunchSide = chance(0.5) ? -1 : 1;
  return {
    shift: r() * 2 - 1,
    collar: pick(4),            // 0 studs, 1 spikes, 2 double, 3 wide with tag
    collarTrim: chance(0.5) ? BONE_PLATE : IRON,
    stripes: worn.has('stripes') ? pick(5) : -1,  // tiger, bands, spine, haunch rings, slashes
    stripeCount: 2 + pick(2),
    slant: (r() - 0.5) * 0.12,
    emblem: worn.has('emblem') ? (k * 3 + pick(3)) % EMBLEMS.length : -1,
    emblemAt: pick(2),          // 0 haunch, 1 shoulder
    emblemSide: pick(3),        // 0 left, 1 right, 2 both
    backing: chance(0.5) ? BONE_PAINT : SOOT_PAINT,
    face: worn.has('face') ? 1 + pick(3) : 0,     // 1 brow bar, 2 nose line, 3 cheek marks
    metal: METALS[pick(METALS.length)],
    shoulder: worn.has('shoulder') ? 1 + pick(3) : 0,  // 1 left, 2 right, 3 both
    dyedPlate: chance(0.4),     // a dye band or rim on the armour
    back: worn.has('back'),
    haunch: worn.has('haunch') ? haunchSide : 0,
    helm: worn.has('helm'),
    spikes: chance(0.35),
    drape: worn.has('drape')
  };
}

// Collar bands are skins round the neck, so they cannot float or gape.
function collar(list, k, dye, tier) {
  const band = (z0, z1, off, color) => plate(list, SURF, {
    z0, z1, t0: -Math.PI, t1: Math.PI, off, color, round: 0, nz: 1,
    nt: tier === 1 ? 18 : tier === 2 ? 11 : 8
  });
  if (tier === 4) {
    band(0.245, 0.320, 0.012, dye);
    return;
  }
  if (k.collar === 2) {
    band(0.240, 0.262, 0.010, dye);
    band(0.282, 0.304, 0.010, dye);
  } else {
    const wide = k.collar === 3 ? 0.032 : 0.022;
    band(0.275 - wide, 0.275 + wide, 0.009, dye);
    band(0.270, 0.280, 0.013, k.collar === 3 ? BONE_PAINT : LEATHER);
  }
  if (tier > 2) return;
  if (k.collar < 2) {
    const pointed = k.collar === 1;
    for (let i = 0; i < 8; i++) {
      const th = ((i + 0.5) / 8) * Math.PI * 2;
      stud(list, SURF, 0.262, th, 0.011, pointed ? 0.009 : 0.007, k.collarTrim, pointed);
    }
  } else {
    // Tag hanging from the throat.
    const y = SURF.axisY(0.285) - 0.070;
    box(list, 0.008, 0.026, 0.008, IRON, 0, y - 0.006, 0.287);
    box(list, 0.040, 0.044, 0.010, k.collarTrim, 0, y - 0.034, 0.292, -0.25, 0, 0);
    box(list, 0.020, 0.022, 0.014, dye, 0, y - 0.035, 0.293, -0.25, 0, 0);
  }
}

function stripes(list, surf, k, dye, off, seg) {
  const base = { off, color: dye, seg };
  const n = k.stripeCount;
  switch (k.stripes) {
    case 0: // tiger strokes down both flanks
      for (let i = 0; i < n; i++) {
        const z = 0.05 - i * (0.24 / n);
        for (const s of [-1, 1]) {
          stripe(list, surf, { ...base, z, width: 0.030, t0: s * 0.12, t1: s * (1.75 + (i % 2) * 0.3), slant: k.slant, taper: 0.9 });
        }
      }
      break;
    case 1: // bands right over the back
      for (let i = 0; i < n; i++) {
        stripe(list, surf, { ...base, z: -0.01 - i * 0.075, width: i === 0 ? 0.045 : 0.026, t0: -2.2, t1: 2.2, taper: 0.35 });
      }
      break;
    case 2: // two strokes along the spine, flanking the bristles
      for (const s of [-1, 1]) {
        for (let i = 0; i < 12; i++) {
          const z0 = -0.24 + i * 0.037;
          plate(list, surf, { z0, z1: z0 + 0.038, t0: s * 0.22 - 0.14, t1: s * 0.22 + 0.14, off, color: dye, round: 0, nz: 1, nt: 2 });
        }
        stripe(list, surf, { ...base, z: -0.08, width: 0.022, t0: s * 0.3, t1: s * 1.5, slant: -0.07 * k.stripeCount / 3, taper: 0.9 });
      }
      break;
    case 3: // rings round the haunch
      for (let i = 0; i < 2; i++) {
        stripe(list, surf, { ...base, z: -0.14 - i * 0.065, width: 0.028, t0: -2.7, t1: 2.7, taper: 0.2 });
      }
      break;
    case 4: // slanting slashes, one flank heavier than the other
      for (const s of [-1, 1]) {
        const m = s < 0 ? n : Math.max(1, n - 2);
        for (let i = 0; i < m; i++) {
          stripe(list, surf, { ...base, z: 0.06 - i * 0.06, width: 0.024, t0: s * 0.5, t1: s * 2.0, slant: 0.13, taper: 0.9 });
        }
      }
      break;
    default:
      break;
  }
}

function armour(list, k, dye, detailed) {
  const metal = k.metal;
  const rim = new THREE.Color(metal).multiplyScalar(0.6);
  const edge = k.dyedPlate ? dye : rim;
  for (const s of [-1, 1]) {
    const bit = s < 0 ? 1 : 2;
    if (!(k.shoulder & bit)) continue;
    plate(list, SURF, { z0: 0.065, z1: 0.185, t0: s * 0.85 - 0.45, t1: s * 0.85 + 0.45, off: 0.012, color: metal, rim, nz: 5, nt: 6 });
    if (k.dyedPlate) {
      plate(list, SURF, { z0: 0.108, z1: 0.130, t0: s * 0.85 - 0.46, t1: s * 0.85 + 0.46, off: 0.020, color: dye, round: 0, nz: 2, nt: 6 });
    }
    if (detailed) {
      for (const [z, t] of [[0.085, 0.60], [0.165, 0.60], [0.085, 1.10], [0.165, 1.10]]) {
        stud(list, SURF, z, s * t, 0.017, 0.007, BONE_PLATE, k.spikes && t < 0.8);
      }
    }
  }
  if (k.back) {
    plate(list, SURF, { z0: -0.085, z1: 0.045, t0: -0.85, t1: 0.85, off: 0.016, color: metal, rim: edge, nz: 5, nt: 8 });
    for (const s of [-1, 1]) {
      stripe(list, SURF, { z: -0.02, width: 0.018, t0: s * 0.8, t1: s * 2.7, off: 0.006, color: LEATHER, taper: 0, seg: 12 });
    }
    if (detailed) {
      for (const z of [-0.06, -0.02, 0.02]) stud(list, SURF, z, 0.35, 0.021, 0.009, BONE_PLATE, k.spikes);
    }
  }
  if (k.haunch) {
    const s = k.haunch;
    plate(list, SURF, { z0: -0.235, z1: -0.125, t0: s * 0.8 - 0.45, t1: s * 0.8 + 0.45, off: 0.012, color: metal, rim: edge });
    if (detailed) {
      for (const [z, t] of [[-0.215, 0.60], [-0.145, 0.60], [-0.215, 1.02], [-0.145, 1.02]]) {
        stud(list, SURF, z, s * t, 0.017, 0.006, metal === IRON ? BONE_PLATE : IRON, false);
      }
    }
  }
  if (k.drape) {
    // Ragged dyed blanket with a bone hem.
    plate(list, SURF, { z0: -0.095, z1: 0.040, t0: -1.65, t1: 1.65, off: 0.008, color: dye, rim: BONE_PAINT, round: 0.12, nz: 5, nt: 14 });
    stripe(list, SURF, { z: -0.075, width: 0.012, t0: -1.55, t1: 1.55, off: 0.014, color: BONE_PAINT, taper: 0 });
  }
  if (k.helm) {
    plate(list, SURF, { z0: 0.388, z1: 0.480, t0: -0.58, t1: 0.58, off: 0.011, color: metal, rim, nz: 5, nt: 6 });
    if (k.dyedPlate) {
      stripe(list, SURF, { z: 0.434, width: 0.086, t0: -0.11, t1: 0.11, off: 0.019, color: dye, taper: 0, seg: 4 });
    }
  }
}

function face(list, k, dye) {
  if (k.face === 1) {
    stripe(list, SURF, { z: 0.425, width: 0.028, t0: -1.8, t1: 1.8, off: 0.005, color: dye, taper: 0.4 });
  } else if (k.face === 2) {
    for (let i = 0; i < 5; i++) {
      stripe(list, SURF, { z: 0.465 + i * 0.028, width: 0.030, t0: -0.24, t1: 0.24, off: 0.005, color: dye, taper: 0, seg: 4 });
    }
  } else if (k.face === 3) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        stripe(list, SURF, { z: 0.385 + i * 0.032, width: 0.015, t0: s * 1.25, t1: s * 2.4, off: 0.005, color: dye, slant: 0.02, taper: 0.8, seg: 6 });
      }
    }
  }
}

function emblems(list, k, dye, step) {
  if (k.emblem < 0) return;
  const onShoulder = k.emblemAt === 1;
  const sides = k.emblemSide === 2 ? [-1, 1] : [k.emblemSide === 0 ? -1 : 1];
  for (const side of sides) {
    const armoured = onShoulder
      ? (k.shoulder & (side < 0 ? 1 : 2)) !== 0
      : k.haunch === side;
    emblem(list, SURF, k.emblem, {
      z: onShoulder ? 0.122 : -0.178,
      theta: armoured ? 0.84 : 1.30,
      size: armoured ? 0.034 : 0.050,
      radius: 0.10,
      side,
      off: armoured ? 0.022 : 0.007,
      step,
      color: dye,
      backing: k.backing
    });
  }
}

function buildGeometry(tier, index, teamColor) {
  const k = rollKit(index);
  const dye = dyeColor(teamColor, k.shift);
  const list = [];
  collar(list, k, dye, tier);
  stripes(list, SURF, k, dye, tier === 1 ? 0.005 : 0.007, tier === 1 ? 20 : tier === 2 ? 11 : 7);
  armour(list, k, dye, tier === 1);
  emblems(list, k, dye, tier === 1 ? 0.016 : tier === 2 ? 0.035 : 0.2);
  if (tier < 3) face(list, k, dye);
  return mergeColoredGeometries(list);
}

// Far tier: one collar band and one dyed saddle patch, enough to tell sides.
function buildUltraGeometry(index, teamColor) {
  const k = rollKit(index);
  const dye = dyeColor(teamColor, k.shift);
  const list = [];
  collar(list, k, dye, 4);
  const wide = k.drape ? 1.65 : 0.9;
  plate(list, SURF, { z0: -0.09, z1: 0.05, t0: -wide, t1: wide, off: 0.012, color: dye, round: 0, nz: 1, nt: 5 });
  return mergeColoredGeometries(list);
}

function kitIndex(seed) {
  return Math.floor(mountRng(seed, 17)() * HOUND_KITS);
}

// Adds the team gear mesh to a hound group built at `tier` (1..4). Tier 4 only
// shows the collar and, if worn, the blanket.
export function addHoundKit(group, tier, seed, teamColor) {
  if (teamColor === undefined || teamColor === null) return;
  const index = kitIndex(seed);
  const geo = cachedGeometry(`hound.kit.${tier}.${index}.${teamColor}`,
    () => (tier === 4 ? buildUltraGeometry(index, teamColor) : buildGeometry(tier, index, teamColor)));
  const mat = cachedMaterial('hound.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noShadow = true;
  group.add(mesh);
}
