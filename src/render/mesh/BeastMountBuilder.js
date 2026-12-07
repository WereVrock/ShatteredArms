// ===== src/render/mesh/BeastMountBuilder.js =====
// Reptilian boar hybrid mount for the Goblin Warlord's beast-riders.
// Internally called the "tuskbeast".
//
// LOW, BULKY, MONSTROUS. The mount's back sits at roughly hobgoblin waist
// height (world Y ~ 0.59), so the rider perches low and almost fights on
// foot — matching the "mounted but NOT cavalry" battlefield role of the
// hobgoblin retinue (see UnitClasses.isMounted).
//
// FOOTPRINT MATCHES THE HORSE (~0.92-0.96 nose-to-tail, unscaled), so the
// pick proxy, rider seat and shadow bound keep their tuned values.
//
// LOOK. Rounded volumes, countershaded flesh (dark back, pale belly),
// slanted brow ridges over glowing eyes, dark mouth line, curved two-segment
// tusks, short swept horns, cheek spikes, fangs, a spiked club tail and
// spinal plates seated on the real topline. Legs are jointed with splayed,
// clawed feet.
//
// INDIVIDUALITY. createBeastMount(seed) rolls a look from the soldier id (see
// rollBeastLook): one of 5 skin tones (eyes and jaw follow the tone) and one
// feature: plain, snapped left horn, snapped right horn, or oversized tusks.
// Geometry is cached per (skin, feature). BeastLodModels reuses BEAST_SKINS so
// the base colour matches at every LOD tier.
//
// INTERFACE CONTRACT (must match HorseBuilder.createHorseBase exactly):
//   group.userData.horseLegs     = { fl, fr, bl, br }  — leg pivots
//   group.userData.riderMountHeight = <world Y for the rider's seat>
//   group.scale = 1.4
// Leg geometry is authored pivot-relative (top at Y = 0, foot bottom at
// Y = -0.24), pivots at Y = 0.24 so feet touch the ground.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, partMatrix } from './MeshMerge.js';
import { facetModel } from './Facet.js';
import { colored, scaledMatrix, shadedPart, addTaper, mountRng, weightedIndex } from './MountParts.js';

const MOUNT_SCALE = 1.4;
// Body top at unscaled 0.42 -> world 0.588. Rider leg pivot (LEG_HIP_Y 0.30
// in rider-local) lands at rider origin + 0.30. 0.588 - 0.30 = 0.288, minus
// the standard ~0.038 sink -> 0.25.
const RIDER_MOUNT_HEIGHT = 0.25;

const HAS_CAPSULE = !!THREE.CapsuleGeometry;

// --- body layout (unscaled local units) ---------------------------------
const BODY_CENTER_Y = 0.24;      // barrel centre; top at 0.24 + 0.18 = 0.42
const BODY_CENTER_Z = 0.06;
const BODY_LENGTH   = 0.50;
const BODY_WIDTH    = 0.36;

const HAUNCH_Y = 0.22;
const HAUNCH_Z = -0.22;
const HAUNCH_W = 0.30;
const HAUNCH_D = 0.34;

const HEAD_Y = 0.35;
const HEAD_Z = 0.34;

const RIDGE_COUNT   = 7;
const RIDGE_FRONT_Z = 0.20;
const RIDGE_BACK_Z  = -0.26;

const LEG_TOP_Y = 0.24;

// --- palette ------------------------------------------------------------
const MOUTH_COLOR = 0x140806;
const NOSTRIL     = 0x0a0a08;
const BONE_COLOR  = 0xd8d0b0;   // tusks, horns, plates, spikes
const CLAW_COLOR  = 0xb8ad88;

// Skin tones. top/side/belly: countershaded flesh. dark: brow, nose pad,
// lower legs. foot, jaw, eye follow the tone. weight: relative frequency.
export const BEAST_SKINS = [
  { name: 'olive', weight: 30, top: 0x34341e, side: 0x4a4a2a, belly: 0x7a7248, dark: 0x2c2c1a, foot: 0x23231a, jaw: 0x6a623c, eye: 0xe0a818 },
  { name: 'swamp', weight: 20, top: 0x1e3a2a, side: 0x2c5238, belly: 0x6a8260, dark: 0x1a2e1e, foot: 0x14221a, jaw: 0x587050, eye: 0xd8e030 },
  { name: 'ruddy', weight: 20, top: 0x3a2412, side: 0x54341c, belly: 0x8a6a44, dark: 0x2a180c, foot: 0x1e120a, jaw: 0x7a5a38, eye: 0xe86a18 },
  { name: 'ashen', weight: 15, top: 0x3a3a38, side: 0x56564f, belly: 0x8a8878, dark: 0x2a2a28, foot: 0x1e1e1c, jaw: 0x76746a, eye: 0xe0a818 },
  { name: 'black', weight: 15, top: 0x161c14, side: 0x242c1e, belly: 0x4a5238, dark: 0x10140e, foot: 0x0c100a, jaw: 0x3e4630, eye: 0xd02818 }
];

// feature: 0 plain, 1 snapped left horn, 2 snapped right horn, 3 big tusks.
export function rollBeastLook(seed) {
  const r = mountRng(seed, 2);
  const skin = weightedIndex(r, BEAST_SKINS.map((s) => s.weight));
  const feature = weightedIndex(r, [45, 20, 20, 15]);
  return { skin, feature };
}

// Top-of-mount Y at a given Z, in the mount's local (unscaled) frame.
// The body is two capsules laid along Z (barrel + haunch). Returns the higher
// of the two samples (the visible surface). Used to seat the spinal plates.
// Exported so the LOD builders seat theirs the same way.
export function topSurfaceYAtZ(z) {
  const sampleCapsule = (centerY, centerZ, radius, cylHalfLen) => {
    const dz = z - centerZ;
    const clamped = Math.max(-cylHalfLen, Math.min(cylHalfLen, dz));
    const d = dz - clamped;
    const sq = radius * radius - d * d;
    return sq > 0 ? centerY + Math.sqrt(sq) : -Infinity;
  };
  const barrel = sampleCapsule(
    BODY_CENTER_Y, BODY_CENTER_Z,
    BODY_WIDTH / 2, (BODY_LENGTH - BODY_WIDTH) / 2
  );
  const haunch = sampleCapsule(
    HAUNCH_Y, HAUNCH_Z,
    HAUNCH_W / 2, (HAUNCH_D - HAUNCH_W) / 2
  );
  return Math.max(barrel, haunch);
}

export function createBeastMount(seed) {
  const group = new THREE.Group();
  const look = rollBeastLook(seed);
  const S = BEAST_SKINS[look.skin];

  const mat = cachedMaterial('beast.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));

  const bodyGeo = cachedGeometry(
    `beast.v3.body.${HAS_CAPSULE ? 'cap' : 'cyl'}.${look.skin}.${look.feature}`,
    () => {
      const e = [];
      const shade = (geo, m) => e.push(shadedPart(geo, m, S.top, S.side, S.belly));
      const part = (geo, hex, m) => e.push(colored(geo, hex, m));
      const sphere = () => new THREE.SphereGeometry(1, 10, 8);

      // --- torso -------------------------------------------------------
      const barrelGeo = HAS_CAPSULE
        ? new THREE.CapsuleGeometry(BODY_WIDTH / 2, BODY_LENGTH - BODY_WIDTH, 4, 10)
        : new THREE.CylinderGeometry(BODY_WIDTH / 2, BODY_WIDTH / 2, BODY_LENGTH, 10);
      const haunchGeo = HAS_CAPSULE
        ? new THREE.CapsuleGeometry(HAUNCH_W / 2, HAUNCH_D - HAUNCH_W, 4, 10)
        : new THREE.CylinderGeometry(HAUNCH_W / 2, HAUNCH_W / 2, HAUNCH_D, 10);
      shade(barrelGeo,
        partMatrix(0, BODY_CENTER_Y, BODY_CENTER_Z, Math.PI / 2, 0, 0));
      shade(haunchGeo,
        partMatrix(0, HAUNCH_Y, HAUNCH_Z, Math.PI / 2, 0, 0));
      // Brisket: heavy chest mass under the skull; below the barrel top.
      shade(sphere(), scaledMatrix(0, 0.20, 0.28, 0.15, 0.14, 0.13));

      // --- head --------------------------------------------------------
      shade(sphere(), scaledMatrix(0, HEAD_Y, HEAD_Z, 0.13, 0.10, 0.095));
      shade(new THREE.CylinderGeometry(0.058, 0.088, 0.17, 8),
        scaledMatrix(0, 0.285, 0.47, 1, 1, 0.8, Math.PI / 2 + 0.08, 0, 0));
      part(new THREE.SphereGeometry(1, 8, 6), S.dark,
        scaledMatrix(0, 0.28, 0.55, 0.065, 0.05, 0.035));
      part(new THREE.CylinderGeometry(0.04, 0.065, 0.17, 8), S.jaw,
        scaledMatrix(0, 0.175, 0.47, 1, 1, 0.6, Math.PI / 2 + 0.02, 0, 0));
      part(new THREE.BoxGeometry(0.14, 0.02, 0.17), MOUTH_COLOR,
        partMatrix(0, 0.214, 0.47));

      for (const side of [-1, 1]) {
        part(new THREE.BoxGeometry(0.095, 0.04, 0.09), S.dark,
          partMatrix(side * 0.065, 0.405, 0.385, 0.1, 0, side * 0.35));
        part(new THREE.BoxGeometry(0.045, 0.022, 0.03), S.eye,
          partMatrix(side * 0.07, 0.355, 0.405, 0, 0, side * 0.35));
        part(new THREE.BoxGeometry(0.02, 0.018, 0.016), NOSTRIL,
          partMatrix(side * 0.03, 0.295, 0.578));
      }

      // --- tail: thick tapering club, two segments, bone spikes ---------
      const tailMid = addTaper(e, [0, 0.23, -0.37], 0.12, 0.065, 0.045, 6, -2.05, 0, S.side);
      addTaper(e, tailMid, 0.10, 0.045, 0.008, 6, -2.5, 0, S.side);
      for (const s of [0.3, 0.75]) {
        addTaper(e,
          [0, 0.23 - 0.46 * 0.12 * s + 0.045, -0.37 - 0.89 * 0.12 * s],
          0.05, 0.018, 0.003, 4, -0.5, 0, BONE_COLOR);
      }

      // --- bone: horns, tusks, fangs, cheek spikes, spinal plates -------
      const tk = look.feature === 3 ? 1.4 : 1;   // oversized tusks
      for (const side of [-1, 1]) {
        const broken = (look.feature === 1 && side === -1)
                    || (look.feature === 2 && side === 1);

        // Horn root nub hides the join with the skull.
        part(new THREE.SphereGeometry(0.042, 6, 5), BONE_COLOR,
          partMatrix(side * 0.07, 0.41, 0.325));
        if (broken) {
          // Snapped horn: a blunt stub.
          addTaper(e, [side * 0.07, 0.395, 0.325], 0.035, 0.04, 0.033, 6,
            -0.45, -side * 0.35, BONE_COLOR);
        } else {
          const hornMid = addTaper(e, [side * 0.07, 0.395, 0.325], 0.07, 0.04, 0.03, 6,
            -0.45, -side * 0.35, BONE_COLOR);
          addTaper(e, hornMid, 0.06, 0.03, 0.004, 6, -0.15, side * 0.2, BONE_COLOR);
        }

        // Tusks: out and up from the lower jaw, curving back inward.
        const tuskMid = addTaper(e, [side * 0.07, 0.185, 0.50], 0.10 * tk, 0.034, 0.026, 6,
          0.25, -side * 0.75, BONE_COLOR);
        addTaper(e, tuskMid, 0.11 * tk, 0.026, 0.004, 6, 0.35, side * 0.45, BONE_COLOR);

        // Cheek spikes.
        addTaper(e, [side * 0.115, 0.33, 0.37], 0.07, 0.025, 0.003, 5,
          -0.5, -side * 1.2, BONE_COLOR);
        addTaper(e, [side * 0.105, 0.29, 0.40], 0.055, 0.02, 0.003, 5,
          -0.2, -side * 1.1, BONE_COLOR);

        // Fangs.
        for (let i = 0; i < 2; i++) {
          addTaper(e, [side * (0.04 + i * 0.02), 0.222, 0.54 - i * 0.04],
            0.055, 0.013, 0.002, 4, Math.PI, 0, BONE_COLOR);
        }
      }

      // Spinal plates: taller in the middle, each seated on the real topline.
      for (let i = 0; i < RIDGE_COUNT; i++) {
        const t = i / (RIDGE_COUNT - 1);
        const z = RIDGE_FRONT_Z + (RIDGE_BACK_Z - RIDGE_FRONT_Z) * t;
        const falloff = Math.sin((t * 0.8 + 0.1) * Math.PI);
        const h = 0.05 + 0.055 * falloff;
        const baseY = topSurfaceYAtZ(z) - 0.015;
        part(new THREE.ConeGeometry(0.03, h, 3), BONE_COLOR,
          partMatrix(0, baseY + h / 2, z, -0.15, 0, 0));
      }

      return mergeColoredGeometries(e);
    }
  );
  group.add(new THREE.Mesh(bodyGeo, mat));

  // --- four stubby jointed legs, each on a pivot (trot-cycle contract) ---
  const legGeo = cachedGeometry(`beast.v3.leg.${look.skin}`, () => {
    const e = [];
    e.push(colored(new THREE.CylinderGeometry(0.07, 0.055, 0.13, 6), S.side,
      partMatrix(0, -0.055, 0)));
    e.push(colored(new THREE.SphereGeometry(0.055, 6, 5), S.side,
      partMatrix(0, -0.12, 0)));
    e.push(colored(new THREE.CylinderGeometry(0.046, 0.04, 0.09, 6), S.dark,
      partMatrix(0, -0.165, 0)));
    e.push(colored(new THREE.CylinderGeometry(0.05, 0.062, 0.04, 6), S.foot,
      scaledMatrix(0, -0.22, 0.01, 1, 1, 1.3)));
    for (const cx of [-0.025, 0, 0.025]) {
      addTaper(e, [cx, -0.228, 0.045], 0.05, 0.014, 0.002, 4, 1.45, 0, CLAW_COLOR);
    }
    return mergeColoredGeometries(e);
  });

  const horseLegs = {};
  for (const lx of [-0.12, 0.12]) {
    for (const lz of [-0.20, 0.16]) {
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

  // Mounted-leg pose overrides, read every frame by SoldierView._applyWalkCycle.
  // The body shape these were tuned against is unchanged, so are the values.
  group.userData.riderThighOutRad     = 1.20;  // thigh splay (Z), rad
  group.userData.riderThighOutX       = 0.06;  // hip outward offset, world units
  group.userData.riderThighForwardZ   = 0.06;  // hip forward offset, world units
  group.userData.riderThighForwardRad = 0.40;  // thigh forward pitch (X), rad
  group.userData.riderShinBackRad     = 0.55;  // shin backward pitch (X), rad

  return group;
}

// Tier 0 (close-up): the same beast cut into flat facets (Facet.js).
export function createCloseupBeastMount(seed) {
  return facetModel(createBeastMount(seed));
}