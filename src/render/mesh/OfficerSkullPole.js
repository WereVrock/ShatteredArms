// ===== src/render/mesh/OfficerSkullPole.js =====
// Goblin officers wear no helmet: rank is a trophy pole.
//   Lieutenant: a straight wooden pole with one skull on top.
//   Captain:    a T-shaped pole with three skulls along the crossbar.
// Part of the merged officer kit (OfficerInsignia.js), built in body space
// (not the chest frame).
//
// Two carrying modes, picked by OfficerInsignia (see heldInHand there):
//   back  — lashed to the board of a harness vest (OfficerPoleHarness.js),
//           rising over the head (used whenever the other hand is busy with
//           a shield). backPoleAxis() below is the single source of truth for
//           where that pole runs, so the vest's board can be built on it.
//   hand  — gripped in the hand that is not holding the sword, tilted
//           outward away from the body (used when that hand is free).
import * as THREE from 'three';
import { addSkeletonSkullT0 } from './SkeletonBodyT0.js';

const WOOD = 0x7a5530;
const WOOD_DARK = 0x573a20;
const CORD = 0xb8a06a;
const BONE = 0xe6dcc0;
const BONE_SHADE = 0xcdbf9a;
const SOCKET = 0x1c140e;

const FOOT_Y = 0.40;
// How far behind the waist the pole's foot sits. A captain wears the plate
// (OfficerInsignia addPlate), whose back reaches ~0.13 behind the axis, so his
// pole has to stand further out than a lieutenant's.
const FOOT_Z_CAPTAIN = -0.150;
const FOOT_Z_LIEUT = -0.125;
// Radians about X. Negative leans the pole FORWARD as it rises, following the
// goblin's hunch so the top ends up over the head instead of trailing behind
// it; the clearance past the back of the head is still ~0.09.
const LEAN = -0.10;
const POLE_R = 0.019;
const SKULL_R = 0.056;

// Mirrors the off-hand side of SWORD_ARM_ANCHORS.goblin (SoldierModelComposer.js):
// the sword hand sits at +X, so the free hand holding the pole is at -X.
const HAND_X = -0.14;
const HAND_Y = 0.38;
const HAND_Z = 0.05;
const HAND_OUT_LEAN = 0.16;   // radians outward (toward -X) as the pole rises

// Where the back-carried pole runs, in body space: foot, lean and radius, plus
// along(d), the point `d` metres up the shaft. The harness vest builds its
// board and lashings off this, so the two can never drift apart.
export function backPoleAxis(captain) {
  const footZ = captain ? FOOT_Z_CAPTAIN : FOOT_Z_LIEUT;
  return {
    footY: FOOT_Y,
    footZ,
    lean: LEAN,
    radius: POLE_R,
    length: captain ? 0.72 : 0.70,
    along: (d) => [0, FOOT_Y + d * Math.cos(LEAN), footZ - d * Math.sin(LEAN)]
  };
}

// add(geometry, colour, [x, y, z, rx, ry, rz]).
export function addSkullPole(add, captain, heldInHand, t0 = false) {
  if (heldInHand) return addHandSkullPole(add, captain, t0);
  const { along, length } = backPoleAxis(captain);

  const [, py, pz] = along(length / 2);
  add(new THREE.CylinderGeometry(0.016, POLE_R, length, 6), WOOD, [0, py, pz, -LEAN, 0, 0]);

  const [, ty, tz] = along(length);
  addPoleHead(add, captain, 0, ty, tz, 0, t0);
}

// Gripped in the free hand, leaning away from the body as it rises so it
// clears the hip and shoulder instead of crossing through them.
function addHandSkullPole(add, captain, t0) {
  const length = captain ? 0.72 : 0.70;
  const along = (d) => [
    HAND_X - d * Math.sin(HAND_OUT_LEAN),
    HAND_Y + d * Math.cos(HAND_OUT_LEAN),
    HAND_Z
  ];

  const [px, py, pz] = along(length / 2);
  add(new THREE.CylinderGeometry(0.016, 0.019, length, 6), WOOD, [px, py, pz, 0, 0, HAND_OUT_LEAN]);

  // Grip wrap where the hand holds the pole.
  add(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 6), CORD, [HAND_X, HAND_Y, HAND_Z, 0, 0, HAND_OUT_LEAN]);

  const [tx, ty, tz] = along(length);
  addPoleHead(add, captain, tx, ty, tz, HAND_OUT_LEAN, t0);
}

// The pole's top: a single skull for a lieutenant, a T-crossbar of three for
// a captain. `tilt` is the pole's own lean (rz) so the crossbar stays
// perpendicular to the shaft in both carrying modes.
function addPoleHead(add, captain, x, y, z, tilt, t0) {
  if (!captain) {
    addSkull(add, x, y + SKULL_R * 0.75, z, 1.12, t0);
    return;
  }
  const half = 0.19;
  add(new THREE.CylinderGeometry(0.015, 0.015, half * 2 + 0.05, 6), WOOD_DARK,
    [x, y, z, 0, 0, Math.PI / 2 + tilt]);
  add(new THREE.BoxGeometry(0.048, 0.048, 0.048), CORD, [x, y, z]);
  for (const d of [-half, 0, half]) {
    addSkull(add, x + d * Math.cos(tilt), y + SKULL_R * 0.85 + d * Math.sin(tilt), z, d === 0 ? 1.12 : 0.95, t0);
  }
}

// A skull facing +Z, centred on (x, y, z).
function addSkull(add, x, y, z, scale, t0) {
  if (t0) return addSkeletonSkullT0(add, x, y, z, scale * 0.5, BONE, SOCKET);
  const r = SKULL_R * scale;
  const cranium = new THREE.SphereGeometry(r, 9, 7);
  cranium.scale(1, 0.95, 1.05);
  add(cranium, BONE, [x, y + r * 0.12, z]);
  // Upper jaw and the separate lower jaw under it.
  add(new THREE.BoxGeometry(r * 1.15, r * 0.55, r * 0.8), BONE, [x, y - r * 0.6, z + r * 0.4]);
  add(new THREE.BoxGeometry(r * 0.95, r * 0.25, r * 0.7), BONE_SHADE, [x, y - r * 1.05, z + r * 0.36]);
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(r * 0.27, 6, 5), SOCKET,
      [x + side * r * 0.38, y + r * 0.02, z + r * 0.88]);
  }
  add(new THREE.ConeGeometry(r * 0.14, r * 0.28, 4), SOCKET, [x, y - r * 0.35, z + r * 0.92]);
}
