// ===== src/render/mesh/HorseBuilder.js =====
// Horse mount: sculpted two-part torso, arched neck with a tufted mane, a
// proper head (cranium, jaw, tapered muzzle, eyes, nostrils, ears, forelock),
// flowing tail, and four jointed legs with dark lower legs and hooves.
// Scaled up 1.4x so the rider sits on something substantial.
//
// INDIVIDUALITY. createHorseBase(seed) rolls a look from the soldier id (see
// rollHorseLook): coat colour (6), blaze, mane/tail style (2) and a white sock
// on each leg independently. Geometry is cached per distinct look, so the
// number of GPU buffers is bounded (6 coats x blaze x style for bodies,
// 6 coats x sock for legs). The same seed always rolls the same look, so a
// horse keeps its coat when its LOD tier changes. Medium / Simple / Ultra
// horses reuse HORSE_COATS so the base colour matches at every tier.
//
// Everything static (torso, neck, head, mane, tail) is merged into ONE
// vertex-coloured mesh (see MeshMerge.mergeColoredGeometries and
// MountParts.js). The torso is countershaded: darker back, lighter belly.
// Each leg pivot holds ONE merged vertex-coloured leg mesh.
//
// UNCHANGED CONTRACT (everything downstream is tuned against these):
//   - chest top at Y = 0.57 (riderMountHeight 0.50 stays correct)
//   - leg pivots at (+-0.10, 0.32, +-0.18), hoof bottoms at Y = 0
//   - body Z span -0.38 .. ~+0.55, group scale 1.4
//   - group.userData.horseLegs = { fl, fr, bl, br } (end-first keys)
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, partMatrix } from './MeshMerge.js';
import { colored, shadedPart, addTaper, mountRng, weightedIndex } from './MountParts.js';
import { horseBlockyHeadEntries } from './HorseHeadT0.js';
import { NECK_HORSE } from '../gore/HeadCut.js';

const HORSE_LEG_TOP_Y = 0.32;

const MOUNT_SCALE = 1.4;
const RIDER_MOUNT_HEIGHT = 0.50;

// CapsuleGeometry is only present in recent three.js builds. Detecting once
// at module load keeps the cached-geometry key stable across the session.
const HAS_CAPSULE = !!THREE.CapsuleGeometry;

const WHITE   = 0xd8d2c4;   // blaze + socks
const EYE     = 0x0a0705;
const NOSTRIL = 0x1c120c;

// --- coats ---------------------------------------------------------------
// top/side/belly: countershaded body. muzzle: lighter nose. points: mane,
// tail, ears. lower: lower legs. hoof. weight: relative frequency.
export const HORSE_COATS = [
  { name: 'bay',       weight: 30, top: 0x3f2717, side: 0x4a2f1a, belly: 0x6a4b30, muzzle: 0x5c3d26, points: 0x20140a, lower: 0x20140a, hoof: 0x14100c },
  { name: 'chestnut',  weight: 22, top: 0x6a3418, side: 0x7a4020, belly: 0x9a6238, muzzle: 0x8a5230, points: 0x5a2c14, lower: 0x6a3418, hoof: 0x2a1c12 },
  { name: 'black',     weight: 14, top: 0x0e0b0a, side: 0x171210, belly: 0x2a221e, muzzle: 0x2a221e, points: 0x0a0807, lower: 0x0a0807, hoof: 0x0c0a09 },
  { name: 'grey',      weight: 12, top: 0x8a8a88, side: 0x9c9c98, belly: 0xbcbab2, muzzle: 0x7a7a78, points: 0x6a6a68, lower: 0x7a7a78, hoof: 0x3a342e },
  { name: 'palomino',  weight: 8,  top: 0xb8924e, side: 0xc8a460, belly: 0xdcc084, muzzle: 0xb89458, points: 0xe6d8b0, lower: 0xc8a460, hoof: 0x3a322a },
  { name: 'darkbrown', weight: 14, top: 0x2c1c12, side: 0x372316, belly: 0x523a28, muzzle: 0x45301f, points: 0x150d08, lower: 0x150d08, hoof: 0x100c09 }
];

// Rolls one horse's look from a seed. `socks` is in leg-creation order:
// (-x,-z), (-x,+z), (+x,-z), (+x,+z).
export function rollHorseLook(seed) {
  const r = mountRng(seed, 1);
  const coat = weightedIndex(r, HORSE_COATS.map((c) => c.weight));
  const blaze = r() < 0.4;
  const mane = r() < 0.5 ? 0 : 1;
  const socks = [r() < 0.22, r() < 0.22, r() < 0.22, r() < 0.22];
  return { coat, blaze, mane, socks };
}

// --- head layout ---------------------------------------------------------
const HEAD_PITCH = 0.5;                       // muzzle points down this much
const HEAD_X = 0, HEAD_Y = 0.735, HEAD_Z = 0.375;

// blocky: tier 0 (close-up) faceted head with a bridle (HorseHeadT0.js).
export function createHorseBase(seed, blocky = false) {
  const group = new THREE.Group();
  const look = rollHorseLook(seed);
  const C = HORSE_COATS[look.coat];

  const mat = cachedMaterial('horse.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));

  // --- body: torso + neck + head + mane + tail, one mesh ----------------
  // Haunch radius MUST exceed 0.128 (distance from the hind-leg pivot to the
  // haunch axis) or the leg top hangs in empty air. The chest's front extent
  // (Z = +0.28) stays behind the neck base.
  const bodyKey = `horse.v3.body.${HAS_CAPSULE ? 'cap' : 'cyl'}.${look.coat}.${look.blaze ? 1 : 0}.${look.mane}${blocky ? '.t0' : ''}`;
  // Returns the parts that stay on the body and the parts of the head.
  const buildBody = () => {
      const e = [];
      const head = [];
      let into = e;
      const shade = (geo, m) => into.push(shadedPart(geo, m, C.top, C.side, C.belly));
      const part = (geo, hex, m) => into.push(colored(geo, hex, m));

      // Torso.
      const chestGeo = HAS_CAPSULE
        ? new THREE.CapsuleGeometry(0.16, 0.04, 4, 8)
        : new THREE.CylinderGeometry(0.16, 0.16, 0.36, 8);
      const haunchGeo = HAS_CAPSULE
        ? new THREE.CapsuleGeometry(0.14, 0.16, 4, 8)
        : new THREE.CylinderGeometry(0.14, 0.14, 0.44, 8);
      shade(chestGeo,  partMatrix(0, 0.41,  0.10, Math.PI / 2, 0, 0));
      shade(haunchGeo, partMatrix(0, 0.40, -0.16, Math.PI / 2, 0, 0));

      // Neck: axis runs from base (0, 0.433, 0.111) to top (0, 0.667, 0.329).
      shade(new THREE.CylinderGeometry(0.075, 0.115, 0.32, 8),
        partMatrix(0, 0.55, 0.22, 0.75, 0, 0));

      into = head;
      // Head. `along(s, up)` is a point s units down the head's axis from the
      // cranium centre (the axis tilts down toward the muzzle).
      if (blocky) {
        head.push(...horseBlockyHeadEntries(C, look, {
          headY: HEAD_Y, headZ: HEAD_Z, pitch: HEAD_PITCH,
          white: WHITE, eye: EYE, nostril: NOSTRIL
        }));
        for (const side of [-1, 1]) {
          addTaper(head, [side * 0.04, 0.822, 0.345], 0.085, 0.026, 0.004, 4,
            0.3, -side * 0.12, C.points);
        }
        part(new THREE.BoxGeometry(0.04, 0.05, 0.05), C.points,
          partMatrix(0, 0.825, 0.385, HEAD_PITCH, 0, 0));
      }
      const dy = -Math.sin(HEAD_PITCH);
      const dz = Math.cos(HEAD_PITCH);
      const along = (s, up = 0) => [HEAD_X, HEAD_Y + dy * s + up, HEAD_Z + dz * s];

      if (!blocky) {
        shade(new THREE.BoxGeometry(0.11, 0.14, 0.15),
          partMatrix(HEAD_X, HEAD_Y, HEAD_Z, HEAD_PITCH, 0, 0));
        shade(new THREE.BoxGeometry(0.095, 0.07, 0.15),
          partMatrix(...along(0.07, -0.06), HEAD_PITCH, 0, 0));
        part(new THREE.BoxGeometry(0.085, 0.09, 0.15), C.muzzle,
          partMatrix(...along(0.13), HEAD_PITCH + 0.05, 0, 0));

        const tip = along(0.205);
        for (const side of [-1, 1]) {
          part(new THREE.BoxGeometry(0.018, 0.02, 0.016), NOSTRIL,
            partMatrix(side * 0.027, tip[1] + 0.012, tip[2] - 0.005, HEAD_PITCH + 0.05, 0, 0));
          const eye = along(0.03, 0.015);
          part(new THREE.BoxGeometry(0.016, 0.022, 0.03), EYE,
            partMatrix(side * 0.058, eye[1], eye[2], HEAD_PITCH, 0, 0));
          addTaper(head, [side * 0.04, 0.822, 0.345], 0.085, 0.026, 0.004, 4,
            0.3, -side * 0.12, C.points);
        }

        // Forelock tuft over the forehead.
        part(new THREE.BoxGeometry(0.04, 0.05, 0.05), C.points,
          partMatrix(0, 0.825, 0.385, HEAD_PITCH, 0, 0));

        // Blaze: white strip down the face (cranium top, then muzzle top).
        if (look.blaze) {
          const cp = Math.cos(HEAD_PITCH), sp = Math.sin(HEAD_PITCH);
          part(new THREE.BoxGeometry(0.028, 0.01, 0.14), WHITE,
            partMatrix(HEAD_X, HEAD_Y + 0.072 * cp, HEAD_Z + 0.072 * sp, HEAD_PITCH, 0, 0));
          const m = along(0.13);
          const mp = HEAD_PITCH + 0.05;
          part(new THREE.BoxGeometry(0.024, 0.01, 0.15), WHITE,
            partMatrix(m[0], m[1] + 0.047 * Math.cos(mp), m[2] + 0.047 * Math.sin(mp), mp, 0, 0));
        }
      }

      into = e;
      // Mane + tail. Style 0: ragged tufts, tail fans out in three.
      // Style 1: fuller, evener mane and one long tail.
      const tufts = look.mane === 0 ? 7 : 9;
      for (let i = 0; i < tufts; i++) {
        const t = look.mane === 0 ? 0.12 + i * 0.14 : 0.08 + i * 0.105;
        const alongNeck = 0.32 * t;
        const r = 0.115 - 0.04 * t;
        const py = 0.433 + 0.732 * alongNeck + 0.682 * (r * 0.95);
        const pz = 0.111 + 0.682 * alongNeck - 0.732 * (r * 0.95);
        const jitter = look.mane === 0
          ? ((i % 2 === 0) ? -0.15 : 0.2)
          : ((i % 3) - 1) * 0.08;
        const w = look.mane === 0 ? 0.034 : 0.03;
        const h = look.mane === 0 ? 0.075 : 0.062;
        part(new THREE.BoxGeometry(w, h, 0.07), C.points,
          partMatrix(0, py, pz, 0.75 + jitter, 0, 0));
      }

      const dockTip = addTaper(e, [0, 0.505, -0.33], 0.07, 0.04, 0.035, 6, -2.0, 0, C.points);
      if (look.mane === 0) {
        addTaper(e, dockTip, 0.22, 0.038, 0.006, 5, -2.8,  0.00, C.points);
        addTaper(e, dockTip, 0.25, 0.034, 0.006, 5, -3.0,  0.12, C.points);
        addTaper(e, dockTip, 0.20, 0.034, 0.006, 5, -2.6, -0.12, C.points);
      } else {
        addTaper(e, dockTip, 0.34, 0.05, 0.012, 6, -2.9, 0, C.points);
      }

      return { stays: e, head };
  };
  const body = new THREE.Mesh(cachedGeometry(bodyKey, () => {
    const { stays, head } = buildBody();
    return mergeColoredGeometries([...stays, ...head]);
  }), mat);
  body.userData.goreSplit = () => ({
    stays: cachedGeometry(`${bodyKey}.torso`, () => mergeColoredGeometries(buildBody().stays)),
    head: cachedGeometry(`${bodyKey}.head`, () => mergeColoredGeometries(buildBody().head))
  });
  group.add(body);
  group.userData.goreNeck = NECK_HORSE;

  // --- four jointed legs, each hanging from a shoulder/hip pivot --------
  // Authored pivot-relative: top at Y = 0, hoof bottom at Y = -0.32. A sock
  // turns cannon bone + fetlock white.
  const legGeoFor = (sock) => cachedGeometry(
    `horse.v3.leg.${look.coat}.${sock ? 1 : 0}`,
    () => {
      const low = sock ? WHITE : C.lower;
      const e = [];
      e.push(colored(new THREE.CylinderGeometry(0.044, 0.03, 0.15, 6), C.side,
        partMatrix(0, -0.065, 0)));
      e.push(colored(new THREE.SphereGeometry(0.03, 6, 5), C.side,
        partMatrix(0, -0.14, 0)));
      e.push(colored(new THREE.CylinderGeometry(0.024, 0.021, 0.12, 5), low,
        partMatrix(0, -0.20, 0)));
      e.push(colored(new THREE.SphereGeometry(0.026, 5, 4), low,
        partMatrix(0, -0.265, 0)));
      e.push(colored(new THREE.CylinderGeometry(0.028, 0.036, 0.045, 6), C.hoof,
        partMatrix(0, -0.2975, 0)));
      return mergeColoredGeometries(e);
    });

  const horseLegs = {};
  let legIndex = 0;
  for (const lx of [-0.1, 0.1]) {
    for (const lz of [-0.18, 0.18]) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, HORSE_LEG_TOP_Y, lz);
      pivot.add(new THREE.Mesh(legGeoFor(look.socks[legIndex++]), mat));
      group.add(pivot);

      // End-first keying ('fl','fr','bl','br'). Reversing this order
      // silently breaks the walk cycle.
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