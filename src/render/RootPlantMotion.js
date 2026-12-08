// Dwarf shield root animation (sim side: sim/RootSystem.js). Heave the shield
// up, slam its stake into the ground, settle behind it; standing down plays
// the same path backwards (wrench it free). Render only.
//
// All heights are in rider units (the dwarf rider is scaled as a whole), with
// the rider's feet at 0. The shield mesh is ShieldBuilder.createDwarfShield:
// bottom edge 0.2 below its origin, stake tip 0.335 below.

const PLANT_SECONDS = 0.55;
const PULL_SECONDS = 0.35;

const LIFT_END = 0.5;
const SLAM_END = 0.7;

const CARRIED_Y = 0.55;
const LIFT_Y = 0.76;
const PLANTED_Y = 0.28;          // bottom edge on the ground, stake buried
const BOUNCE_Y = 0.03;
const LIFT_PITCH = 0.2;          // stake swung back, ready to drive down
const PLANTED_PITCH = -0.16;     // top braced back against the dwarf
const PLANTED_SCALE = 0.3;      // reads as a wall once it is down
const PLANTED_FORWARD = 0.14;
const BRACE_LEAN = 0.2;
const WINDUP_LEAN = -0.1;
const CROUCH = 0.04;

const smooth = (k) => k * k * (3 - 2 * k);
const mix = (a, b, k) => a + (b - a) * k;

// Next plant progress (0 carried .. 1 planted).
export function stepRootPlant(t, planted, deltaSeconds, instant = false) {
  if (instant) return planted ? 1 : 0;
  return planted
    ? Math.min(1, t + deltaSeconds / PLANT_SECONDS)
    : Math.max(0, t - deltaSeconds / PULL_SECONDS);
}

// The whole pose at progress t.
export function rootPlantPose(t) {
  if (t < LIFT_END) {
    const k = smooth(Math.max(0, t) / LIFT_END);
    return {
      y: mix(CARRIED_Y, LIFT_Y, k), pitch: LIFT_PITCH * k, forward: PLANTED_FORWARD * k,
      scale: 1 + PLANTED_SCALE * k, centre: k, lean: WINDUP_LEAN * k, crouch: 0
    };
  }
  if (t < SLAM_END) {
    const k = (t - LIFT_END) / (SLAM_END - LIFT_END);
    const drop = k * k;          // accelerates into the ground
    return {
      y: mix(LIFT_Y, PLANTED_Y, drop), pitch: mix(LIFT_PITCH, PLANTED_PITCH, drop),
      forward: PLANTED_FORWARD, scale: 1 + PLANTED_SCALE, centre: 1,
      lean: mix(WINDUP_LEAN, BRACE_LEAN, drop), crouch: CROUCH * drop
    };
  }
  const k = Math.min(1, (t - SLAM_END) / (1 - SLAM_END));
  const bounce = Math.sin(k * Math.PI) * (1 - k);
  return {
    y: PLANTED_Y + BOUNCE_Y * 2 * bounce, pitch: PLANTED_PITCH, forward: PLANTED_FORWARD,
    scale: 1 + PLANTED_SCALE, centre: 1, lean: BRACE_LEAN + 0.12 * bounce, crouch: CROUCH + 0.02 * bounce
  };
}

// Overrides the carried shield pose. Call after it has been set (and after
// the block flash, whose scale bump this multiplies). `facing` is the yaw the
// shield was placed with, `lateral` its sideways offset: a planted shield
// swings round to the middle of the man's front.
export function applyRootShieldPose(shield, pose, facing, lateral = 0) {
  const sin = Math.sin(facing);
  const cos = Math.cos(facing);
  const side = lateral * pose.centre;
  shield.position.x += sin * pose.forward - cos * side;
  shield.position.z += cos * pose.forward + sin * side;
  shield.position.y = pose.y;
  shield.rotation.x += pose.pitch;
  shield.scale.x *= pose.scale;
  shield.scale.y *= pose.scale;
}
