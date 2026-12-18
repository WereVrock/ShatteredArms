// Animator channel pose (Animated race, see sim/Animators.js): while the
// necromancer channels (soldier.channelProgress > 0) the staff arm lifts the
// skull overhead and sways slowly, then lowers again when the channel breaks.
// Render only. The blend `k` lives on the view (`_channelK`), so a standing
// man keeps syncing until the arm is back down (see the `animating` check).

const RAISE = 2.3;        // shoulder pitch (rad) with the staff held high
const BLEND_PER_SEC = 2.5;
const SWAY_RATE = 2.2;    // rad/s of the slow wave
const SWAY_ARM = 0.14;
const SWAY_YAW = 0.22;

// Moves the blend toward its target and returns it (0 = rest, 1 = channel).
export function stepChannelBlend(view, channelling, dt) {
  const k = view._channelK || 0;
  const target = channelling ? 1 : 0;
  const step = BLEND_PER_SEC * dt;
  view._channelK = k < target ? Math.min(target, k + step) : Math.max(target, k - step);
  return view._channelK;
}

// Writes the pose on top of whatever the weapon code set this frame.
export function applyChannelPose(view, k, time) {
  const arm = view.weaponArm;
  if (!arm || !view.weapon || k <= 0) return;
  const wave = Math.sin(time * SWAY_RATE);
  arm.rotation.x += (-RAISE + wave * SWAY_ARM) * k;
  arm.rotation.y += Math.cos(time * SWAY_RATE * 0.5) * SWAY_YAW * k;
  // The wrist cancels the shoulder so the staff stays upright.
  view.weapon.rotation.x -= (-RAISE) * k * 0.9;
}
