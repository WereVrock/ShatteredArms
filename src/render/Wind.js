// ===== src/render/Wind.js =====
// A simple, believable prevailing wind direction: the compass angle the
// wind blows TOWARD (same convention as Soldier.facing: atan2(dx, dz), 0 is
// +Z). Pure random would jitter back and forth implausibly; real wind has a
// slow prevailing drift plus a couple of slower, unrelated gusts layered on
// top, so this sums two sine waves of unrelated period onto a base angle
// that itself turns very slowly. A pure function of wall-clock time, so
// every soldier's cloth reads the same wind with no shared state to wire up.
import { clothIsStatic } from './mesh/ClothSheet.js';

const DRIFT_RATE = 0.012;       // rad/s the prevailing direction slowly turns
const GUST_A_RAD = 0.5, GUST_A_HZ = 0.045, GUST_A_PHASE = 1.3;
const GUST_B_RAD = 0.22, GUST_B_HZ = 0.013, GUST_B_PHASE = 4.1;

export const Wind = {
  directionAt(t) {
    return DRIFT_RATE * t
      + GUST_A_RAD * Math.sin(t * GUST_A_HZ + GUST_A_PHASE)
      + GUST_B_RAD * Math.sin(t * GUST_B_HZ + GUST_B_PHASE);
  },

  // Current wind direction, or null while cloth is frozen (static-cloth
  // setting / animations off) — callers should leave their yaw untouched.
  current() {
    if (clothIsStatic()) return null;
    return Wind.directionAt(performance.now() / 1000);
  }
};
