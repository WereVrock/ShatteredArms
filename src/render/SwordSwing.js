// Sword (and club) swings: key poses and their interpolation. Render only.
//
// A pose is
//   arm    shoulder pitch: 0 hand hangs, -PI/2 hand forward, past that raised
//   yaw    swing about the shoulder, + toward the weapon side
//   pitch  blade angle in the world: -PI/2 up, 0 forward, +PI/2 down
//   roll   blade roll, so the edge leads the cut
//   twist  torso turn, + draws the weapon shoulder back
//   lean   torso pitch, + forward
//   lunge  step of the whole man along his facing (m, not for riders)
//
// A swing is wind-up, strike, follow-through, recovery. The rest pose (first
// and last) depends on the body, so it is passed in.

export const SWORD_SWING_DURATION = 0.34;
// A new blow arriving before this point of the running swing is not shown;
// after it the next swing starts from wherever the blade is.
export const SWORD_SWING_COMBO_FROM = 0.55;

const KEYS = ['arm', 'yaw', 'pitch', 'roll', 'twist', 'lean', 'lunge'];

function pose(arm, yaw, pitch, roll, twist, lean, lunge) {
  return { arm, yaw, pitch, roll, twist, lean, lunge };
}

// [end of segment, pose]: wind-up, strike, follow-through. Recovery ends at 1.
const SWINGS = {
  // Overhead, cutting diagonally down across the body.
  chop: [
    [0.30, pose(-2.35, 0.55, -2.25, -0.35, 0.34, -0.10, -0.03)],
    [0.52, pose(-1.15, -0.35, 0.55, -0.35, -0.30, 0.20, 0.14)],
    [0.68, pose(-0.70, -0.60, 0.95, -0.35, -0.38, 0.17, 0.12)]
  ],
  // Flat cut from the weapon side.
  slash: [
    [0.30, pose(-1.15, 1.75, -0.40, 1.35, 0.44, -0.04, -0.02)],
    [0.53, pose(-1.45, -0.40, 0.05, 1.50, -0.24, 0.13, 0.11)],
    [0.70, pose(-1.20, -1.15, 0.25, 1.45, -0.44, 0.10, 0.08)]
  ],
  // Rising return cut, from low across the body.
  backhand: [
    [0.26, pose(-0.75, -1.00, 0.55, -1.10, -0.40, 0.14, 0.02)],
    [0.52, pose(-1.60, 0.50, -0.45, -1.10, 0.22, 0.11, 0.12)],
    [0.70, pose(-2.00, 1.15, -1.05, -0.90, 0.36, 0.03, 0.07)]
  ],
  // Officer's order: blade up overhead, then held out forward.
  command: [
    [0.30, pose(-2.50, 0.15, -1.30, 0.00, 0.10, -0.06, 0.00)],
    [0.50, pose(-1.55, 0.00, 0.00, 0.00, -0.10, 0.08, 0.02)],
    [0.80, pose(-1.55, 0.00, 0.00, 0.00, -0.10, 0.08, 0.02)]
  ],
  thrust: [
    [0.32, pose(0.40, 0.22, -0.08, 0.00, 0.40, -0.08, -0.07)],
    [0.52, pose(-1.50, -0.08, 0.06, 0.00, -0.28, 0.24, 0.24)],
    [0.68, pose(-1.42, -0.08, 0.10, 0.00, -0.24, 0.20, 0.20)]
  ]
};

const EASE = [
  u => 1 - (1 - u) * (1 - u),        // wind-up: settles at the top
  u => u * u * (0.4 + 0.6 * u),      // strike: accelerates into the target
  u => 1 - (1 - u) * (1 - u),        // follow-through: bleeds off
  u => u * u * (3 - 2 * u)           // recovery
];

export function swordRestPose(restPitch, out = {}) {
  for (const k of KEYS) out[k] = 0;
  out.pitch = restPitch;
  return out;
}

// Which swing follows. `combo` = the previous swing `last` was cut short.
export function pickSwing(last, combo, seed, isClub) {
  if (combo && (last === 'chop' || last === 'slash')) return 'backhand';
  if (combo && last === 'backhand') return 'chop';
  const r = (((seed * 2654435761) >>> 8) % 100) / 100;
  if (isClub) return r < 0.62 ? 'chop' : 'slash';
  if (r < 0.45) return 'chop';
  if (r < 0.80) return 'slash';
  return 'thrust';
}

// Pose at progress p (0..1) of `swing`, starting from `from`, ending at `rest`.
export function sampleSwing(swing, p, from, rest, out) {
  const frames = SWINGS[swing] || SWINGS.chop;
  let start = from;
  let t0 = 0;
  let end = rest;
  let t1 = 1;
  let i = 0;
  for (; i < frames.length; i++) {
    if (p < frames[i][0]) {
      end = frames[i][1];
      t1 = frames[i][0];
      break;
    }
    start = frames[i][1];
    t0 = frames[i][0];
  }
  const u = EASE[i](Math.max(0, Math.min(1, (p - t0) / (t1 - t0))));
  for (const k of KEYS) out[k] = start[k] + (end[k] - start[k]) * u;
  return out;
}
