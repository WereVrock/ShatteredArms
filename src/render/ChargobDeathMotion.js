// Chargob death collapse: pure pose maths, no scene-graph ownership.
//
// Two death styles, chosen per soldier from the seed (chargobDeathStyle):
//
//   PRONE  The beast buckles and drops onto its belly. All four legs fold
//          under the body, no roll. Ends with a small thud.
//   SIDE   The beast buckles, then rolls onto a flank, accelerating like a
//          fall. The roll pivots about the BODY CENTRE (not the feet), so
//          the corpse does not slide sideways. The legs that end up facing
//          the sky droop DOWN toward the ground instead of sticking out.
//
// All offsets are in the beast's yaw-local frame (x = lateral, y = up).

export const CHARGOB_DEATH_DURATION = 1.3;

const PRONE_CHANCE = 0.5;
const HALF_PI = Math.PI / 2;
const BODY_CENTER_Y = 0.67;

const BUCKLE_END = 0.38;
const ROLL_START = 0.28;
const ROLL_END = 0.80;
const BOUNCE_START = 0.80;


const LEG_FOLD_SCALE = 0.40;
const LEG_FOLD_RAD = 1.0;
const UPPER_DROOP_RAD = 1.0;
const UPPER_FOLD_EXTRA = 0.35;

const PRONE_DROP = 0.26;
const PRONE_LEAN = 0.05;
const PRONE_FOLD_SCALE = 0.50;
const PRONE_FOLD_RAD = 1.35;
const PRONE_BOUNCE = 0.04;

const LEG_KEYS = ['fl', 'fr', 'bl', 'br'];

// Side-fall shapes. centerY: height of the barrel centre while standing (the
// roll pivots about it). sideLift: height of that centre once lying on the
// flank. The same fall is used for every quadruped (sideFallPose).
export const SIDE_FALL = {
  chargob:       { centerY: BODY_CENTER_Y, sideLift: 0.36, buckle: 0.22, lean: 0.16, shift: 0.15, diagonal: 0.08, bounce: 0.05, duration: CHARGOB_DEATH_DURATION },
  horse:         { centerY: 0.56, sideLift: 0.22, buckle: 0.20, lean: 0.16, shift: 0.15, diagonal: 0.06, bounce: 0.05, duration: 1.0 },
  skeletonHorse: { centerY: 0.56, sideLift: 0.17, buckle: 0.20, lean: 0.16, shift: 0.15, diagonal: 0.06, bounce: 0.04, duration: 1.0 },
  beast:         { centerY: 0.55, sideLift: 0.30, buckle: 0.18, lean: 0.15, shift: 0.14, diagonal: 0.07, bounce: 0.05, duration: 1.1 },
  hound:         { centerY: 0.38, sideLift: 0.13, buckle: 0.12, lean: 0.18, shift: 0.10, diagonal: 0.04, bounce: 0.04, duration: 0.7 }
};

const _pose = { rotZ: 0, offX: 0, offY: 0 };

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function rollOf(u) {
  const t = clamp01((u - ROLL_START) / (ROLL_END - ROLL_START));
  return t * t;
}

// true = straight belly-down collapse, false = fall onto a flank.
export function chargobDeathStyle(seed) {
  return (((seed >>> 4) & 255) / 255) < PRONE_CHANCE;
}

// Flank fall: buckle -> roll about the barrel centre -> thud. Returns the
// shared { rotZ, offX, offY } object for death progress `u`.
// side: +1 falls onto the local -x flank, -1 onto the +x flank.
export function sideFallPose(u, side, shape) {
  const k = smooth(0, BUCKLE_END, u);
  const roll = rollOf(u);
  const tilt = side * (HALF_PI * roll + shape.lean * k * (1 - roll));
  let cy = (shape.centerY - shape.buckle * k) * (1 - roll) + shape.sideLift * roll;
  cy += shape.diagonal * Math.sin(2 * Math.abs(tilt));
  if (u > BOUNCE_START) {
    const b = (u - BOUNCE_START) / (1 - BOUNCE_START);
    cy += shape.bounce * Math.sin(Math.PI * b) * (1 - b);
  }
  const cx = -side * shape.shift * smooth(ROLL_START - 0.1, ROLL_END, u);
  return placeAboutCenter(tilt, cx, cy, shape.centerY);
}

function placeAboutCenter(tilt, cx, cy, centerY) {
  _pose.rotZ = tilt;
  _pose.offX = cx + centerY * Math.sin(tilt);
  _pose.offY = cy - centerY * Math.cos(tilt);
  return _pose;
}

// Chargob: either a belly collapse or the flank fall.
export function chargobDeathPose(u, side, seed) {
  if (typeof seed !== 'number') seed = 0;
  if (!chargobDeathStyle(seed)) return sideFallPose(u, side, SIDE_FALL.chargob);

  const k = smooth(0, BUCKLE_END, u);
  const tilt = side * PRONE_LEAN * k;
  let cy = BODY_CENTER_Y - PRONE_DROP * k;
  if (u > BOUNCE_START) {
    const b = (u - BOUNCE_START) / (1 - BOUNCE_START);
    cy += PRONE_BOUNCE * Math.sin(Math.PI * b) * (1 - b);
  }
  return placeAboutCenter(tilt, 0, cy, BODY_CENTER_Y);
}

// Folds the four leg pivots ({ fl, fr, bl, br }) for a flank fall.
export function applySideFallLegs(legs, u, side, seed) {
  if (!legs) return;
  const k = smooth(0, BUCKLE_END, u);
  const roll = rollOf(u);
  const lowerEnd = side > 0 ? 'l' : 'r';

  for (let i = 0; i < LEG_KEYS.length; i++) {
    const key = LEG_KEYS[i];
    const pivot = legs[key];
    if (!pivot) continue;

    const r = ((seed >>> (i * 8)) & 255) / 255;
    const dir = key[0] === 'f' ? 1 : -1;
    const f = k * (0.75 + 0.5 * r);
    const upper = key[1] !== lowerEnd;

    pivot.scale.y = 1 - LEG_FOLD_SCALE * f;
    pivot.rotation.x = dir * (LEG_FOLD_RAD * f + (upper ? UPPER_FOLD_EXTRA * roll : 0));
    pivot.rotation.z = upper
      ? -side * UPPER_DROOP_RAD * roll * (0.8 + 0.4 * r)
      : 0;
  }
}

export function applyChargobDeathLegs(legs, u, side, seed) {
  if (!legs) return;
  if (typeof seed !== 'number') seed = 0;
  if (!chargobDeathStyle(seed)) {
    applySideFallLegs(legs, u, side, seed);
    return;
  }
  const k = smooth(0, BUCKLE_END, u);
  for (let i = 0; i < LEG_KEYS.length; i++) {
    const key = LEG_KEYS[i];
    const pivot = legs[key];
    if (!pivot) continue;
    const r = ((seed >>> (i * 8)) & 255) / 255;
    const f = k * (0.9 + 0.2 * r);
    pivot.scale.y = 1 - PRONE_FOLD_SCALE * f;
    pivot.rotation.x = (key[0] === 'f' ? 1 : -1) * PRONE_FOLD_RAD * f;
    pivot.rotation.z = 0;
  }
}

// Stable per-soldier hash from the soldier id (number or string).
export function chargobDeathSeed(id) {
  let n = 0;
  if (typeof id === 'number') {
    n = id | 0;
  } else if (typeof id === 'string') {
    for (let i = 0; i < id.length; i++) {
      n = ((n * 31) + id.charCodeAt(i)) | 0;
    }
  }
  let h = Math.imul(n ^ 0x9E3779B1, 0x85EBCA6B);
  h ^= h >>> 13;
  h = Math.imul(h, 0xC2B2AE35);
  h ^= h >>> 16;
  return h >>> 0;
}