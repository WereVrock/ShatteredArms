// Collision body of a chargob beast, shared by CollisionSystem, ChargobTrample
// and the handler side of the herd (stand distances).
//
// The beast is long (about 2.3 m from rump to nose) and narrow (about 0.7 m),
// so a single circle cannot describe it. The body is a row of circles along
// the facing; offsets are along the facing (model units, origin = barrel) and
// radii are read from the RINGS of ChargobBeastBuilder.js.
//
// SCALE must equal CHARGOB_SCALE of render/mesh/ChargobBeastBuilder.js.

const SCALE = 1.1;

// [forward offset, radius] in model units.
const CIRCLES = [
  [-0.46, 0.28],   // haunch
  [-0.10, 0.33],   // barrel
  [0.28, 0.33],    // shoulder hump
  [0.64, 0.25],    // neck
  [0.95, 0.23],    // skull
  [1.19, 0.13]     // muzzle
];
const N = CIRCLES.length;

// Circles handlers steer round (rump, shoulder, skull).
const OBST_IDX = [0, 2, 4];

let HEAD = 0;
let REAR = 0;
for (let i = 0; i < N; i++) {
  HEAD = Math.max(HEAD, (CIRCLES[i][0] + CIRCLES[i][1]) * SCALE);
  REAR = Math.max(REAR, (-CIRCLES[i][0] + CIRCLES[i][1]) * SCALE);
}
const BOUND = Math.max(HEAD, REAR);

// Free space a standing handler needs beside the body.
const STAND_CLEAR = 0.45;
// A corpse lies on its flank: its footprint is a little wider than the standing body.
const CORPSE_GROW = 1.15;

// Minimum herd geometry so beasts do not stand inside each other.
const MIN_LATERAL = 1.15;
const MIN_ROW_PITCH = 2.6;

const _pool = [];

export const ChargobBody = {
  SCALE,
  HEAD_REACH: HEAD,
  REAR_REACH: REAR,
  BOUND_RADIUS: BOUND,
  CORPSE_GROW,

  isBeast(s) {
    return s.unitTypeDef.chargobBeast === true;
  },

  // A beast, or a dead Orc Chargob Rider (its corpse is the beast's size).
  isBody(s) {
    return s.unitTypeDef.chargobBeast === true ||
      (s.state === 'dead' && s.unitTypeDef.id === 'orcBeastRider');
  },

  // Number of collision circles of a soldier (1 for everybody but a beast).
  count(s) {
    return ChargobBody.isBody(s) ? N : 1;
  },

  // Writes circle `i` of soldier `s` (world x, z and radius) into `out`.
  circle(s, i, defaultRadius, out, grow = 1) {
    if (ChargobBody.isBody(s)) {
      const c = CIRCLES[i];
      const off = c[0] * SCALE;
      out.x = s.pos.x + Math.sin(s.facing) * off;
      out.z = s.pos.z + Math.cos(s.facing) * off;
      out.r = c[1] * SCALE * grow;
    } else {
      out.x = s.pos.x;
      out.z = s.pos.z;
      out.r = s.unitTypeDef.collisionRadius ?? defaultRadius;
    }
    return out;
  },

  // Distance from the point to the nearest body surface (negative = inside).
  surfaceDistance(beast, x, z) {
    const fx = Math.sin(beast.facing);
    const fz = Math.cos(beast.facing);
    let best = Infinity;
    for (let i = 0; i < N; i++) {
      const off = CIRCLES[i][0] * SCALE;
      const dx = x - (beast.pos.x + fx * off);
      const dz = z - (beast.pos.z + fz * off);
      const d = Math.sqrt(dx * dx + dz * dz) - CIRCLES[i][1] * SCALE;
      if (d < best) best = d;
    }
    return best;
  },

  // Distance from the beast's centre at which a handler stands: never inside the body.
  standDistance(base) {
    return Math.max(base, BOUND + STAND_CLEAR);
  },

  // The herd ranges (pushRange / pullRange) grow by this much so handlers standing
  // at the larger distances are still in range.
  rangeBonus(c) {
    return Math.max(
      ChargobBody.standDistance(c.standoff) - c.standoff,
      ChargobBody.standDistance(c.pullStand) - c.pullStand
    );
  },

  // Distance behind the beast at which goading handlers stand.
  pokeDistance(c) {
    return Math.max(c.pokeDistance, REAR + 0.45);
  },

  beastSpacing(cfg) {
    return Math.max(cfg.beastSpacing, MIN_LATERAL);
  },

  rowPitch(cfg) {
    return Math.max(cfg.rowPitch, MIN_ROW_PITCH);
  },

  frontGap(cfg) {
    return Math.max(cfg.frontGap, REAR + 0.5);
  },

  // Appends point obstacles (objects with .pos) for the beast to `out`.
  // The objects come from a shared pool indexed by out.length: valid until the
  // next call that starts from an empty `out`.
  pushObstaclePoints(beast, out) {
    const fx = Math.sin(beast.facing);
    const fz = Math.cos(beast.facing);
    for (let k = 0; k < OBST_IDX.length; k++) {
      const idx = out.length;
      let p = _pool[idx];
      if (!p) p = _pool[idx] = { pos: { x: 0, z: 0 } };
      const off = CIRCLES[OBST_IDX[k]][0] * SCALE;
      p.pos.x = beast.pos.x + fx * off;
      p.pos.z = beast.pos.z + fz * off;
      out.push(p);
    }
  }
};