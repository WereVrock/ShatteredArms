// ===== src/render/mesh/HoundBuilder.js =====
// Goblin war hound: a low, gaunt, hunched quadruped with a wedge skull, red
// glowing eyes, canines and a drooping whip tail. Used as a riderless mount
// for the goblinHound unit type (mountType: 'hound', bodyVariant
// 'riderlessBeast'), so the whole visual lives in this builder.
//
// SILHOUETTE
//   - Hunched: chest higher than haunch, shoulder blades standing proud of
//     the back, neck carrying the head low and forward.
//   - Gaunt: rib ridges on the flanks, hip bumps, thin legs.
//   - Wedge head: ellipsoid skull, tapered snout, pale lower jaw with a dark
//     mouth line, slanted brow ridges, laid-back ears.
//   - Glowing eyes (MeshBasicMaterial, a separate tiny mesh).
//   - Upper canines plus lower fangs; low dark bristles along the topline
//     (the old bone spikes were removed by request and stay removed).
//   - Three-segment drooping whip tail, jointed legs with clawed paws.
//
// INDIVIDUALITY. createHoundBase(seed) rolls a look from the soldier id (see
// rollHoundLook): one of 4 coats, one feature (plain, pale chest scar patch,
// torn left ear, flank scar) and an eye colour (red / orange / sick yellow).
// Body geometry is cached per (coat, feature); the eye mesh is shared and
// only its unlit material differs. BeastLodModels reuses HOUND_COATS and
// HOUND_EYES so the colours match at every LOD tier.
//
// INTERFACE CONTRACT (same as HorseBuilder / BeastMountBuilder):
//   group.userData.horseLegs = { fl, fr, bl, br }  — leg pivots
//   group.userData.riderMountHeight = 0.30 (unused: hounds are riderless)
//   group.scale = 1.4
// Leg geometry is authored pivot-relative (top at Y = 0, paw bottom at
// Y = -0.24), pivots at Y = 0.24 so the paws touch the ground.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, mergeColoredGeometries, partMatrix } from './MeshMerge.js';
import { colored, scaledMatrix, shadedPart, addTaper, mountRng, weightedIndex } from './MountParts.js';

const MOUNT_SCALE = 1.4;
const RIDER_MOUNT_HEIGHT = 0.30;
const HAS_CAPSULE = !!THREE.CapsuleGeometry;

// --- body layout (unscaled local units) ---------------------------------
const CHEST_Y = 0.26, CHEST_Z = 0.06, CHEST_RADIUS = 0.10, CHEST_CYL_LEN = 0.20;
const HAUNCH_Y = 0.24, HAUNCH_Z = -0.16, HAUNCH_RADIUS = 0.09, HAUNCH_CYL_LEN = 0.14;

const NECK_Y = 0.34, NECK_Z = 0.26, NECK_TILT_RAD = 0.9, NECK_LEN = 0.20;

const SKULL_Y = 0.40, SKULL_Z = 0.40;
const SNOUT_Y = SKULL_Y - 0.035, SNOUT_Z = SKULL_Z + 0.12;

const LEG_TOP_Y = 0.24;

// --- palette ------------------------------------------------------------
const DARK_COLOR  = 0x080606;
const BONE_COLOR  = 0xd8d0b0;
const CLAW_COLOR  = 0xb8ad88;
const SCAR_COLOR  = 0xb89888;   // pale scar tissue (chest patch, flank scar)

// Coats. top/side/belly: countershaded body. rib: rib ridges. jaw: lower jaw.
// bristle: topline tufts. paw: lower legs and paws.
export const HOUND_COATS = [
  { name: 'blood', weight: 40, top: 0x350a0a, side: 0x4a1010, belly: 0x6e2a22, rib: 0x5e1e18, jaw: 0x5a1c18, bristle: 0x1a0606, paw: 0x1c0808 },
  { name: 'ember', weight: 20, top: 0x1a0606, side: 0x2a0c0a, belly: 0x4a1c18, rib: 0x3a1410, jaw: 0x3a1210, bristle: 0x0c0404, paw: 0x0e0404 },
  { name: 'rust',  weight: 20, top: 0x4a2410, side: 0x62301a, belly: 0x8a5236, rib: 0x7a4028, jaw: 0x6a3a26, bristle: 0x2a1408, paw: 0x2a1408 },
  { name: 'ashen', weight: 20, top: 0x40302c, side: 0x58443e, belly: 0x7e6a60, rib: 0x6a544c, jaw: 0x6a554c, bristle: 0x241a18, paw: 0x241a18 }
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

// Top-of-back Y at a given Z (local, unscaled): the higher of the chest and
// haunch capsules. Seats the bristles on the real topline.
function topY(z) {
  const sample = (cy, cz, r, half) => {
    const dz = z - cz;
    const d = dz - Math.max(-half, Math.min(half, dz));
    const sq = r * r - d * d;
    return sq > 0 ? cy + Math.sqrt(sq) : -Infinity;
  };
  return Math.max(
    sample(CHEST_Y, CHEST_Z, CHEST_RADIUS, CHEST_CYL_LEN / 2),
    sample(HAUNCH_Y, HAUNCH_Z, HAUNCH_RADIUS, HAUNCH_CYL_LEN / 2)
  );
}

export function createHoundBase(seed) {
  const group = new THREE.Group();
  const look = rollHoundLook(seed);
  const H = HOUND_COATS[look.coat];

  const mat = cachedMaterial('hound.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  // Eyes: unlit so they read as a faint glow even in the darkest biome.
  const eyeMat = cachedMaterial(`hound.eyeMat.${look.eye}`, () =>
    new THREE.MeshBasicMaterial({ color: HOUND_EYES[look.eye] }));

  const bodyGeo = cachedGeometry(
    `hound.v3.body.${HAS_CAPSULE ? 'cap' : 'cyl'}.${look.coat}.${look.feature}`,
    () => {
      const e = [];
      const shade = (geo, m) => e.push(shadedPart(geo, m, H.top, H.side, H.belly));
      const part = (geo, hex, m) => e.push(colored(geo, hex, m));
      const sphere = (w = 8, h = 6) => new THREE.SphereGeometry(1, w, h);

      // --- torso -------------------------------------------------------
      const chestGeo = HAS_CAPSULE
        ? new THREE.CapsuleGeometry(CHEST_RADIUS, CHEST_CYL_LEN, 4, 8)
        : new THREE.CylinderGeometry(CHEST_RADIUS, CHEST_RADIUS, CHEST_CYL_LEN + CHEST_RADIUS * 2, 8);
      const haunchGeo = HAS_CAPSULE
        ? new THREE.CapsuleGeometry(HAUNCH_RADIUS, HAUNCH_CYL_LEN, 4, 8)
        : new THREE.CylinderGeometry(HAUNCH_RADIUS, HAUNCH_RADIUS, HAUNCH_CYL_LEN + HAUNCH_RADIUS * 2, 8);
      shade(chestGeo, partMatrix(0, CHEST_Y, CHEST_Z, Math.PI / 2, 0, 0));
      shade(haunchGeo, partMatrix(0, HAUNCH_Y, HAUNCH_Z, Math.PI / 2, 0, 0));

      shade(new THREE.CylinderGeometry(0.06, 0.10, NECK_LEN, 8),
        partMatrix(0, NECK_Y, NECK_Z, NECK_TILT_RAD, 0, 0));

      for (const side of [-1, 1]) {
        // Shoulder blades standing proud of the back: the hunch.
        shade(sphere(), scaledMatrix(side * 0.055, 0.345, 0.11, 0.045, 0.05, 0.07, 0, 0, side * 0.2));
        // Hip bumps.
        shade(sphere(), scaledMatrix(side * 0.06, 0.295, -0.16, 0.04, 0.05, 0.06));
        // Rib ridges on the flanks: the gaunt read.
        for (let i = 0; i < 4; i++) {
          part(sphere(5, 4), H.rib,
            scaledMatrix(side * 0.094, 0.255, i * 0.045, 0.012, 0.055, 0.02, 0, 0, side * 0.12));
        }
      }

      // Individual marks (detailed tier only).
      if (look.feature === 1) {
        // Pale scar patch on the front of the chest.
        part(sphere(6, 5), SCAR_COLOR, scaledMatrix(0, 0.225, 0.235, 0.06, 0.055, 0.03));
      } else if (look.feature === 3) {
        // Long scar across the left flank.
        part(sphere(5, 4), SCAR_COLOR,
          scaledMatrix(-0.099, 0.27, 0.04, 0.008, 0.012, 0.075, 0.5, 0, -0.1));
      }

      // --- head --------------------------------------------------------
      shade(sphere(), scaledMatrix(0, SKULL_Y, SKULL_Z, 0.08, 0.062, 0.09));
      shade(new THREE.CylinderGeometry(0.03, 0.05, 0.16, 7),
        scaledMatrix(0, SNOUT_Y, SNOUT_Z, 1, 1, 0.75, Math.PI / 2 + 0.12, 0, 0));
      part(sphere(6, 5), DARK_COLOR, scaledMatrix(0, SNOUT_Y - 0.01, SNOUT_Z + 0.08, 0.032, 0.024, 0.02));
      part(new THREE.CylinderGeometry(0.02, 0.035, 0.14, 6), H.jaw,
        scaledMatrix(0, 0.31, SNOUT_Z - 0.01, 1, 1, 0.6, Math.PI / 2 + 0.03, 0, 0));
      part(new THREE.BoxGeometry(0.085, 0.012, 0.15), DARK_COLOR, partMatrix(0, 0.332, SNOUT_Z));

      for (const side of [-1, 1]) {
        part(new THREE.BoxGeometry(0.07, 0.025, 0.05), DARK_COLOR,
          partMatrix(side * 0.04, SKULL_Y + 0.035, SKULL_Z + 0.03, 0, 0, side * 0.3));
        part(new THREE.BoxGeometry(0.035, 0.028, 0.02), DARK_COLOR,
          partMatrix(side * 0.045, SKULL_Y + 0.015, SKULL_Z + 0.062));
        part(new THREE.BoxGeometry(0.014, 0.012, 0.012), DARK_COLOR,
          partMatrix(side * 0.018, SNOUT_Y + 0.012, SNOUT_Z + 0.098));
        // Ears: laid back and out. A torn ear is short and blunt.
        if (look.feature === 2 && side === -1) {
          addTaper(e, [side * 0.05, 0.445, 0.37], 0.045, 0.026, 0.013, 4,
            -1.0, -side * 0.4, DARK_COLOR);
        } else {
          addTaper(e, [side * 0.05, 0.445, 0.37], 0.09, 0.026, 0.004, 4,
            -1.0, -side * 0.4, DARK_COLOR);
        }
        // Upper canines: big outer, small inner. Lower fang pointing up.
        addTaper(e, [side * 0.03, SNOUT_Y - 0.037, SNOUT_Z + 0.05], 0.05, 0.011, 0.002, 4, Math.PI, 0, BONE_COLOR);
        addTaper(e, [side * 0.015, SNOUT_Y - 0.037, SNOUT_Z + 0.06], 0.03, 0.008, 0.002, 4, Math.PI, 0, BONE_COLOR);
        addTaper(e, [side * 0.028, 0.31, SNOUT_Z + 0.05], 0.04, 0.010, 0.002, 4, 0, 0, BONE_COLOR);
      }

      // --- bristles: low dark tufts along the topline -------------------
      const BRISTLES = 7;
      for (let i = 0; i < BRISTLES; i++) {
        const z = 0.18 - i * 0.07;
        const h = 0.03 + 0.012 * Math.sin((i / (BRISTLES - 1)) * Math.PI);
        part(new THREE.ConeGeometry(0.014, h, 3), H.bristle,
          partMatrix(0, topY(z) - 0.012 + h / 2, z, -0.25, 0, 0));
      }

      // --- tail: three-segment drooping whip ---------------------------
      const t1 = addTaper(e, [0, 0.235, -0.30], 0.12, 0.04, 0.026, 5, -1.9, 0, H.side);
      const t2 = addTaper(e, t1, 0.11, 0.026, 0.014, 5, -2.4, 0, H.side);
      addTaper(e, t2, 0.09, 0.014, 0.003, 4, -2.7, 0, H.side);

      return mergeColoredGeometries(e);
    }
  );
  group.add(new THREE.Mesh(bodyGeo, mat));

  // --- glowing eyes: tiny spheres half-buried in the sockets -------------
  const eyeGeo = cachedGeometry('hound.v2.eyeGeo', () =>
    mergeGeometries([
      { geometry: new THREE.SphereGeometry(0.014, 5, 4),
        matrix: partMatrix(-0.047, SKULL_Y + 0.015, SKULL_Z + 0.072) },
      { geometry: new THREE.SphereGeometry(0.014, 5, 4),
        matrix: partMatrix(0.047, SKULL_Y + 0.015, SKULL_Z + 0.072) }
    ])
  );
  group.add(new THREE.Mesh(eyeGeo, eyeMat));

  // --- four jointed legs, each on a pivot (trot-cycle contract) ---------
  const legGeo = cachedGeometry(`hound.v3.leg.${look.coat}`, () => {
    const e = [];
    e.push(colored(new THREE.CylinderGeometry(0.034, 0.024, 0.11, 5), H.side,
      partMatrix(0, -0.05, 0)));
    e.push(colored(new THREE.SphereGeometry(0.026, 6, 4), H.side,
      partMatrix(0, -0.11, 0)));
    e.push(colored(new THREE.CylinderGeometry(0.02, 0.016, 0.09, 5), H.paw,
      partMatrix(0, -0.16, 0)));
    e.push(colored(new THREE.SphereGeometry(1, 6, 4), H.paw,
      scaledMatrix(0, -0.224, 0.012, 0.026, 0.016, 0.034)));
    for (const cx of [-0.01, 0, 0.01]) {
      addTaper(e, [cx, -0.228, 0.04], 0.03, 0.006, 0.001, 4, 1.5, 0, CLAW_COLOR);
    }
    return mergeColoredGeometries(e);
  });

  const horseLegs = {};
  for (const lx of [-0.075, 0.075]) {
    for (const lz of [-0.16, 0.12]) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, LEG_TOP_Y, lz);
      pivot.add(new THREE.Mesh(legGeo, mat));
      group.add(pivot);

      const end = lz > 0 ? 'f' : 'b';
      const side = lx < 0 ? 'l' : 'r';
      horseLegs[end + side] = pivot;
    }
  }
  group.userData.horseLegs = horseLegs;

  group.scale.setScalar(MOUNT_SCALE);
  group.userData.riderMountHeight = RIDER_MOUNT_HEIGHT;

  return group;
}