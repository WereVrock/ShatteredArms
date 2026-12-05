// Chargob death collapse: pure pose maths, no scene-graph ownership.
//
// A dead chargob does not just tip over as a rigid block. It goes through
//   1. BUCKLE  the legs shorten and fold under the body, the body sinks and
//              leans toward the side it will fall on.
//   2. ROLL    the body rolls onto its flank, accelerating like a fall. The
//              roll pivots about the BODY CENTRE (not the feet), so the
//              corpse does not slide sideways.
//   3. THUD    a small bounce when the flank hits the ground.
//
// SoldierView owns the group and the leg pivots; this module only computes
// numbers and writes the leg pivot transforms it is handed.
//
// All offsets are in the beast's yaw-local frame (x = lateral, y = up).

export const CHARGOB_DEATH_DURATION = 1.3;

const HALF_PI = Math.PI / 2;

// Height of the barrel centre above the ground while standing (model units
// after CHARGOB_SCALE). The roll pivots about this point.
const BODY_CENTER_Y = 0.67;

// Phase boundaries, as fractions of the death progress 0..1.
const BUCKLE_END = 0.38;
const ROLL_START = 0.28;
const ROLL_END = 0.80;
const BOUNCE_START = 0.80;

const BUCKLE_DROP = 0.22;      // how far the body sinks while the legs fold
const SIDE_LEAN = 0.16;        // rad, lean toward the fall side during buckle
const SIDE_SHIFT = 0.15;       // lateral drift of the body toward the fall side
const DIAGONAL_LIFT = 0.08;    // keeps the boxy barrel above ground mid-roll
const BOUNCE_HEIGHT = 0.05;

const LEG_FOLD_SCALE = 0.40;   // leg length lost at full fold
const LEG_FOLD_RAD = 1.0;      // rad the folded leg swings under the body
const LEG_UPPER_SPLAY = 0.18;  // loose outward flop of the legs facing the sky

const LEG_KEYS = ['fl', 'fr', 'bl', 'br'];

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

// Fills `out` with { rotZ, offX, offY } for death progress `u` (0..1).
// side: +1 falls onto the local -x flank, -1 onto the +x flank.
// sideLift: group height that lets the lying barrel rest on the ground.
export function chargobDeathPose(u, side, sideLift, out) {
  const k = smooth(0, BUCKLE_END, u);
  const roll = rollOf(u);

  const tilt = side * (HALF_PI * roll + SIDE_LEAN * k * (1 - roll));

  let cy = (BODY_CENTER_Y - BUCKLE_DROP * k) * (1 - roll) + sideLift * roll;
  cy += DIAGONAL_LIFT * Math.sin(2 * Math.abs(tilt));
  if (u > BOUNCE_START) {
    const b = (u - BOUNCE_START) / (1 - BOUNCE_START);
    cy += BOUNCE_HEIGHT * Math.sin(Math.PI * b) * (1 - b);
  }
  const cx = -side * SIDE_SHIFT * smooth(ROLL_START - 0.1, ROLL_END, u);

  // The group origin is placed so the body centre ends up at (cx, cy)
  // after rotating about it.
  out.rotZ = tilt;
  out.offX = cx + BODY_CENTER_Y * Math.sin(tilt);
  out.offY = cy - BODY_CENTER_Y * Math.cos(tilt);
  return out;
}

// Folds the four leg pivots ({ fl, fr, bl, br }) for progress `u`.
// Front legs fold back under the chest, hind legs fold forward under the
// haunch. `seed` (see chargobDeathSeed) varies the fold per leg.
export function applyChargobDeathLegs(legs, u, side, seed) {
  if (!legs) return;
  const k = smooth(0, BUCKLE_END, u);
  const roll = rollOf(u);
  const lowerEnd = side > 0 ? 'l' : 'r';

  for (let i = 0; i < LEG_KEYS.length; i++) {
    const key = LEG_KEYS[i];
    const pivot = legs[key];
    if (!pivot) continue;

    const r = ((seed >>> (i * 8)) & 255) / 255;
    const f = k * (0.75 + 0.5 * r);
    const front = key[0] === 'f';

    pivot.scale.y = 1 - LEG_FOLD_SCALE * f;
    pivot.rotation.x = (front ? 1 : -1) * LEG_FOLD_RAD * f;

    const upper = key[1] !== lowerEnd;
    const outSign = key[1] === 'l' ? -1 : 1;
    pivot.rotation.z = upper ? outSign * LEG_UPPER_SPLAY * roll * (0.5 + r) : 0;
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