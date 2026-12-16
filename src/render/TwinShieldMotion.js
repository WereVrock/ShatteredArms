// Twin-shield dwarf animation (sim side: sim/TwinGuard.js, sim/RootSystem.js).
// Render only. Two shields per man:
//   - guard: how far the pair has turned from "front + side" (k = 0) to "both
//     facing the enemy side by side" (k = 1), eased over GUARD_SECONDS;
//   - bash: the shield-attack, a short wind-up, a hard shove of the shields
//     forward (with a lean into it) and recovery.
// The root slam itself is RootPlantMotion's (both shields use its pose).

const GUARD_SECONDS = 0.35;
export const BASH_SECONDS = 0.7;

// Half a dwarf shield's width (ShieldBuilder DWARF_SHIELD_HALF_W) and the gap
// between the two shields when both face front, side by side.
export const TWIN_HALF_W = 0.205;
// The side shield rides out here when held to the side (SoldierView's
// carried-shield offset).
export const TWIN_SIDE_LATERAL = 0.32;
// How far back from the front shield's carry line the side shield rides.
const TWIN_SIDE_BACK = 0.30;

const smooth = (k) => k * k * (3 - 2 * k);
const mix = (a, b, k) => a + (b - a) * k;

// Next guard progress (0 = split guard, 1 = both to the front).
export function stepTwinGuard(k, front, deltaSeconds, instant = false) {
  if (instant) return front ? 1 : 0;
  return front
    ? Math.min(1, k + deltaSeconds / GUARD_SECONDS)
    : Math.max(0, k - deltaSeconds / GUARD_SECONDS);
}

// Where one shield sits for guard progress k. `slot` 0 = the front shield,
// 1 = the side shield. Returns lateral offset (negative = the side the carried
// shield normally sits on), yaw relative to the man's facing and a forward
// nudge. `spread` scales the gap (the planted shields are bigger).
export function twinShieldSlot(slot, k, spread = 1, sideYaw = -Math.PI / 2) {
  const e = smooth(k);
  if (slot === 0) {
    return { lateral: mix(0, TWIN_HALF_W * spread, e), yaw: 0, forward: 0 };
  }
  return {
    lateral: mix(-TWIN_SIDE_LATERAL, -TWIN_HALF_W * spread, e),
    yaw: mix(sideYaw, 0, e),
    // Held out beside the body (SoldierView's base forward is the front
    // shield's ~0.32, so pull back by about that much), and a hair ahead when
    // both are front so two shields side by side never share a plane.
    forward: mix(-TWIN_SIDE_BACK, 0.012, e)
  };
}

// Bash pose at progress p (0..1): the shields come back, then shove forward.
// forward: metres along the facing; lean: body pitch (rad); pitch: shield tilt.
export function bashPose(p) {
  if (p <= 0 || p >= 1) return { forward: 0, lean: 0, pitch: 0, lift: 0 };
  if (p < 0.35) {
    const k = smooth(p / 0.35);
    return { forward: -0.1 * k, lean: -0.1 * k, pitch: -0.12 * k, lift: 0.04 * k };
  }
  if (p < 0.55) {
    const k = (p - 0.35) / 0.2;
    const e = k * k;
    return {
      forward: mix(-0.1, 0.42, e), lean: mix(-0.1, 0.32, e),
      pitch: mix(-0.12, 0.1, e), lift: mix(0.04, -0.02, e)
    };
  }
  const k = smooth((p - 0.55) / 0.45);
  return {
    forward: mix(0.42, 0, k), lean: mix(0.32, 0, k),
    pitch: mix(0.1, 0, k), lift: mix(-0.02, 0, k)
  };
}
