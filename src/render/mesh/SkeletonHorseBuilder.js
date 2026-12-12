// ===== src/render/mesh/SkeletonHorseBuilder.js =====
// Skeleton mount. Same footprint, scale, and userData contract as
// HorseBuilder.createHorseBase, so SoldierView's trot cycle, rider seating,
// and pick proxy all work unchanged — swapping a flesh mount for a bone one
// is a builder swap, not a view change.
//
// Bony geometry replaces the flesh barrel/neck/head:
//   - ribcage: spine cylinder + torus rings stacked along Z
//   - neck: thin tapering cylinder with vertebra bumps
//   - skull: cranium block, muzzle block, dark eye sockets and nostrils
//   - tail: chain of shrinking bone spheres
// Legs remain single-pivot bone cylinders, so the existing trot cycle is
// unchanged.
//
// MERGE STRATEGY (see MeshMerge.js)
//   - All bone-material parts that hang directly on the mount group
//     (spine, ribs, pelvis plates, hip sockets, withers, scapula plates,
//     shoulder sockets) merge into one "bone body" mesh.
//   - The neck group's contents (neck bone + four vertebra) merge into
//     one mesh inside the neck group.
//   - The head group's contents merge into TWO meshes inside the head
//     group: one bone (upper skull + lower jaw), one dark (eye sockets +
//     nasal opening).
//   - The tail group's four bone spheres merge into one mesh inside the
//     tail group.
//   - Legs stay as four separate pivots (they animate).
// Net: ~24 static meshes collapse to 4 (bone body + neck + head×2 + tail),
// with zero visual change — every vertex keeps its exact position,
// rotation, and material.
//
// Interface contract with SoldierView (MUST match HorseBuilder):
//   group.userData.horseLegs = { fl, fr, bl, br }  — leg pivots
//   group.userData.riderMountHeight = 0.50
//   group.scale = 1.4
//
// All merged geometries and both materials are cached (see MeshCache.js).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { flat, loftGeometry } from './BlockyHead.js';
import { SKELETON_BONES } from './SkeletonLook.js';

// Per-horse look (seeded, APPEND rolls only): bone shade, one rib gone,
// tail length and how the head hangs. Geometry stays cached per variant.
function hash32(n) {
  n = n >>> 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d);
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b);
  n ^= n >>> 16;
  return n >>> 0;
}

export function rollSkeletonHorseLook(seed) {
  let h = ((seed === undefined || seed === null)
    ? Math.floor(Math.random() * 0x7fffffff)
    : seed | 0) >>> 0;
  h = hash32(h ^ 0x0b0e4a5e);
  const roll = (n) => {
    h = hash32(h + 0x9e3779b9);
    return h % n;
  };
  return {
    bone: SKELETON_BONES[roll(SKELETON_BONES.length)],
    rib: [-1, -1, 1, 2, 3][roll(5)],        // index of the missing rib, -1 none
    tail: 2 + roll(3),                       // bone segments left in the tail
    headX: [-0.12, 0, 0, 0.18][roll(4)],     // head raised / hanging
    headZ: [0, 0, -0.14, 0.14][roll(4)]      // head cocked sideways
  };
}

// Palette matched to SkeletonBodyBuilder so rider and mount read as one
// material family. Both are cached — every skeleton horse shares them.
const BONE_COLOR = 0xe8e0c8;
const DARK_COLOR = 0x1a1408;

// Dimensions mirrored from HorseBuilder. Anything the rider position or the
// trot cycle depends on (mount height, leg pivot Y, leg mesh offset) must
// match exactly or the rider will float/sink relative to the flesh mount.
// Radius of the ribcage torus rings. Stepped down from the flesh mount's
// 0.15 → 0.10 → 0.075. A skeleton mount is a bare ribcage hung on a
// spine, and at 0.075 it reads visibly gaunt next to the flesh mount —
// which is the entire point of the bone variant.
const BARREL_CENTER_Y = 0.42;
const BARREL_RADIUS = 0.075;

const HORSE_LEG_TOP_Y = 0.32;
const HORSE_LEG_MID_Y = -0.16;
const HORSE_LEG_LENGTH = 0.32;

const NECK_CENTER_Y = 0.55;
const NECK_CENTER_Z = 0.22;
const NECK_TILT_X = 0.75;
const NECK_LENGTH = 0.32;

const HEAD_CENTER_Y = 0.73;
const HEAD_CENTER_Z = 0.42;
const HEAD_TILT_X = 0.35;

const MOUNT_SCALE = 1.4;
const RIDER_MOUNT_HEIGHT = 0.50;

// Shared plate dimensions used by both the pelvis and the shoulder girdle.
const PLATE_LENGTH = 0.242;
const PLATE_TILT_RAD = 0.427;

// Spine anchor (see addRibcage below).
const SPINE_FRONT_Z = 0.26;
const SPINE_BACK_Z  = -0.32;
const SPINE_LENGTH  = SPINE_FRONT_Z - SPINE_BACK_Z;
const SPINE_Y       = BARREL_CENTER_Y + BARREL_RADIUS - 0.03;
const SPINE_MID_Z   = (SPINE_FRONT_Z + SPINE_BACK_Z) / 2;

// Rib cluster (see addRibcage below).
const RIB_COUNT   = 5;
const RIB_FRONT_Z = 0.12;
const RIB_BACK_Z  = -0.10;

// Neck vertebra bumps (see addNeck below).
const VERTEBRA_COUNT = 4;
const VERTEBRA_INSET = 0.04;
const VERTEBRA_SPAN  = NECK_LENGTH - VERTEBRA_INSET * 2;

// Tail segment layout (see addTail below).
const TAIL_SEGMENT_COUNT = 4;
const TAIL_SEGMENT_SPAN  = 0.22;

// blocky: tier 0 (close-up) faceted skull with a separate jaw and teeth, and
// jointed bone legs (see addSkullT0 / addLegsT0).
// seed: soldier id; omit for a random look.
export function createSkeletonHorseBase(blocky = false, seed) {
  const group = new THREE.Group();
  const look = rollSkeletonHorseLook(seed);

  const boneMat = look.bone === BONE_COLOR
    ? cachedMaterial('skelHorse.boneMat', () => new THREE.MeshLambertMaterial({ color: BONE_COLOR }))
    : cachedMaterial(`skelHorse.boneMat.${look.bone}`, () => new THREE.MeshLambertMaterial({ color: look.bone }));
  const darkMat = cachedMaterial('skelHorse.darkMat', () =>
    new THREE.MeshLambertMaterial({ color: DARK_COLOR }));

  // --- bone body: spine + ribs + pelvis + sockets + withers + scapula ---
  // Everything that hangs directly on the mount group (no nested pivot)
  // and uses the bone material.
  const boneBodyGeo = cachedGeometry(`skelHorse.boneBodyGeo.${look.rib}`, () => {
    const entries = [];

    // Spine: thin bone running the length of the skeleton, high on the
    // back. Deliberately SHORTER than the flesh mount's barrel — a bare
    // bone rod has to stop where the skeleton stops. Front end at Z=+0.26
    // sits flush with the withers block's front face; rear end at Z=-0.32
    // leaves a short lumbar stretch behind the pelvis before the tail.
    entries.push({
      geometry: new THREE.CylinderGeometry(0.012, 0.012, SPINE_LENGTH, 5),
      matrix: partMatrix(0, SPINE_Y, SPINE_MID_Z, Math.PI / 2, 0, 0)
    });

    // Ribs: five rings over the front-middle of the body. The front rib
    // is the largest; each successive rib behind it is smaller, so the
    // ribcage narrows toward the pelvis the way a real ribcage does.
    for (let i = 0; i < RIB_COUNT; i++) {
      if (i === look.rib) continue;
      const t = RIB_COUNT === 1 ? 0 : i / (RIB_COUNT - 1);
      const scale = 1 - t * 0.45;
      const z = RIB_FRONT_Z + (RIB_BACK_Z - RIB_FRONT_Z) * t;
      entries.push({
        geometry: new THREE.TorusGeometry(BARREL_RADIUS * scale, 0.006, 5, 10),
        matrix: partMatrix(0, BARREL_CENTER_Y, z)
      });
    }

    // Pelvis: two bone plates bridging the spine's rear down and outward
    // to each hind-leg pivot. Mirrored on the Z axis.
    for (const side of [-1, 1]) {
      entries.push({
        geometry: new THREE.BoxGeometry(0.017, PLATE_LENGTH, 0.072),
        matrix: partMatrix(side * 0.05, 0.43, -0.18, 0, 0, side * PLATE_TILT_RAD)
      });
    }

    // Hip sockets: a small bone nub at each hind-leg pivot, capping the
    // top of the leg mesh and closing the joint with the plate's lower
    // end.
    for (const hx of [-0.10, 0.10]) {
      entries.push({
        geometry: new THREE.SphereGeometry(0.034, 6, 5),
        matrix: partMatrix(hx, HORSE_LEG_TOP_Y, -0.18)
      });
    }

    // Withers vertebra: thick bone block bridging the spine's front end
    // down to the neck cylinder's base.
    entries.push({
      geometry: new THREE.BoxGeometry(0.05, 0.16, 0.12),
      matrix: partMatrix(0, 0.47, 0.18)
    });

    // Scapula plates: same geometry and tilt as the pelvis plates.
    for (const side of [-1, 1]) {
      entries.push({
        geometry: new THREE.BoxGeometry(0.017, PLATE_LENGTH, 0.072),
        matrix: partMatrix(side * 0.05, 0.43, 0.18, 0, 0, side * PLATE_TILT_RAD)
      });
    }

    // Shoulder sockets: mirror of the hip sockets.
    for (const sx of [-0.10, 0.10]) {
      entries.push({
        geometry: new THREE.SphereGeometry(0.034, 6, 5),
        matrix: partMatrix(sx, HORSE_LEG_TOP_Y, 0.18)
      });
    }

    return mergeGeometries(entries);
  });
  group.add(new THREE.Mesh(boneBodyGeo, boneMat));

  // --- neck group: bone + vertebra merged inside the neck's local frame -
  addNeck(group, boneMat);

  // --- head group: bone parts and dark parts merged inside head frame --
  if (blocky) addSkullT0(group, boneMat, darkMat);
  else addSkull(group, boneMat, darkMat);
  const head = group.children[group.children.length - 1];
  head.rotation.x += look.headX;
  head.rotation.z += look.headZ;
  head.userData.goreHead = true;
  group.userData.goreNeck = {
    y: HEAD_CENTER_Y, z: HEAD_CENTER_Z - 0.12,
    headY: HEAD_CENTER_Y, headZ: HEAD_CENTER_Z - 0.12, r: 0.03, tilt: 0.75
  };

  // --- tail group: four bone segments merged inside tail frame ---------
  addTail(group, boneMat, look.tail);

  // --- legs: four pivots, never merged (they animate) ------------------
  addLegs(group, boneMat, blocky);

  // Same scale as the flesh mount: the rider sits at the same world height,
  // so the pick proxy and camera framing need no change.
  group.scale.setScalar(MOUNT_SCALE);
  group.userData.riderMountHeight = RIDER_MOUNT_HEIGHT;

  return group;
}

// Thin bony neck. Same anchor and tilt as the flesh mount's neck. The
// neck bone and every vertebra bump are rigidly attached inside the neck
// group and share one material, so they merge into a single mesh in the
// neck's local frame.
function addNeck(group, mat) {
  const neck = new THREE.Group();
  neck.position.set(0, NECK_CENTER_Y, NECK_CENTER_Z);
  neck.rotation.x = NECK_TILT_X;

  const neckGeo = cachedGeometry('skelHorse.neckGeo', () => {
    const entries = [
      { geometry: new THREE.CylinderGeometry(0.022, 0.038, NECK_LENGTH, 6) }
    ];
    for (let i = 0; i < VERTEBRA_COUNT; i++) {
      const t = i / (VERTEBRA_COUNT - 1);
      const yLocal = -NECK_LENGTH / 2 + VERTEBRA_INSET + t * VERTEBRA_SPAN;
      entries.push({
        geometry: new THREE.BoxGeometry(0.05, 0.018, 0.038),
        matrix: partMatrix(0, yLocal, 0)
      });
    }
    return mergeGeometries(entries);
  });
  neck.add(new THREE.Mesh(neckGeo, mat));

  group.add(neck);
}

// Horse skull. Three things carry the read:
//
//   1. A LONG TAPERED UPPER SKULL. Six-sided (not a box) so the facets
//      catch light as bone, tapered wide-at-the-back / narrow-at-the-front.
//   2. A SEPARATE LOWER JAW hanging below the upper skull with a visible
//      gap between them — the single strongest "this is a skull" cue.
//   3. Large, dark eye sockets and a single nasal opening.
//
// The upper skull and lower jaw share one material and merge into a single
// bone mesh; the eye sockets and nasal share a second material and merge
// into a single dark mesh. Both merges happen inside the head group's
// local frame, so the head's transform is preserved unchanged.
function addSkull(group, boneMat, darkMat) {
  const head = new THREE.Group();
  head.position.set(0, HEAD_CENTER_Y, HEAD_CENTER_Z);
  head.rotation.x = HEAD_TILT_X;

  const boneGeo = cachedGeometry('skelHorse.headBoneGeo', () =>
    mergeGeometries([
      {
        // Upper skull: one long tapered bone from cranium to nose. The +Y
        // end of the cylinder (radius 0.024) becomes the nose after
        // rotation; the -Y end (radius 0.040) becomes the cranium.
        // rotation.x = PI/2 lays the axis along +Z (forward); the +0.10
        // adds a slight downward tilt so the nose drops the way a horse's
        // head hangs.
        geometry: new THREE.CylinderGeometry(0.024, 0.040, 0.30, 6),
        matrix: partMatrix(0, 0, 0.02, Math.PI / 2 + 0.10, 0, 0)
      },
      {
        // Lower jaw (mandible): shorter, thinner, hanging below the upper
        // skull, tilted on the same 0.10 rad axis so the two run roughly
        // parallel with a thin consistent gap between them.
        geometry: new THREE.BoxGeometry(0.046, 0.028, 0.24),
        matrix: partMatrix(0, -0.070, 0.01, 0.10, 0, 0)
      }
    ])
  );
  head.add(new THREE.Mesh(boneGeo, boneMat));

  const darkGeo = cachedGeometry('skelHorse.headDarkGeo', () =>
    mergeGeometries([
      {
        geometry: new THREE.SphereGeometry(0.024, 6, 5),
        matrix: partMatrix(-0.045, 0.015, -0.05)
      },
      {
        geometry: new THREE.SphereGeometry(0.024, 6, 5),
        matrix: partMatrix(0.045, 0.015, -0.05)
      },
      {
        geometry: new THREE.BoxGeometry(0.04, 0.03, 0.03),
        matrix: partMatrix(0, -0.02, 0.16)
      }
    ])
  );
  head.add(new THREE.Mesh(darkGeo, darkMat));

  group.add(head);
}

// Tail: chain of shrinking bone spheres. Same anchor and droop angle as
// the flesh mount's tail. Merged into one mesh inside the tail group.
function addTail(group, mat, segments = TAIL_SEGMENT_COUNT) {
  const tail = new THREE.Group();
  tail.position.set(0, 0.48, -0.38);
  tail.rotation.x = -2.6;

  const tailGeo = cachedGeometry(`skelHorse.tailGeo.${segments}`, () => {
    const entries = [];
    for (let i = 0; i < segments; i++) {
      const t = i / (TAIL_SEGMENT_COUNT - 1);
      const radius = 0.018 - t * 0.010;
      entries.push({
        geometry: new THREE.SphereGeometry(radius, 5, 4),
        matrix: partMatrix(0, t * TAIL_SEGMENT_SPAN, 0)
      });
    }
    return mergeGeometries(entries);
  });
  tail.add(new THREE.Mesh(tailGeo, mat));

  group.add(tail);
}

// Four stubby bone legs, each hanging from a shoulder/hip pivot so the view
// can swing them for a walk cycle. Same pivot Y and mesh offset as the flesh
// mount, so the trot cycle reads identically.
function addLegs(group, mat, blocky = false) {
  const legGeo = blocky
    ? cachedGeometry('skelHorse.t0.legGeo', buildLegT0)
    : cachedGeometry('skelHorse.legGeo', () =>
      new THREE.CylinderGeometry(0.015, 0.012, HORSE_LEG_LENGTH, 5));

  const horseLegs = {};
  for (const lx of [-0.1, 0.1]) {
    for (const lz of [-0.18, 0.18]) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, HORSE_LEG_TOP_Y, lz);

      const leg = new THREE.Mesh(legGeo, mat);
      // The tier 0 leg is authored pivot-relative (top at 0).
      leg.position.y = blocky ? 0 : HORSE_LEG_MID_Y;
      pivot.add(leg);
      group.add(pivot);

      // End-first keying ('fl','fr','bl','br') so the view reads legs.fl /
      // legs.fr / legs.bl / legs.br naturally. Reversing this order silently
      // breaks the walk cycle — _horseLegs is truthy but every read is
      // undefined.
      const end = lz > 0 ? 'f' : 'b';
      const side = lx < 0 ? 'l' : 'r';
      horseLegs[end + side] = pivot;
    }
  }
  group.userData.horseLegs = horseLegs;
}
// --- tier 0 -----------------------------------------------------------------

// Skull lofted along its own axis. Head-group frame as addSkull: local +Y of
// the loft is laid forward (and 0.10 rad down) by the matrix below, so in the
// loft's frame -Z is the top of the skull and +Z the underside.
const SKULL_AXIS = partMatrix(0, 0, 0, Math.PI / 2 + 0.10, 0, 0);
const SKULL_BASE = { hx: 0.042, hz: 0.04, c: 0.014 };
const SKULL_RINGS = [
  [-0.13, 1, 0.000, 0.80, 0.80],
  [-0.09, 1, 0.000, 1.05, 1.00],
  [-0.03, 1, 0.004, 1.00, 0.90],
  [0.04, 1, 0.006, 0.72, 0.70],
  [0.12, 1, 0.006, 0.60, 0.58],
  [0.17, 1, 0.008, 0.55, 0.50]
];

function onAxis(g, x, s, z, rx = 0, ry = 0, rz = 0) {
  return { geometry: g, matrix: SKULL_AXIS.clone().multiply(partMatrix(x, s, z, rx, ry, rz)) };
}

function addSkullT0(group, boneMat, darkMat) {
  const head = new THREE.Group();
  head.position.set(0, HEAD_CENTER_Y, HEAD_CENTER_Z);
  head.rotation.x = HEAD_TILT_X;

  const boneGeo = cachedGeometry('skelHorse.t0.headBoneGeo', () => {
    const e = [{ geometry: loftGeometry(SKULL_RINGS, SKULL_BASE), matrix: SKULL_AXIS }];
    for (const side of [-1, 1]) {
      // Brow bone over each socket and the cheek ridge under it.
      e.push(onAxis(new THREE.BoxGeometry(0.016, 0.05, 0.012), side * 0.04, -0.05, -0.036));
      e.push(onAxis(new THREE.BoxGeometry(0.014, 0.09, 0.014), side * 0.038, 0.0, 0.022, 0, 0, 0));
      // Lower jaw: a bar each side, a rising back (ramus) and a chin.
      e.push(onAxis(new THREE.BoxGeometry(0.014, 0.21, 0.02), side * 0.022, 0.045, 0.062, 0.10, 0, 0));
      e.push(onAxis(new THREE.BoxGeometry(0.016, 0.03, 0.07), side * 0.03, -0.075, 0.03, -0.3, 0, 0));
      // Teeth along both jaws.
      for (let i = 0; i < 4; i++) {
        const s = 0.07 + i * 0.026;
        e.push(onAxis(new THREE.BoxGeometry(0.012, 0.016, 0.014), side * 0.016, s, 0.03));
        e.push(onAxis(new THREE.BoxGeometry(0.011, 0.015, 0.012), side * 0.016, s - 0.006, 0.05 + i * 0.002));
      }
    }
    e.push(onAxis(new THREE.BoxGeometry(0.05, 0.026, 0.024), 0, 0.152, 0.066, 0.1, 0, 0));
    for (const x of [-0.006, 0.006]) {
      e.push(onAxis(new THREE.BoxGeometry(0.01, 0.014, 0.014), x, 0.168, 0.028));
    }
    return mergeGeometries(e);
  });
  head.add(new THREE.Mesh(boneGeo, boneMat));

  const darkGeo = cachedGeometry('skelHorse.t0.headDarkGeo', () => mergeGeometries([
    onAxis(new THREE.BoxGeometry(0.03, 0.042, 0.034), -0.03, -0.045, -0.012, 0, 0, -0.2),
    onAxis(new THREE.BoxGeometry(0.03, 0.042, 0.034), 0.03, -0.045, -0.012, 0, 0, 0.2),
    // Nasal opening on top of the nose, and the gap between the jaws.
    onAxis(new THREE.BoxGeometry(0.03, 0.07, 0.012), 0, 0.12, -0.018),
    onAxis(new THREE.BoxGeometry(0.036, 0.12, 0.008), 0, 0.09, 0.04)
  ]));
  const dark = new THREE.Mesh(darkGeo, darkMat);
  dark.userData.noShadow = true;
  head.add(dark);

  group.add(head);
}

// Jointed bone leg, pivot-relative: top at 0, hoof bottom at -HORSE_LEG_LENGTH.
function buildLegT0() {
  const L = HORSE_LEG_LENGTH;
  return mergeGeometries([
    { geometry: flat(new THREE.CylinderGeometry(0.013, 0.017, 0.13, 6)), matrix: partMatrix(0, -0.075, 0) },
    { geometry: new THREE.BoxGeometry(0.034, 0.028, 0.032), matrix: partMatrix(0, -0.145, 0) },
    { geometry: flat(new THREE.CylinderGeometry(0.01, 0.012, 0.11, 6)), matrix: partMatrix(0, -0.21, 0) },
    { geometry: new THREE.BoxGeometry(0.026, 0.022, 0.026), matrix: partMatrix(0, -0.27, 0.002) },
    { geometry: new THREE.BoxGeometry(0.016, 0.03, 0.018), matrix: partMatrix(0, -0.29, 0.008, 0.3, 0, 0) },
    { geometry: new THREE.BoxGeometry(0.034, 0.018, 0.042), matrix: partMatrix(0, -L + 0.009, 0.012) }
  ]);
}
